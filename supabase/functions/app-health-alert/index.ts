// POST /functions/v1/app-health-alert — Uygulama Sağlığı uyarısını YÖNETİCİ cihazlarına push.
//   { alert_id } — yalnız zamanlayıcı (x-cron-secret; public._ah_raise_alert → _ah_edge_call)
// Alıcı: profiles.role = 'admin' (aktif) hesapların etkin Expo push token'ları (push_tokens).
// notifications tablosuna satır YAZILMAZ (yöneticilerin uygulama içi kutusu dolmasın); yalnız push.
// Tekilleştirme / cooldown / hız sınırı SQL tarafında (app_health_alerts, _ah_raise_alert).
import { adminClient, isServiceCall, json, log, readJson } from '../_shared/common.ts';
import { fail, healthCors, withHealth } from '../_shared/health.ts';

const EXPO_URL = 'https://exp.host/--/api/v2/push/send';

Deno.serve(withHealth('app-health-alert', async (req) => {
  const cors = healthCors(req);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return fail(405, 'method_not_allowed', 'Yalnız POST', cors);
  if (!isServiceCall(req)) return fail(401, 'unauthorized', 'Yalnız zamanlayıcı çağırabilir', cors);

  const body = await readJson(req);
  const alertId = Number(body?.alert_id);
  if (!Number.isSafeInteger(alertId) || alertId <= 0) return fail(400, 'bad_request', 'alert_id gerekli', cors);

  const db = adminClient();
  const { data, error } = await db.rpc('_ah_alert_for_push', { p_id: alertId });
  if (error || !data?.alert) return fail(404, 'not_found', 'Uyarı bulunamadı', cors);

  const alert = data.alert as { id: number; title: string; message: string | null; severity: string };
  const admins = (data.admins as string[]) ?? [];
  if (!admins.length) return json(200, { ok: true, sent: 0, reason: 'no_admin' }, cors);

  const { data: tokens } = await db.from('push_tokens').select('token').in('user_id', admins).eq('is_active', true).limit(200);
  if (!tokens?.length) return json(200, { ok: true, sent: 0, reason: 'no_device' }, cors);

  const title = `${alert.severity === 'critical' ? 'Kritik' : 'Uyarı'}: ${alert.title}`.slice(0, 120);
  const message = (alert.message || 'Panel > Uygulama Sağlığı > Uyarılar').slice(0, 300);
  const messages = tokens.map((t: { token: string }) => ({
    to: t.token, title, body: message, sound: 'default', channelId: 'default',
    // Uygulamada yönlendirme yok (bilgi amaçlı); tür push/open ölçümü için.
    data: { type: 'app_health_alert', alert_id: alert.id },
  }));

  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
  const accessToken = Deno.env.get('EXPO_ACCESS_TOKEN');
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  let sent = 0;
  const dead: string[] = [];
  for (let i = 0; i < messages.length; i += 100) {
    const batch = messages.slice(i, i + 100);
    const res = await fetch(EXPO_URL, { method: 'POST', headers, body: JSON.stringify(batch), signal: AbortSignal.timeout(20_000) });
    const out = await res.json().catch(() => null);
    const tickets: Array<{ status: string; details?: { error?: string } }> = Array.isArray(out?.data) ? out.data : [];
    tickets.forEach((t, k) => {
      if (t.status === 'ok') sent += 1;
      else if (t.details?.error === 'DeviceNotRegistered') dead.push(batch[k].to);
    });
  }
  if (dead.length) await db.rpc('deactivate_push_tokens', { p_tokens: dead });
  log('app_health_alert_push', { alert: alert.id, devices: messages.length, sent });
  return json(200, { ok: true, devices: messages.length, sent }, cors);
}));
