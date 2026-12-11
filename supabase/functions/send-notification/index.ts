// POST /functions/v1/send-notification
//   Panel:   { id }            — Authorization: panel kullanıcısının JWT'si ('notifications' düzenleme yetkisi)
//            { compose: {…payload}, sendAt?, recurrence?, scheduleId?, draftId?, idempotencyKey? }
//              → notification_compose: hemen gönder / ileri tarihte / tekrarlayan plan / planı güncelle.
//              idempotencyKey: aynı anahtarla ikinci istek gönderilmez ({ code:'duplicate' }).
//            { testSelf: true, compose: {…}, testEmail? } → "Önce kendine dene" (yalnız deneme alıcısı)
//   Cron:    { mode: 'dispatch' } — Authorization: servis anahtarı (dispatch_due_notifications, pg_net)
//            Vadesi gelen planları (notification_schedules, tekrarlayanlar dahil) da gönderir.
//   Panel:   { health: true } → { provider: 'expo', expo_access_token } (panel push altyapı göstergesi)
// Bildirimi yayımlar (hedef kitleyi yazar) ve Koordinat'taki gibi kampanya kuyruğuna yazar
// (_shared/push.ts → Expo Push Service; Android'de FCM v1, iOS'ta APNs üzerinden teslim).
// Küçük kitle bu istekte gider; büyük kitle push-worker ile. Kişisel bildirim kuyruğu
// (push_queue) push_dispatch_tick (pg_cron) ile kampanyalara çevrilir.
import { adminClient, corsHeaders, isServiceCall, json, log, readJson, userClient } from '../_shared/common.ts';
import { createCampaign, enqueueCampaign, type PushMessage, validateMessage } from '../_shared/push.ts';

type Stats = { devices: number; sent: number | null; batches: number; campaign_id: string | null; provider: 'expo'; duplicate?: boolean };
type Admin = ReturnType<typeof adminClient>;

/** Bildirim satırından Expo mesajı (SQL push_payload_for ile AYNI biçim — tek kaynak SQL). */
async function pushMessage(admin: Admin, id: string): Promise<{ type: string; message: PushMessage; sendPush: boolean }> {
  const [{ data: n, error }, { data: payload, error: pErr }] = await Promise.all([
    admin.from('notifications').select('type, send_push').eq('id', id).single(),
    admin.rpc('push_payload_for', { p_notification: id }),
  ]);
  if (error || !n || pErr || !payload) throw new Error('not_found');
  const message = payload as PushMessage;
  const invalid = validateMessage(message);
  if (invalid) throw new Error(invalid);
  return { type: n.type, message, sendPush: n.send_push !== false };
}

/**
 * Yayımlanmış (status = sending) bir bildirimi kampanya kuyruğuna yazar (Koordinat deliver()):
 * küçük kitle bu istekte hemen gider, büyük kitle push-worker ile partiler hâlinde.
 * Kitle, tercih ve pazarlama izni SQL'de (push_campaign_enqueue) çözülür.
 * Kampanya bitince push_complete_batch notifications.push_stats'ı kesinleştirir.
 */
async function pushNotification(admin: Admin, id: string, senderId: string | null = null): Promise<Stats> {
  const { type, message, sendPush } = await pushMessage(admin, id);
  const stats: Stats = { devices: 0, sent: 0, batches: 0, campaign_id: null, provider: 'expo' };
  if (sendPush) {
    const audience = { notificationId: id, pref: type };
    const camp = await createCampaign(admin, { key: `notif:${id}`, source: 'send-notification', type, message, audience, createdBy: senderId });
    stats.campaign_id = camp.id;
    if (camp.duplicate) {
      stats.duplicate = true;
      stats.devices = camp.targeted ?? 0;
      stats.sent = camp.sent ?? null;
    } else {
      const r = await enqueueCampaign(admin, camp.id, { audience, message, source: 'send-notification', adminNotificationId: id });
      stats.devices = r.tokens;
      stats.sent = r.sent;
      stats.batches = r.batches;
    }
  }
  // Durum 'sent' (yayımlandı); push_stats birleştirilir — kampanya sonucu ayrıca yazılır.
  await admin.rpc('notification_finish', { p_id: id, p_stats: { campaign_id: stats.campaign_id, provider: 'expo', devices: stats.devices }, p_failed: false });
  return stats;
}

/** "Kendime dene": yalnız deneme alıcısının cihazlarına (tercih/ETK filtresi uygulanmaz). */
async function pushTest(admin: Admin, id: string, userId: string, senderId: string | null): Promise<Stats> {
  const { type, message } = await pushMessage(admin, id);
  const audience = { userIds: [userId] };
  const camp = await createCampaign(admin, { key: `test:${id}`, source: 'send-notification', type, message, audience, createdBy: senderId });
  const r = await enqueueCampaign(admin, camp.id, { audience, message, source: 'send-notification', adminNotificationId: id });
  await admin.rpc('notification_finish', { p_id: id, p_stats: { campaign_id: camp.id, provider: 'expo', devices: r.tokens }, p_failed: false });
  return { devices: r.tokens, sent: r.sent, batches: r.batches, campaign_id: camp.id, provider: 'expo' };
}

/** Vadesi gelen planlar: her tur yeni bir bildirim satırı üretir, yayımlar ve gönderir. */
async function runSchedules(admin: ReturnType<typeof adminClient>) {
  const out: Record<string, unknown>[] = [];
  for (let round = 0; round < 4; round++) {
    const { data: due, error } = await admin.rpc('claim_due_notification_schedules', { p_limit: 5 });
    if (error || !due?.length) break;
    for (const s of due as { id: string }[]) {
      const { data: mat, error: mErr } = await admin.rpc('notification_schedule_materialize', { p_id: s.id });
      if (mErr || !mat?.ok) {
        const skipped = mat?.code === 'empty';
        await admin.rpc('complete_notification_schedule', {
          p_id: s.id,
          p_outcome: skipped ? 'skipped' : 'failed',
          p_result: { error: mat?.error ?? mErr?.message ?? mat?.code ?? 'yayımlanamadı' },
        });
        out.push({ schedule: s.id, outcome: skipped ? 'skipped' : 'failed' });
        continue;
      }
      try {
        const push = await pushNotification(admin, mat.id);
        await admin.rpc('complete_notification_schedule', {
          p_id: s.id,
          p_outcome: 'sent',
          p_result: { notification_id: mat.id, recipients: mat.recipients ?? 0, push },
        });
        out.push({ schedule: s.id, outcome: 'sent', recipients: mat.recipients });
      } catch {
        await admin.rpc('notification_finish', { p_id: mat.id, p_stats: {}, p_failed: true });
        await admin.rpc('complete_notification_schedule', { p_id: s.id, p_outcome: 'failed', p_result: { notification_id: mat.id, error: 'push başarısız' } });
        out.push({ schedule: s.id, outcome: 'failed' });
      }
    }
    if (due.length < 5) break;
  }
  return out;
}

Deno.serve(async (req) => {
  const cors = corsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json(405, { ok: false, code: 'method_not_allowed' }, cors);

  const body = await readJson(req);
  if (!body) return json(400, { ok: false, code: 'bad_request' }, cors);
  const admin = adminClient();

  // ---- Zamanlayıcı (pg_cron) ----
  if (body.mode === 'dispatch') {
    if (!isServiceCall(req)) return json(401, { ok: false, code: 'unauthorized' }, cors);
    const { data: due } = await admin.from('notifications').select('id').eq('status', 'scheduled').lte('scheduled_at', new Date().toISOString()).limit(20);
    const results: Record<string, unknown>[] = [];
    for (const row of due ?? []) {
      const { data: pub } = await admin.rpc('notification_publish', { p_id: row.id });
      if (!pub?.ok) continue;
      try {
        results.push({ id: row.id, ...(await pushNotification(admin, row.id)) });
      } catch {
        await admin.rpc('notification_finish', { p_id: row.id, p_stats: {}, p_failed: true });
      }
    }
    // 2 dakikadan uzun "sending"de kalanlar (yarıda kesilen gönderim) başarısız işaretlenir; tekrar gönderim panelden yapılır.
    await admin.from('notifications').update({ status: 'failed' }).eq('status', 'sending').lt('sent_at', new Date(Date.now() - 120_000).toISOString());
    const plans = await runSchedules(admin);
    log('push_dispatch', { scheduled: results.length, plans: plans.length });
    return json(200, { ok: true, scheduled: results, plans }, cors);
  }

  const user = userClient(req);
  const { data: allowed, error: permErr } = await user.rpc('has_panel_perm', { p_module: 'notifications', p_edit: true });
  if (permErr || allowed !== true) return json(403, { ok: false, code: 'forbidden' }, cors);

  if (body.health === true) {
    // Teslim Expo üzerinden (Android: FCM v1, iOS: APNs — kimlik bilgileri EAS'ta).
    return json(200, { ok: true, provider: 'expo', expo_access_token: !!Deno.env.get('EXPO_ACCESS_TOKEN') }, cors);
  }

  const uuidOrNull = (v: unknown) => (typeof v === 'string' && /^[0-9a-f-]{36}$/.test(v) ? v : null);
  const compose = body.compose && typeof body.compose === 'object' && !Array.isArray(body.compose) ? body.compose : null;

  // ---- "Önce kendine dene" ----
  if (body.testSelf === true) {
    if (!compose) return json(400, { ok: false, code: 'bad_request' }, cors);
    const { data: t, error: tErr } = await user.rpc('notification_test_create', {
      p_payload: compose,
      p_email: typeof body.testEmail === 'string' && body.testEmail.trim() ? body.testEmail.trim().slice(0, 200) : null,
    });
    if (tErr) return json(400, { ok: false, code: 'rejected', message: tErr.message }, cors);
    if (!t?.ok) return json(404, { ok: false, code: t?.code ?? 'invalid' }, cors);
    try {
      const { data: me } = await user.auth.getUser();
      const push = await pushTest(admin, t.id, t.user_id, me?.user?.id ?? null);
      log('push_test', { devices: push.devices, sent: push.sent });
      return json(200, { ok: true, devices: push.devices, sent: push.sent ?? 0, queued: push.sent == null, test_email: t.test_email ?? null }, cors);
    } catch {
      await admin.rpc('notification_finish', { p_id: t.id, p_stats: {}, p_failed: true });
      return json(500, { ok: false, code: 'push_failed' }, cors);
    }
  }

  // ---- Panel düzenleyicisi: hemen / ileri tarihte / tekrarlayan / plan güncelle ----
  let id = uuidOrNull(body.id);
  if (compose) {
    const key = typeof body.idempotencyKey === 'string' && /^[A-Za-z0-9_-]{8,80}$/.test(body.idempotencyKey) ? body.idempotencyKey : null;
    const { data: c, error: cErr } = await user.rpc('notification_compose', {
      p_payload: compose,
      p_send_at: typeof body.sendAt === 'string' ? body.sendAt : null,
      p_recurrence: body.recurrence && typeof body.recurrence === 'object' ? body.recurrence : null,
      p_schedule: uuidOrNull(body.scheduleId),
      p_draft: uuidOrNull(body.draftId),
      p_key: key,
    });
    // Doğrulama hataları (Türkçe) panelde doğrudan gösterilir.
    if (cErr) return json(400, { ok: false, code: 'rejected', message: cErr.message }, cors);
    if (!c?.ok) return json(409, { ok: false, code: c?.code ?? 'invalid' }, cors);
    if (c.scheduled) return json(200, { ok: true, scheduled: true, id: c.id, send_at: c.send_at, status: c.status }, cors);
    if (c.duplicate) return json(409, { ok: false, code: 'duplicate', duplicate: true }, cors);
    id = c.id;
  }

  // ---- Panelden anında gönderim ----
  if (!id) return json(400, { ok: false, code: 'bad_request' }, cors);

  const { data: pub, error: pubErr } = await admin.rpc('notification_publish', { p_id: id });
  if (pubErr || !pub?.ok) return json(409, { ok: false, code: pub?.code ?? 'publish_failed' }, cors);
  try {
    const { data: me } = await user.auth.getUser();
    const push = await pushNotification(admin, id, me?.user?.id ?? null);
    log('push_send', { recipients: pub.recipients, devices: push.devices, sent: push.sent });
    return json(200, { ok: true, recipients: pub.recipients, push }, cors);
  } catch {
    await admin.rpc('notification_finish', { p_id: id, p_stats: {}, p_failed: true });
    return json(500, { ok: false, code: 'push_failed' }, cors);
  }
});
