// =============================================================================
// weather-sync — hava durumu (3 ücretsiz kaynak + uzlaşı) → mikro kampanyalar
// =============================================================================
// Kaynaklar (ücretsiz, anahtarsız): Open-Meteo · MET Norway (kimlik bildiren User-Agent ZORUNLU) ·
// wttr.in. Üçü paralel çekilir, ortak biçime çevrilir ve uzlaşı hesaplanır (sources.ts).
// Yağmur/kar ancak en az `min_agreement` (vars. 2) kaynak aynı şeyi görüyorsa "var" sayılır.
//
// Sonra micro_campaign_evaluate(): bugün İLK KEZ etkinleşen kampanyalar sabitlenir ve bildirimi
// açık olanlar Serenity bildirim hattına (notifications + push_queue) yazılır; serenity-dispatch
// cron'u dakikada bir gönderir. İngilizce metni olan kampanyada İngilizce kullanıcılara EN gider.
//
// OTOMATİK PİLOT (smart.weather.autopilot, vars. kapalı): micro_autopilot_check "go" derse AI
// taslağı üretilir (smart-ai/weather.ts) ve micro_autopilot_insert korkulukları SUNUCUDA yeniden
// uygulayıp kaydeder. AI hatası ölçümü/kampanyaları ASLA bozmaz.
//
// Kimlik: zamanlayıcı (weather_cron_tick → x-cron-secret) ya da panel kullanıcısı ('settings'
// düzenleme; "Şimdi güncelle" / "Kaynakları test et").
// Gövde: { trigger?: "cron"|"manual", test?: {lat, lon} } — test: kaydetmeden dene
// =============================================================================
import { adminClient, corsHeaders, isServiceCall, json, log, readJson, userClient } from '../_shared/common.ts';
import { consensus, metNo, openMeteo, type Reading, wttr } from './sources.ts';
import { weatherCampaignDraft } from '../smart-ai/weather.ts';

Deno.serve(async (req) => {
  const cors = corsHeaders(req);
  const fail = (message: string, status = 400) => json(status, { success: false, message }, cors);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return fail('Method not allowed', 405);

  const service = isServiceCall(req);
  if (!service) {
    const caller = userClient(req);
    const [{ data: me }, { data: ok }] = await Promise.all([
      caller.auth.getUser(),
      caller.rpc('has_panel_perm', { p_module: 'settings', p_edit: true }),
    ]);
    if (!me?.user) return fail('Oturum gerekli', 401);
    if (ok !== true) return fail('Bu işlem için Ayarlar düzenleme yetkisi gerekli', 403);
  }

  const body = (await readJson(req)) ?? {};
  const db = adminClient();
  try {
    const { data: rows } = await db.from('app_settings').select('key, value').in('key', ['smart.weather', 'smart.automations']);
    // deno-lint-ignore no-explicit-any
    const cfg: any = rows?.find((r) => r.key === 'smart.weather')?.value || {};
    // Hava kampanyaları Otomasyonlar'ın tetikleyicisi: ikisi de açık olmalı (SQL _mod_on ile aynı).
    // deno-lint-ignore no-explicit-any
    const automationsOn = (rows?.find((r) => r.key === 'smart.automations')?.value as any)?.enabled === true;
    // deno-lint-ignore no-explicit-any
    const test: any = body.test && typeof body.test === 'object' ? body.test : null;

    if (!test && (cfg.enabled !== true || !automationsOn)) return json(200, { success: true, skipped: 'disabled' }, cors);

    const lat = Number(test?.lat ?? cfg?.location?.lat);
    const lon = Number(test?.lon ?? cfg?.location?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      return fail('Önce işletme konumunu girin');
    }

    const enabled = { open_meteo: true, met_no: true, wttr: true, ...(cfg.sources || {}) };
    const jobs: Promise<Reading>[] = [];
    if (enabled.open_meteo) jobs.push(openMeteo(lat, lon));
    if (enabled.met_no) jobs.push(metNo(lat, lon));
    if (enabled.wttr) jobs.push(wttr(lat, lon));
    if (!jobs.length) return fail('En az bir hava kaynağı açık olmalı');
    const readings = await Promise.all(jobs);
    const cons = consensus(readings, Number(cfg.min_agreement) || 2);

    if (test) return json(200, { success: true, test: true, sources: readings, consensus: cons }, cors);

    const { error: insErr } = await db.from('weather_snapshots').insert({
      lat, lon, sources: readings, consensus: cons, trigger: service ? 'cron' : 'manual',
    });
    if (insErr) throw new Error('Kaydedilemedi: ' + insErr.message);

    let autopilot: Record<string, unknown> | null = null;
    try {
      const { data: chk } = await db.rpc('micro_autopilot_check');
      if (chk?.go) {
        const draft = await weatherCampaignDraft(db, { auto: chk });
        const { data: id, error: apErr } = await db.rpc('micro_autopilot_insert', { p: draft });
        autopilot = apErr ? { error: apErr.message } : { created: id || null, mode: chk.guardrails?.mode, condition: chk.condition };
      } else if (chk) {
        autopilot = { skipped: chk.reason };
      }
    } catch (e) {
      autopilot = { error: (e as Error).message };
    }

    // Etkinleştir + bildirimleri kuyruğa al (SQL; push'u send-notification gönderir).
    const { data: activated, error: evErr } = await db.rpc('micro_campaign_evaluate');
    if (evErr) throw new Error('Değerlendirilemedi: ' + evErr.message);
    log('weather_sync', { trigger: service ? 'cron' : 'manual', ok: cons.sources_ok, activated: (activated || []).length });
    return json(200, { success: true, sources: readings, consensus: cons, activated: activated || [], autopilot }, cors);
  } catch (e) {
    log('weather_sync_error', { message: (e as Error).message?.slice(0, 200) });
    return fail((e as Error).message || 'Hava durumu alınamadı', 500);
  }
});
