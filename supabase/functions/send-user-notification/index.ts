// =============================================================================
// send-user-notification — TEK KULLANICIYA bildirim (push + uygulama içi)
// =============================================================================
// Koordinat'taki send-user-notification ile AYNI sözleşme. send-notification YAYIN
// fonksiyonudur; kişiye özel bildirimde (ödül, cevap, uyarı) bu kullanılır:
//   1) notifications (+ notification_recipients) tablosuna O KULLANICI için satır yazar
//      (saveInApp=false ise yazılmaz),
//   2) kullanıcının TÜM cihazlarına Expo push gönderir (kampanya; aynı istekte, kuyruğu
//      beklemeden — _shared/push.ts). Tercih kapalıysa push atlanır, uygulama içi satır kalır.
//   Opsiyonel `idempotencyKey`: aynı anahtarla ikinci istek push atmaz.
//
// Not: SQL içindeki kişisel bildirimler (notify_user, _smart_notify …) push_queue'ya yazar;
// push_dispatch_tick onları aynı kampanya yoluna çevirir — bu fonksiyonu çağırmaları gerekmez.
//
// ÇAĞIRMA YOLLARI
//   A) Panel: Authorization: Bearer <panel kullanıcısı JWT> ('notifications' düzenleme yetkisi)
//   B) Sunucu: x-cron-secret (pg_cron/pg_net) ya da servis anahtarı
// -----------------------------------------------------------------------------

import { adminClient, corsHeaders, isServiceCall, json, log, readJson, userClient } from '../_shared/common.ts';
import { withHealth } from '../_shared/health.ts';
import { createCampaign, enqueueCampaign, isAllowedRoute, type PushMessage, validateMessage } from '../_shared/push.ts';

// Tür → uygulama içi ikon (notify_user ile AYNI eşleme).
// Serenity türleri (notifications.type kısıtı): campaign | loyalty | game | system.
const TYPE_ICON: Record<string, string> = {
  loyalty: 'gift',
  game: 'trophy',
  campaign: 'ticket-percent',
  system: 'bell',
};
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(withHealth('send-user-notification', async (req) => {
  const cors = corsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' }, cors);

  // --- Yetkilendirme -------------------------------------------------------
  let senderId: string | null = null;
  if (!isServiceCall(req)) {
    const user = userClient(req);
    const [{ data: u }, { data: ok }] = await Promise.all([
      user.auth.getUser(),
      user.rpc('has_panel_perm', { p_module: 'notifications', p_edit: true }),
    ]);
    if (!u?.user) return json(401, { error: 'Yetkisiz' }, cors);
    if (ok !== true) return json(403, { error: 'Bu işlem için bildirim gönderme yetkisi gerekli' }, cors);
    senderId = u.user.id;
  }

  // --- Girdi ---------------------------------------------------------------
  const payload = await readJson(req);
  if (!payload) return json(400, { error: 'Geçersiz JSON' }, cors);
  const userId = String(payload.user_id ?? '');
  const title = String(payload.title ?? '').trim();
  const message = String(payload.message ?? '').trim();
  const type = TYPE_ICON[String(payload.type)] ? String(payload.type) : 'system';
  const launchUrl = typeof payload.launchUrl === 'string' ? payload.launchUrl.trim() : '';
  const saveInApp = payload.saveInApp !== false;
  const idempotencyKey = typeof payload.idempotencyKey === 'string' ? payload.idempotencyKey.slice(0, 120) : null;
  const extraData = payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data)
    ? (payload.data as Record<string, unknown>)
    : {};
  if (!UUID_RE.test(userId) || !title || !message) {
    return json(400, { error: 'user_id, title ve message zorunludur' }, cors);
  }
  const href = isAllowedRoute(launchUrl) ? launchUrl : null;
  const link = /^https:\/\//i.test(launchUrl) ? launchUrl.slice(0, 500) : null;

  const admin = adminClient();

  // --- 1) Uygulama içi bildirim (yalnızca bu kullanıcıya) ------------------
  // ÖNCE in-app yazılır: push başarısız olsa bile kullanıcı uygulamada görür.
  let inAppId: string | null = null;
  let inAppError: string | null = null;
  if (saveInApp) {
    const { data: row, error } = await admin
      .from('notifications')
      .insert({
        type, title: title.slice(0, 120), body: message.slice(0, 500), href, link_url: link,
        target: 'user', status: 'sent', sent_at: new Date().toISOString(), send_push: true,
        recipient_count: 1, icon: TYPE_ICON[type], created_by: senderId,
      })
      .select('id')
      .single();
    if (error) inAppError = error.message;
    else {
      inAppId = row.id;
      const { error: rErr } = await admin.from('notification_recipients').insert({ notification_id: row.id, user_id: userId });
      if (rErr) inAppError = rErr.message;
    }
  }

  // --- 2) Push (Expo) ------------------------------------------------------
  let campaignId: string | null = null;
  let devices = 0;
  let recipients = 0;
  let pushError: string | null = null;
  try {
    const { route: _drop, ...rest } = extraData;
    const pushMsg: PushMessage = {
      title: title.slice(0, 120),
      body: message.slice(0, 500),
      data: {
        ...rest,
        type,
        notification_id: inAppId,
        href: href ?? (inAppId ? '/notifications' : '/'),
      },
    };
    const invalid = validateMessage(pushMsg);
    if (invalid) throw new Error(invalid);
    // Tercih (profiles.notification_prefs ->> tür) ve pazarlama izni SQL'de uygulanır.
    const audience = { userIds: [userId], pref: type };
    const camp = await createCampaign(admin, {
      key: idempotencyKey ? `user:${idempotencyKey}` : null,
      source: 'send-user-notification',
      type,
      message: pushMsg,
      audience,
      createdBy: senderId,
    });
    campaignId = camp.id;
    if (camp.duplicate) {
      pushError = 'aynı istek tekrarlandı (gönderilmedi)';
    } else {
      const r = await enqueueCampaign(admin, camp.id, { audience, message: pushMsg, source: 'send-user-notification' });
      devices = r.tokens;
      recipients = r.sent ?? 0;
      // Cihaz yok → uygulamayı açmamış / izin vermemiş / tercihi kapalı. Hata değil, bilgi.
      if (!r.tokens) pushError = 'kayıtlı cihaz yok ya da tercih kapalı';
    }
  } catch (e) {
    pushError = (e as Error).message;
  }

  log('send_user_notification', { type, campaign_id: campaignId, devices, recipients, push_error: pushError, in_app: !!inAppId });
  return json(200, {
    ok: true,
    in_app: inAppId ? { id: inAppId } : null,
    in_app_error: inAppError,
    push: { campaign_id: campaignId, devices, recipients, error: pushError },
  }, cors);
}));
