// POST /functions/v1/installs-sync — kurulum kayıtlarını push token'larıyla eşleştirir
// (Koordinat functions/installs-sync'in Serenity uyarlaması; tablo/RPC: migrations/20261212100700_content_analytics_parity_2.sql)
//
// Koordinat cihaz listesini OneSignal'den çekiyordu. Serenity'de OneSignal yok: uygulama her açılışta
// kurulum kimliğini kendisi kaydeder (track_app_install, src/lib/installs.js). Bu fonksiyon saatlik:
//   • push token'ı üzerinden henüz hesaba bağlanmamış kurulumları bağlar,
//   • token'ı pasifleşen (Expo "DeviceNotRegistered" → uygulama silinmiş) kurulumları işaretler,
//   • hesap başına platformu (Analiz → Kayıtlar: iOS / Android) tazeler.
// Kimlik: zamanlayıcı (x-cron-secret = CRON_SECRET / servis anahtarı) ya da Analiz yetkili panel kullanıcısı.
// Gövde: { dry?: true } → yazmadan mevcut sayıları döndürür.
import { adminClient, corsHeaders, isServiceCall, json, log, readJson, userClient } from '../_shared/common.ts';

Deno.serve(async (req) => {
  const cors = corsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json(405, { ok: false, code: 'method_not_allowed' }, cors);

  if (!isServiceCall(req)) {
    const caller = userClient(req);
    const { data: me } = await caller.auth.getUser();
    const { data: allowed } = await caller.rpc('has_panel_perm', { p_module: 'analytics', p_edit: false });
    if (!me?.user || allowed !== true) {
      return json(403, { ok: false, code: 'forbidden', message: 'Bu işlem için Analiz yetkisi gerekir.' }, cors);
    }
  }

  const body = (await readJson(req)) ?? {};
  const db = adminClient();
  try {
    if (body.dry) {
      const [{ count: installs }, { count: linked }, { count: uninstalled }, { count: platforms }] = await Promise.all([
        db.from('app_installs').select('install_id', { count: 'exact', head: true }),
        db.from('app_installs').select('install_id', { count: 'exact', head: true }).not('user_id', 'is', null),
        db.from('app_installs').select('install_id', { count: 'exact', head: true }).eq('uninstalled', true),
        db.from('user_platforms').select('user_id', { count: 'exact', head: true }),
      ]);
      return json(200, { ok: true, dry: true, installs, linked, uninstalled, platforms }, cors);
    }
    const { data, error } = await db.rpc('installs_reconcile');
    if (error) {
      return json(500, { ok: false, code: 'sync_failed', message: 'Eşleştirme yapılamadı — migration kurulu mu?' }, cors);
    }
    log('installs_sync', { installs: data?.installs, linked: data?.linked, uninstalled: data?.uninstalled });
    return json(200, { ok: true, ...data }, cors);
  } catch (e) {
    log('installs_sync_error', { message: String((e as Error)?.message || e).slice(0, 200) });
    return json(500, { ok: false, code: 'unexpected', message: 'Beklenmeyen bir hata oluştu.' }, cors);
  }
});
