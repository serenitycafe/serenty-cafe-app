// POST /functions/v1/panel-users — yalnız yönetici (role = 'admin').
//   { action: 'create', email, password, first_name, last_name?, role: 'staff'|'admin', perms?, attach_existing? }
//     E-posta uygulamada (müşteri) kayıtlıysa { ok, needs_confirm, name } döner; attach_existing: true
//     ile tekrar çağrılınca aynı hesaba panel rolü + yetkileri verilir (şifre değişmez).
//   { action: 'reset_password', user_id, password }   (yalnız panel kullanıcıları için)
//   { action: 'delete_user', user_id }                 (müşteri ya da personel; kendini silemez)
// Her işlem admin_audit_log'a yazılır.
import { adminClient, corsHeaders, json, log, readJson, userClient } from '../_shared/common.ts';

const MODULES = new Set([
  'dashboard', 'qr', 'activity', 'customers', 'loyalty', 'analytics', 'menu', 'campaigns', 'content',
  'wheel', 'games', 'notifications', 'feedback', 'legal', 'settings', 'audit',
  'students', 'discounts', 'app_health',
]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
function strongPassword(p: unknown): p is string {
  return typeof p === 'string' && p.length >= 10 && p.length <= 72 && /[a-zçğıöşü]/.test(p) && /[A-ZÇĞİÖŞÜ]/.test(p) && /\d/.test(p);
}

Deno.serve(async (req) => {
  const cors = corsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json(405, { ok: false, code: 'method_not_allowed' }, cors);

  const caller = userClient(req);
  const { data: me } = await caller.auth.getUser();
  const { data: isAdmin } = await caller.rpc('is_admin');
  if (!me?.user || isAdmin !== true) return json(403, { ok: false, code: 'forbidden', message: 'Bu işlem için yönetici yetkisi gerekir.' }, cors);

  const body = await readJson(req);
  if (!body) return json(400, { ok: false, code: 'bad_request' }, cors);
  const admin = adminClient();
  const audit = (action: string, target: string, details: Record<string, unknown>) =>
    admin.from('admin_audit_log').insert({ actor_id: me.user.id, action, target_type: 'profile', target_id: target, details });

  switch (body.action) {
    case 'create': {
      const email = str(body.email, 254).toLowerCase();
      const role = body.role === 'admin' ? 'admin' : 'staff';
      const firstName = str(body.first_name, 40);
      if (!EMAIL.test(email) || !firstName) return json(400, { ok: false, code: 'invalid', message: 'E-posta ve ad zorunludur.' }, cors);

      // E-posta uygulamada kayıtlıysa (müşteri hesabı) önce yöneticiye sorulur
      // (needs_confirm); onaylarsa attach_existing ile aynı hesaba panel yetkisi
      // verilir — şifresi ve uygulama verisi aynen kalır (Koordinat ile aynı akış).
      const { data: existing } = await admin
        .from('profiles')
        .select('id, role, first_name, last_name, is_active')
        .ilike('email', email.replace(/[\\%_]/g, (c) => '\\' + c))
        .limit(1)
        .maybeSingle();
      if (existing) {
        const name = [existing.first_name, existing.last_name].filter(Boolean).join(' ');
        if (existing.role === 'admin' || existing.role === 'staff') {
          return json(409, { ok: false, code: 'exists', message: 'Bu e-posta zaten bir panel kullanıcısına ait.' }, cors);
        }
        if (!existing.is_active) {
          return json(409, { ok: false, code: 'exists', message: 'Bu e-postaya ait uygulama hesabı pasif durumda.' }, cors);
        }
        if (body.attach_existing !== true) {
          return json(200, { ok: true, needs_confirm: true, name }, cors);
        }
        const { error: rErr } = await admin.from('profiles').update({ role }).eq('id', existing.id);
        if (rErr) return json(500, { ok: false, code: 'server', message: 'Yetki verilemedi.' }, cors);
        if (role === 'staff' && body.perms && typeof body.perms === 'object') {
          const rows = Object.entries(body.perms as Record<string, unknown>)
            .filter(([m, l]) => MODULES.has(m) && (l === 'view' || l === 'edit'))
            .map(([module, level]) => ({ user_id: existing.id, module, level, granted_by: me.user.id }));
          await admin.from('panel_permissions').delete().eq('user_id', existing.id);
          if (rows.length) await admin.from('panel_permissions').insert(rows);
        }
        await audit('panel_user_attach', existing.id, { email, role });
        log('panel_users', { action: 'attach', role });
        return json(200, { ok: true, user_id: existing.id, attached: true, name }, cors);
      }

      if (!strongPassword(body.password)) {
        return json(400, { ok: false, code: 'weak_password', message: 'Şifre en az 10 karakter olmalı; büyük harf, küçük harf ve rakam içermeli.' }, cors);
      }
      const { data: created, error } = await admin.auth.admin.createUser({
        email,
        password: body.password,
        email_confirm: true,
        user_metadata: { first_name: firstName, last_name: str(body.last_name, 40) || null },
      });
      if (error || !created?.user) {
        const exists = /already|registered|exists/i.test(error?.message ?? '');
        return json(exists ? 409 : 500, { ok: false, code: exists ? 'exists' : 'server', message: exists ? 'Bu e-posta ile bir hesap zaten var.' : 'Kullanıcı oluşturulamadı.' }, cors);
      }
      const id = created.user.id;
      await admin.from('profiles').update({ role }).eq('id', id);
      if (role === 'staff' && body.perms && typeof body.perms === 'object') {
        const rows = Object.entries(body.perms as Record<string, unknown>)
          .filter(([m, l]) => MODULES.has(m) && (l === 'view' || l === 'edit'))
          .map(([module, level]) => ({ user_id: id, module, level, granted_by: me.user.id }));
        if (rows.length) await admin.from('panel_permissions').insert(rows);
      }
      await audit('panel_user_create', id, { email, role });
      log('panel_users', { action: 'create', role });
      return json(200, { ok: true, user_id: id }, cors);
    }

    case 'reset_password': {
      const id = typeof body.user_id === 'string' && UUID.test(body.user_id) ? body.user_id : null;
      if (!id) return json(400, { ok: false, code: 'invalid' }, cors);
      if (!strongPassword(body.password)) {
        return json(400, { ok: false, code: 'weak_password', message: 'Şifre en az 10 karakter olmalı; büyük harf, küçük harf ve rakam içermeli.' }, cors);
      }
      const { data: target } = await admin.from('profiles').select('role').eq('id', id).maybeSingle();
      if (!target || target.role === 'customer') {
        return json(400, { ok: false, code: 'not_panel_user', message: 'Yalnız panel kullanıcılarının şifresi sıfırlanabilir.' }, cors);
      }
      const { error } = await admin.auth.admin.updateUserById(id, { password: body.password });
      if (error) return json(500, { ok: false, code: 'server' }, cors);
      await audit('panel_user_reset_password', id, {});
      return json(200, { ok: true }, cors);
    }

    case 'delete_user': {
      const id = typeof body.user_id === 'string' && UUID.test(body.user_id) ? body.user_id : null;
      if (!id) return json(400, { ok: false, code: 'invalid' }, cors);
      if (id === me.user.id) return json(400, { ok: false, code: 'self', message: 'Kendi hesabını buradan silemezsin.' }, cors);
      const { data: target } = await admin.from('profiles').select('role, email').eq('id', id).maybeSingle();
      if (!target) return json(404, { ok: false, code: 'not_found' }, cors);
      const { error } = await admin.auth.admin.deleteUser(id);
      if (error) return json(500, { ok: false, code: 'server' }, cors);
      await audit('user_delete', id, { role: target.role });
      log('panel_users', { action: 'delete', role: target.role });
      return json(200, { ok: true }, cors);
    }

    default:
      return json(400, { ok: false, code: 'unknown_action' }, cors);
  }
});
