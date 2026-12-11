// POST /functions/v1/app-health-alert — Uygulama Sağlığı uyarısını YÖNETİCİ cihazlarına push.
//   { alert_id } — yalnız zamanlayıcı (x-cron-secret; public._ah_raise_alert → _ah_edge_call)
// Alıcı: profiles.role = 'admin' (aktif) hesapların cihazları. Gönderim Koordinat'taki gibi
// kampanya kuyruğundan (_shared/push.ts → Expo Push Service). notifications tablosuna satır
// YAZILMAZ (yöneticilerin uygulama içi kutusu dolmasın); yalnız push.
// Tekilleştirme / cooldown / hız sınırı SQL tarafında (app_health_alerts, _ah_raise_alert).
import { adminClient, isServiceCall, json, log, readJson } from '../_shared/common.ts';
import { fail, healthCors, withHealth } from '../_shared/health.ts';
import { createCampaign, enqueueCampaign, type PushMessage } from '../_shared/push.ts';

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

  const message: PushMessage = {
    title: `${alert.severity === 'critical' ? 'Kritik' : 'Uyarı'}: ${alert.title}`.slice(0, 120),
    body: (alert.message || 'Panel > Uygulama Sağlığı > Uyarılar').slice(0, 300),
    // Uygulamada yönlendirme yok (bilgi amaçlı); tür push/open ölçümü için.
    data: { type: 'app_health_alert', alert_id: alert.id },
  };
  const audience = { userIds: admins };
  const camp = await createCampaign(db, { key: `ah-alert:${alert.id}`, source: 'app-health-alert', type: 'system', message, audience });
  if (camp.duplicate) return json(200, { ok: true, sent: 0, reason: 'duplicate' }, cors);
  const r = await enqueueCampaign(db, camp.id, { audience, message, source: 'app-health-alert' });
  log('app_health_alert_push', { alert: alert.id, devices: r.tokens, sent: r.sent });
  return json(200, { ok: true, devices: r.tokens, sent: r.sent ?? 0, campaign_id: camp.id }, cors);
}));
