// =============================================================================
// smart-ai — Akıllı Modüller için AI üretimi (panel + zamanlayıcı)
// =============================================================================
// POST { action, ... }
//   weather_campaign  { brief?, condition?, reward_type? } → { campaign }   hava kampanyası taslağı (KAYDETMEZ)
//   automation_copy   { trigger, params, steps, brief }    → { name, steps } otomasyon metinleri (KAYDETMEZ)
//   campaign_draft    { name, segment, segment_params, reward_*, goal, auto? } → { campaign }  smart_campaigns taslağı
//   campaign_regenerate { campaign_id, note? }              → { campaign }
// Kimlik: panel kullanıcısı (hava/otomasyon: 'settings' düzenleme; kampanya: 'analytics' düzenleme)
// ya da zamanlayıcı (x-cron-secret / servis anahtarı — yalnız churn otomatik önerisi).
// Sırlar: OPENAI_API_KEY (zorunlu), SMART_AI_MODEL (isteğe bağlı), PANEL_ORIGINS (CORS).
// =============================================================================
import { adminClient, corsHeaders, isServiceCall, json, log, readJson, userClient } from '../_shared/common.ts';
import { AiConfigError } from './openai.ts';
import { automationCopy } from './automation.ts';
import { weatherCampaignDraft } from './weather.ts';
import { campaignDraft, campaignRegenerate } from './campaign.ts';

const MODULE_FOR: Record<string, string> = {
  weather_campaign: 'settings',
  automation_copy: 'settings',
  campaign_draft: 'analytics',
  campaign_regenerate: 'analytics',
};

Deno.serve(async (req) => {
  const cors = corsHeaders(req);
  const fail = (message: string, status = 400) => json(status, { success: false, message }, cors);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return fail('Method not allowed', 405);

  const body = await readJson(req);
  if (!body) return fail('Geçersiz istek');
  const action = String(body.action || '');
  const mod = MODULE_FOR[action];
  if (!mod) return fail('Bilinmeyen işlem');

  let userId: string | null = null;
  const service = isServiceCall(req);
  if (service) {
    // Zamanlayıcı yalnız churn otomatik önerisini açabilir.
    if (!(action === 'campaign_draft' && body.auto === 'churn' && body.segment === 'churn_risk')) return fail('Yetkisiz', 403);
  } else {
    const caller = userClient(req);
    const [{ data: me }, { data: ok }] = await Promise.all([
      caller.auth.getUser(),
      caller.rpc('has_panel_perm', { p_module: mod, p_edit: true }),
    ]);
    if (!me?.user) return fail('Oturum gerekli', 401);
    if (ok !== true) {
      return fail(mod === 'analytics' ? 'Bu işlem için Analiz düzenleme yetkisi gerekli' : 'Bu işlem için Ayarlar düzenleme yetkisi gerekli', 403);
    }
    userId = me.user.id;
  }

  const db = adminClient();
  try {
    switch (action) {
      case 'automation_copy':
        return json(200, { success: true, ...(await automationCopy(body)) }, cors);
      case 'weather_campaign':
        return json(200, { success: true, campaign: await weatherCampaignDraft(db, body) }, cors);
      case 'campaign_draft':
        return json(200, { success: true, campaign: await campaignDraft(db, body, userId) }, cors);
      case 'campaign_regenerate':
        return json(200, { success: true, campaign: await campaignRegenerate(db, body) }, cors);
    }
    return fail('Bilinmeyen işlem');
  } catch (e) {
    log('smart_ai_error', { action, message: (e as Error).message?.slice(0, 200) });
    return fail((e as Error).message || 'AI isteği başarısız', e instanceof AiConfigError ? 503 : 500);
  }
});
