// POST /functions/v1/send-notification
//   Panel:   { id }            — Authorization: panel kullanıcısının JWT'si ('notifications' düzenleme yetkisi)
//   Cron:    { mode: 'dispatch' } — Authorization: servis anahtarı (dispatch_due_notifications, pg_net)
// Bildirimi yayımlar (hedef kitleyi yazar) ve Expo Push ile gönderir. Kişisel bildirim kuyruğunu da boşaltır.
import { adminClient, corsHeaders, isServiceCall, json, log, readJson, userClient } from '../_shared/common.ts';

const EXPO_URL = 'https://exp.host/--/api/v2/push/send';
const BATCH = 100;

type PushMessage = { to: string; title: string; body: string; sound: 'default'; data: Record<string, unknown>; channelId?: string; richContent?: { image: string } };
type Stats = { devices: number; sent: number; failed: number; deactivated: number };

async function sendBatch(messages: PushMessage[], stats: Stats, admin: ReturnType<typeof adminClient>) {
  if (!messages.length) return;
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

function message(token: string, n: { id: string; type: string; title: string; body: string; href: string | null; image_url: string | null }): PushMessage {
  const m: PushMessage = {
    to: token,
    title: n.title,
    body: n.body,
    sound: 'default',
    channelId: 'default',
    data: { notification_id: n.id, href: n.href ?? '/notifications', type: n.type },
  };
  if (n.image_url && /^https:\/\//.test(n.image_url)) m.richContent = { image: n.image_url };
  return m;
}

/** Yayımlanmış (status = sending) bir bildirimi tüm hedef cihazlara gönderir. */
async function pushNotification(admin: ReturnType<typeof adminClient>, id: string) {
  const { data: n, error } = await admin.from('notifications').select('id, type, title, body, href, image_url, send_push').eq('id', id).single();
  if (error || !n) throw new Error('not_found');
  const stats: Stats = { devices: 0, sent: 0, failed: 0, deactivated: 0 };
  if (n.send_push) {
    let after = '';
    for (let page = 0; page < 500; page++) {
      const { data: targets, error: tErr } = await admin.rpc('notification_push_targets', { p_id: id, p_after: after, p_limit: 1000 });
      if (tErr) throw new Error('targets');
      if (!targets?.length) break;
      for (let i = 0; i < targets.length; i += BATCH) {
        await sendBatch(targets.slice(i, i + BATCH).map((t: { token: string }) => message(t.token, n)), stats, admin);
      }
      after = targets[targets.length - 1].token;
      if (targets.length < 1000) break;
    }
  }
  await admin.rpc('notification_finish', { p_id: id, p_stats: stats, p_failed: false });
  return stats;
}

async function drainQueue(admin: ReturnType<typeof adminClient>) {
  const stats: Stats = { devices: 0, sent: 0, failed: 0, deactivated: 0 };
  for (let round = 0; round < 10; round++) {
    const { data: rows, error } = await admin.rpc('push_queue_claim', { p_limit: 300 });
    if (error || !rows?.length) break;
    const msgs = rows.map((r: { token: string; notification_id: string; type: string; title: string; body: string; href: string | null; image_url: string | null }) =>
      message(r.token, { id: r.notification_id, type: r.type, title: r.title, body: r.body, href: r.href, image_url: r.image_url }));
    for (let i = 0; i < msgs.length; i += BATCH) await sendBatch(msgs.slice(i, i + BATCH), stats, admin);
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
    const queue = await drainQueue(admin);
    log('push_dispatch', { scheduled: results.length, queue_sent: queue.sent });
    return json(200, { ok: true, scheduled: results, queue }, cors);
  }

  // ---- Panelden anında gönderim ----
  const id = typeof body.id === 'string' && /^[0-9a-f-]{36}$/.test(body.id) ? body.id : null;
  if (!id) return json(400, { ok: false, code: 'bad_request' }, cors);
  const user = userClient(req);
  const { data: allowed, error: permErr } = await user.rpc('has_panel_perm', { p_module: 'notifications', p_edit: true });
  if (permErr || allowed !== true) return json(403, { ok: false, code: 'forbidden' }, cors);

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
