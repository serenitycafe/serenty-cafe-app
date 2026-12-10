// POST /functions/v1/delete-account — kullanıcı kendi hesabını kalıcı olarak siler
// (App Store 5.1.1(v), Google Play hesap silme şartı, KVKK md.7).
// auth kullanıcısı silinince profiles → sadakat, kupon, oyun, bildirim, token, görüş… ON DELETE CASCADE ile silinir.
// Hediye kayıtlarında karşı tarafın geçmişi korunur; silinen kişinin kimliği null'a çekilir.
import { adminClient, json, log, userClient } from '../_shared/common.ts';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json(405, { ok: false, code: 'method_not_allowed' });
  const { data, error } = await userClient(req).auth.getUser();
  if (error || !data?.user) return json(401, { ok: false, code: 'unauthorized' });
  const userId = data.user.id;
  const admin = adminClient();

  // Yönetici hesabı kendini uygulamadan silemez (paneli sahipsiz bırakmamak için).
  const { data: profile } = await admin.from('profiles').select('role').eq('id', userId).maybeSingle();
  if (profile?.role === 'admin') return json(409, { ok: false, code: 'admin_account' });

  const { error: delError } = await admin.auth.admin.deleteUser(userId);
  if (delError) {
    log('delete_account', { result: 'error' });
    return json(500, { ok: false, code: 'server' });
  }
  log('delete_account', { result: 'ok' });
  return json(200, { ok: true });
});
