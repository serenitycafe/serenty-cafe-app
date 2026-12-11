// POST /functions/v1/send-notification
//   Panel:   { id }            — Authorization: panel kullanıcısının JWT'si ('notifications' düzenleme yetkisi)
//            { compose: {…payload}, sendAt?, recurrence?, scheduleId?, draftId?, idempotencyKey? }
//              → notification_compose: hemen gönder / ileri tarihte / tekrarlayan plan / planı güncelle.
//              idempotencyKey: aynı anahtarla ikinci istek gönderilmez ({ code:'duplicate' }).
//            { testSelf: true, compose: {…}, testEmail? } → "Önce kendine dene" (yalnız deneme alıcısı)
//   Cron:    { mode: 'dispatch' } — Authorization: servis anahtarı (dispatch_due_notifications, pg_net)
//            Vadesi gelen planları (notification_schedules, tekrarlayanlar dahil) da gönderir.
//   Panel:   { health: true } → { fcm: kurulu mu, project } (panelde "Firebase bağlı" göstergesi)
// Bildirimi yayımlar (hedef kitleyi yazar) ve gönderir. Kişisel bildirim kuyruğunu da boşaltır.
// Sağlayıcı token'a göre seçilir: Android (provider='fcm') → Firebase Cloud Messaging HTTP v1 (_shared/fcm.ts),
// iOS ve eski uygulama sürümleri (provider='expo') → Expo Push Service (APNs).
import { adminClient, corsHeaders, isServiceCall, json, log, readJson, userClient } from '../_shared/common.ts';
import { fcmConfigured, fcmProjectId, sendFcm } from '../_shared/fcm.ts';

const EXPO_URL = 'https://exp.host/--/api/v2/push/send';
const BATCH = 100;

type PushMessage = { to: string; title: string; subtitle?: string; body: string; sound: 'default'; data: Record<string, unknown>; channelId?: string; richContent?: { image: string } };
type Sub = { devices: number; sent: number; failed: number };
type Stats = { devices: number; sent: number; failed: number; deactivated: number; fcm: Sub; expo: Sub; fcm_error?: string };
type Target = { token: string; provider?: string | null };

const newStats = (): Stats => ({ devices: 0, sent: 0, failed: 0, deactivated: 0, fcm: { devices: 0, sent: 0, failed: 0 }, expo: { devices: 0, sent: 0, failed: 0 } });

async function sendBatch(messages: PushMessage[], stats: Stats, admin: ReturnType<typeof adminClient>) {
  if (!messages.length) return;
  const before = { sent: stats.sent, failed: stats.failed };
  await sendExpoBatch(messages, stats, admin);
  stats.expo.devices += messages.length;
  stats.expo.sent += stats.sent - before.sent;
  stats.expo.failed += stats.failed - before.failed;
}

async function sendExpoBatch(messages: PushMessage[], stats: Stats, admin: ReturnType<typeof adminClient>) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json', 'Accept-Encoding': 'gzip, deflate' };
  const accessToken = Deno.env.get('EXPO_ACCESS_TOKEN');
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  stats.devices += messages.length;
  try {
    const res = await fetch(EXPO_URL, { method: 'POST', headers, body: JSON.stringify(messages), signal: AbortSignal.timeout(20_000) });
    const body = await res.json().catch(() => null);
    const tickets: Array<{ status: string; details?: { error?: string } }> = Array.isArray(body?.data) ? body.data : [];
    if (!res.ok || tickets.length !== messages.length) {
      stats.failed += messages.length;
      log('push_batch', { status: res.status, size: messages.length });
      return;
    }
    const dead: string[] = [];
    tickets.forEach((t, i) => {
      if (t.status === 'ok') stats.sent += 1;
      else {
        stats.failed += 1;
        if (t.details?.error === 'DeviceNotRegistered') dead.push(messages[i].to);
      }
    });
    if (dead.length) {
      await admin.rpc('deactivate_push_tokens', { p_tokens: dead });
      stats.deactivated += dead.length;
    }
  } catch {
    stats.failed += messages.length;
  }
}

type NotifRow = { id: string; type: string; title: string; subtitle?: string | null; body: string; href: string | null; image_url: string | null; in_app?: boolean };

function message(token: string, n: NotifRow): PushMessage {
  const m: PushMessage = {
    to: token,
    title: n.title,
    body: n.body,
    sound: 'default',
    channelId: 'default',
    // Uygulama içine yazılmayan (in_app=false) bildirimde "detay" ekranı yok → ana sayfa.
    data: { notification_id: n.id, href: n.href ?? (n.in_app === false ? '/' : '/notifications'), type: n.type },
  };
  // iOS alt başlık (Android yok sayar).
  if (n.subtitle) m.subtitle = n.subtitle;
  if (n.image_url && /^https:\/\//.test(n.image_url)) m.richContent = { image: n.image_url };
  return m;
}

const NOTIF_COLS = 'id, type, title, subtitle, body, href, image_url, send_push, in_app';

/** Hedefleri sağlayıcıya göre ayırıp gönderir: FCM (Android) doğrudan Firebase'e, Expo (iOS) Expo Push'a. */
async function deliver(targets: Target[], n: NotifRow, stats: Stats, admin: ReturnType<typeof adminClient>) {
  const expo = targets.filter((t) => t.provider !== 'fcm');
  const fcm = targets.filter((t) => t.provider === 'fcm').map((t) => t.token);
  for (let i = 0; i < expo.length; i += BATCH) {
    await sendBatch(expo.slice(i, i + BATCH).map((t) => message(t.token, n)), stats, admin);
  }
  if (!fcm.length) return;
  const m = message('', n);
  const r = await sendFcm(fcm, { title: n.title, body: n.body, subtitle: n.subtitle, data: m.data, tag: n.id });
  stats.devices += fcm.length;
  stats.sent += r.sent;
  stats.failed += r.failed;
  stats.fcm.devices += fcm.length;
  stats.fcm.sent += r.sent;
  stats.fcm.failed += r.failed;
  if (r.error) {
    stats.fcm_error = r.error;
    log('fcm_error', { error: r.error, size: fcm.length });
  }
  if (r.dead.length) {
    await admin.rpc('deactivate_push_tokens', { p_tokens: r.dead });
    stats.deactivated += r.dead.length;
  }
}

/** Yayımlanmış (status = sending) bir bildirimi tüm hedef cihazlara gönderir. */
async function pushNotification(admin: ReturnType<typeof adminClient>, id: string) {
  const { data: n, error } = await admin.from('notifications').select(NOTIF_COLS).eq('id', id).single();
  if (error || !n) throw new Error('not_found');
  const stats = newStats();
  if (n.send_push) {
    let after = '';
    for (let page = 0; page < 500; page++) {
      const { data: targets, error: tErr } = await admin.rpc('notification_push_targets', { p_id: id, p_after: after, p_limit: 1000 });
      if (tErr) throw new Error('targets');
      if (!targets?.length) break;
      await deliver(targets as Target[], n, stats, admin);
      after = targets[targets.length - 1].token;
      if (targets.length < 1000) break;
    }
  }
  await admin.rpc('notification_finish', { p_id: id, p_stats: stats, p_failed: false });
  return stats;
}

/** "Kendime dene": yalnız deneme alıcısının etkin cihazlarına (tercih/ETK filtresi uygulanmaz). */
async function pushTest(admin: ReturnType<typeof adminClient>, id: string, userId: string) {
  const { data: n, error } = await admin.from('notifications').select(NOTIF_COLS).eq('id', id).single();
  if (error || !n) throw new Error('not_found');
  const { data: tokens } = await admin.from('push_tokens').select('token, provider').eq('user_id', userId).eq('is_active', true).limit(20);
  const stats = newStats();
  await deliver((tokens ?? []) as Target[], n, stats, admin);
  await admin.rpc('notification_finish', { p_id: id, p_stats: stats, p_failed: false });
  return stats;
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

async function drainQueue(admin: ReturnType<typeof adminClient>) {
  const stats = newStats();
  type QRow = { token: string; provider: string | null; notification_id: string; type: string; title: string; body: string; href: string | null; image_url: string | null };
  for (let round = 0; round < 10; round++) {
    const { data: rows, error } = await admin.rpc('push_queue_claim', { p_limit: 300 });
    if (error || !rows?.length) break;
    // Aynı bildirimin alıcıları birlikte gönderilir (FCM tek tek, Expo 100'lük paketler).
    const groups = new Map<string, QRow[]>();
    for (const r of rows as QRow[]) groups.set(r.notification_id, [...(groups.get(r.notification_id) ?? []), r]);
    for (const [nid, list] of groups) {
      const r0 = list[0];
      await deliver(list, { id: nid, type: r0.type, title: r0.title, body: r0.body, href: r0.href, image_url: r0.image_url }, stats, admin);
    }
    if (rows.length < 300) break;
  }
  return stats;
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
    const queue = await drainQueue(admin);
    log('push_dispatch', { scheduled: results.length, plans: plans.length, queue_sent: queue.sent });
    return json(200, { ok: true, scheduled: results, plans, queue }, cors);
  }

  const user = userClient(req);
  const { data: allowed, error: permErr } = await user.rpc('has_panel_perm', { p_module: 'notifications', p_edit: true });
  if (permErr || allowed !== true) return json(403, { ok: false, code: 'forbidden' }, cors);

  if (body.health === true) {
    return json(200, { ok: true, fcm: fcmConfigured(), project: fcmProjectId(), expo: true }, cors);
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
      const push = await pushTest(admin, t.id, t.user_id);
      log('push_test', { devices: push.devices, sent: push.sent });
      return json(200, { ok: true, devices: push.devices, sent: push.sent, failed: push.failed, test_email: t.test_email ?? null }, cors);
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
    const push = await pushNotification(admin, id);
    // Bu sırada kuyruğa düşen kişisel bildirimleri de gönder.
    await drainQueue(admin);
    log('push_send', { recipients: pub.recipients, sent: push.sent, failed: push.failed });
    return json(200, { ok: true, recipients: pub.recipients, push }, cors);
  } catch {
    await admin.rpc('notification_finish', { p_id: id, p_stats: {}, p_failed: true });
    return json(500, { ok: false, code: 'push_failed' }, cors);
  }
});
