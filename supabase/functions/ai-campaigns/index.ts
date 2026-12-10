// POST /functions/v1/ai-campaigns — aylık AI analizi + AI destekli, yönetici onaylı kampanya bildirimi
// (Koordinat functions/ai-campaigns'in Serenity uyarlaması; tablo/RPC: migrations/20261212100700_content_analytics_parity_2.sql)
//
// Kimlik: panel kullanıcısının JWT'si ('analytics' düzenleme yetkisi) ya da zamanlayıcı
// (x-cron-secret = CRON_SECRET / servis anahtarı → yalnız generate_report).
// Veri ilkesi: OpenAI'a YALNIZCA ai_monthly_metrics() toplu sayıları ve segment açıklamaları gider —
// ad, e-posta, kullanıcı kimliği GİTMEZ. Alıcıları AI değil SQL (ai_campaign_segment_users) seçer.
//
// action:
//   generate_report                         → yeni aylık rapor (panelden: saatte 1)
//   draft { segment, segment_params, reward_*, report_id?, recommendation_key?, goal?, name?, ab_test? }
//   regenerate { campaign_id, note? }       → taslakları yeniden yaz
//   update { campaign_id, ...alanlar }      → taslağı düzenle (yalnız draft)
//   preview { segment, segment_params }     → kaç kişi?
//   test_send { campaign_id, variant }      → yalnız çağırana uygulama içi bildirim + push (hediyesiz)
//   send { campaign_id }                    → alıcılar + hediye + bildirim (atomik, SQL) + push tetikleme
//   cancel { campaign_id }
//   refresh { campaign_id }                 → dönüşüm sonuçlarını güncelle
// Sırlar: OPENAI_API_KEY (zorunlu: rapor/taslak), AI_REPORT_MODEL / AI_DRAFT_MODEL (isteğe bağlı).
import { adminClient, corsHeaders, isServiceCall, json, log, readJson, userClient } from '../_shared/common.ts';
import { fillItem, loadLoyaltyItem } from '../_shared/loyaltyItem.ts';

const REPORT_MODEL = Deno.env.get('AI_REPORT_MODEL') || 'gpt-4o';
const DRAFT_MODEL = Deno.env.get('AI_DRAFT_MODEL') || 'gpt-4o-mini';
const BUSINESS =
  "Serenity Cafe (Harbiye, Defne / Hatay'da bir kafe; dijital Huzur Kartı: her {urun.loc} bir yaprak, kart dolunca ücretsiz {urun}; Günün Çarkı kuponları ve oyunlar)";
const REWARD_LIMITS = { stamps: [1, 5], free_coffee: [1, 3], discount: [5, 50] } as const;
const TITLE_MAX = 60;
const MESSAGE_MAX = 180;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Admin = ReturnType<typeof adminClient>;
type Param = { key: string; label: string; default: number; min: number; max: number };
type Catalog = { key: string; title: string; description: string; params: Param[] }[];
type Reward = { reward_type: string; reward_amount: number; reward_valid_days: number };
type Variant = { key: string; angle?: string; title?: string; message?: string };
type Campaign = Reward & {
  id: string;
  name: string;
  status: string;
  segment: string;
  segment_params: Record<string, number>;
  variants: Variant[];
  audience_count: number | null;
};

class HttpError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

const clampInt = (v: unknown, min: number, max: number, dflt: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : dflt;
};
const clip = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
const asObj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

// AI bazen segment yerine metrik adını yazar ("lapsed_30_60", "near_reward_1"…): katalog anahtarı + parametreye çevir.
function normalizeSegment(catalog: Catalog, seg: string, params: unknown) {
  const p: Record<string, unknown> = { ...asObj(params) };
  if (catalog.some((c) => c.key === seg)) return { segment: seg, params: p };
  const base = catalog.map((c) => c.key).sort((a, b) => b.length - a.length).find((k) => seg.startsWith(k + '_'));
  if (!base) return { segment: seg, params: p };
  const nums = seg.slice(base.length + 1).match(/\d+/g)?.map(Number) || [];
  if (base === 'lapsed') {
    if (nums[0] && p.min_days === undefined) p.min_days = nums[0];
    if (nums[1] && p.max_days === undefined) p.max_days = nums[1];
  } else if (nums[0]) {
    const key = ({ never_scanned: 'min_days', one_visit: 'min_days', near_reward: 'stamps_left', regulars: 'min_visits' } as Record<string, string>)[base];
    if (key && p[key] === undefined) p[key] = nums[0];
  }
  return { segment: base, params: p };
}

function cleanParams(catalog: Catalog, segment: string, raw: unknown) {
  const def = catalog.find((c) => c.key === segment);
  if (!def) return null;
  const r = asObj(raw);
  const out: Record<string, number> = {};
  for (const p of def.params) out[p.key] = clampInt(r[p.key], p.min, p.max, p.default);
  if (segment === 'lapsed' && out.max_days <= out.min_days) out.max_days = Math.min(730, out.min_days + 30);
  out.exclude_recent_days = clampInt(r.exclude_recent_days, 0, 90, 14);
  return out;
}

function cleanReward(raw: unknown): Reward {
  const r = asObj(raw);
  const type = String(r.reward_type ?? r.type ?? 'none');
  if (!(type in REWARD_LIMITS)) return { reward_type: 'none', reward_amount: 0, reward_valid_days: 14 };
  const [min, max] = REWARD_LIMITS[type as keyof typeof REWARD_LIMITS];
  return {
    reward_type: type,
    reward_amount: clampInt(r.reward_amount ?? r.amount, min, max, min),
    reward_valid_days: clampInt(r.reward_valid_days ?? r.valid_days, 1, 60, 14),
  };
}

function rewardText(r: Reward) {
  switch (r.reward_type) {
    case 'stamps':
      return `${r.reward_amount} hediye yaprak (hemen Huzur Kartı'na eklenir; kart dolarsa ücretsiz {urun.dat} dönüşür)`;
    case 'free_coffee':
      return `${r.reward_amount} ücretsiz {urun} (hemen hesabına tanımlanır)`;
    case 'discount':
      return `kasada QR okuturken kullanılacak %${r.reward_amount} indirim kuponu (${r.reward_valid_days} gün geçerli, tek kullanımlık)`;
    default:
      return 'hediye yok — yalnızca bildirim';
  }
}

async function openai(system: string, user: string, temperature = 0.4, model = DRAFT_MODEL) {
  const key = Deno.env.get('OPENAI_API_KEY');
  if (!key) throw new HttpError(500, 'missing_secret', 'OPENAI_API_KEY tanımlı değil. Supabase → Edge Functions → Secrets bölümüne ekleyin.');
  // {urun…} yer tutucuları → panelde seçilen ödül ürünü (loyalty.item).
  const item = await loadLoyaltyItem();
  system = fillItem(system, item);
  user = fillItem(user, item);
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      temperature,
      max_tokens: 2500,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
    signal: AbortSignal.timeout(110_000),
  });
  if (!res.ok) {
    log('ai_campaigns_openai', { status: res.status });
    throw new HttpError(502, 'ai_failed', 'AI yanıt vermedi. Biraz sonra tekrar dene.');
  }
  const out = await res.json().catch(() => null);
  try {
    return JSON.parse(out?.choices?.[0]?.message?.content || '{}');
  } catch {
    throw new HttpError(502, 'ai_failed', 'AI yanıtı okunamadı.');
  }
}

// ----------------------------------------------------------------------------- prompts
function reportSystem(catalog: Catalog) {
  return `Sen ${BUSINESS} için çalışan kıdemli bir büyüme ve sadakat analistisin.
Sana yalnızca TOPLU ve ANONİM istatistikler verilir (kişisel veri yok). Görevin:
1) Durumu kısa ve net özetlemek, 2) önemli bulguları sayılarla açıklamak,
3) uygulama kullanımını ve kafe ziyaretlerini artıracak, UYGULANABİLİR kampanya önerileri vermek.

KURALLAR:
- Yalnızca verilen sayılara dayan; uydurma rakam yazma. Emin değilsen "veri yetersiz" de.
- Önceki kampanyaların sonuçlarını (past_campaigns.results: dönüşüm oranı, kontrol grubu) dikkate al.
- Önerilerde SEGMENT'i yalnızca aşağıdaki katalogdan seç ve parametreleri sınırlar içinde ver.
- Hediye türleri: none (yalnızca bildirim), stamps (1-5 yaprak), free_coffee (1-3 ücretsiz {urun}), discount (%5-50 kupon, 1-60 gün geçerli, tek kullanımlık).
  Maliyeti düşün: gerekmedikçe büyük hediye önerme; bazen hediyesiz bildirim en doğrusudur.
- Bildirimler yalnızca ticari ileti izni veren müşterilere gider (users.marketing_consent).
- heatmap_90d: dow 0=Pazar..6=Cumartesi, hour 0-23 (Türkiye saati). Sakin saatleri kampanya zamanlaması için kullan.
- Türkçe yaz, sade ve profesyonel; İngilizce terim kullanma. En fazla 5 öneri, öncelik sırasıyla.
- Öneri, seçtiğin segmentle BİREBİR uyumlu olmalı. Katalogda karşılığı olmayan kitle için öneri verme; onu "insights" içinde yaz.
- Alkol ve tütün ürünü promosyonu önerme.

METRİK SÖZLÜĞÜ:
- users.total: toplam müşteri. users.new_last_30d / new_prev_30d: son 30 gün / ondan önceki 30 günde kayıt olan.
- segments.*: o an o gruptaki kişi sayısı (yalnız ticari ileti izni olanlar). Segmentler birbirini kapsayabilir; toplama.
- visits_by_month: aylık ziyaret-günü, tekil ziyaretçi ve ilk kez gelen (içinde bulunulan ay yarım olabilir).
- feature_correlation_90d: son 90 günde gelenler arasında çark/oyun kullananların ortalama ziyaret günü (korelasyon, nedensellik değil).
- broadcasts_90d.read_rate: uygulama içi bildirimin okunma yüzdesi.

SEGMENT KATALOĞU — "segment" alanına YALNIZCA şu anahtarlardan birini yaz: ${catalog.map((c) => c.key).join(', ')}.
${JSON.stringify(catalog)}

ÇIKTI (yalnızca JSON):
{
  "summary": "3-5 cümlelik genel durum",
  "highlights": [{"label": "kısa etiket", "value": "sayı ya da oran", "note": "kısa yorum"}],
  "insights": [{"title": "bulgu", "detail": "sayılarla açıklama", "impact": "high|medium|low"}],
  "recommendations": [{
    "key": "kisa_benzersiz_anahtar", "title": "öneri başlığı", "why": "neden (sayılarla)",
    "segment": "katalogdaki key", "segment_params": {"param": sayı},
    "reward": {"type": "none|stamps|free_coffee|discount", "amount": sayı, "valid_days": sayı},
    "timing": "ne zaman gönderilmeli", "ab_test": true, "expected": "beklenen etki (dürüst tahmin)"
  }],
  "notes": "veri sınırlamaları / uyarılar"
}`;
}

function draftSystem() {
  return `Sen ${BUSINESS} için push bildirim metni yazan deneyimli bir metin yazarısın.
Serenity'nin dili sakin, sıcak ve zarif ("huzur", "yaprak", "Huzur Kartı"). İki FARKLI yaklaşımla (A ve B) kısa kampanya bildirimi yaz.
KURALLAR:
- Türkçe, doğal, samimi ama abartısız. Uydurma vaat YOK; hediyeyi TAM olarak verilen şekilde anlat.
- Hediye varsa geçerlilik süresini ve nasıl kullanılacağını doğru yaz. Hediye yoksa hediye vaat etme.
- Başlık en fazla ${TITLE_MAX - 15} karakter, mesaj en fazla ${MESSAGE_MAX - 30} karakter. En fazla 1 emoji.
- Kişi adı, yer tutucu ({ad} vb.) KULLANMA. Büyük harfle bağırma.
- YASAK: "son şans", "kaçırma", "hemen", "acele et", "sınırlı sayıda" ve benzeri baskı dili.
ÇIKTI (yalnızca JSON): {"variants": [{"key": "A", "angle": "yaklaşım", "title": "...", "message": "..."}, {"key": "B", "angle": "...", "title": "...", "message": "..."}]}`;
}

// ----------------------------------------------------------------------------- handler
Deno.serve(async (req) => {
  const cors = corsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json(405, { ok: false, code: 'method_not_allowed' }, cors);

  const body = await readJson(req);
  if (!body) return json(400, { ok: false, code: 'bad_request' }, cors);
  const action = String(body.action || '');
  const db: Admin = adminClient();

  // ---- kimlik
  const isService = isServiceCall(req);
  let userId: string | null = null;
  if (!isService) {
    const caller = userClient(req);
    const { data: me } = await caller.auth.getUser();
    const { data: allowed } = await caller.rpc('has_panel_perm', { p_module: 'analytics', p_edit: true });
    if (!me?.user || allowed !== true) {
      return json(403, { ok: false, code: 'forbidden', message: 'Bu işlem için Analiz düzenleme yetkisi gerekir.' }, cors);
    }
    userId = me.user.id;
  } else if (action !== 'generate_report') {
    return json(403, { ok: false, code: 'forbidden', message: 'Zamanlayıcı yalnız aylık rapor üretebilir.' }, cors);
  }
  const ok = (data: Record<string, unknown>) => json(200, { ok: true, ...data }, cors);
  const fail = (status: number, code: string, message: string) => json(status, { ok: false, code, message }, cors);

  try {
    const { data: catalogData, error: catErr } = await db.rpc('ai_campaign_segment_catalog');
    if (catErr) throw new HttpError(500, 'missing_fn', 'Segment kataloğu okunamadı — migration kurulu mu?');
    const catalog = (catalogData || []) as Catalog;
    const segmentTitle = (k: string) => catalog.find((c) => c.key === k)?.title || k;
    const countSegment = async (segment: string, params: Record<string, number>) => {
      const { data, error } = await db.rpc('ai_campaign_segment_count', { p_segment: segment, p_params: params });
      if (error) throw new HttpError(500, 'count_failed', 'Segment hesaplanamadı.');
      return Number(data) || 0;
    };

    // ------------------------------------------------------------ aylık rapor
    if (action === 'generate_report') {
      if (!isService) {
        const { data: last } = await db.from('ai_reports').select('created_at').order('created_at', { ascending: false }).limit(1).maybeSingle();
        const lastMs = last ? Date.parse(String(last.created_at).replace(' ', 'T')) : NaN;
        if (Number.isFinite(lastMs) && Date.now() - lastMs < 60 * 60 * 1000) {
          return fail(429, 'rate_limited', 'Son rapor bir saatten yeni. Biraz sonra tekrar dene.');
        }
      }
      const { data: metrics, error: mErr } = await db.rpc('ai_monthly_metrics');
      if (mErr || !metrics) throw new HttpError(500, 'metrics_failed', 'Metrikler hesaplanamadı.');
      const ai = await openai(reportSystem(catalog), `İSTATİSTİKLER (JSON):\n${JSON.stringify(metrics)}`, 0.3, REPORT_MODEL);

      // Önerileri doğrula: segment katalogda mı, parametre/hediye sınırda mı, gerçek kişi sayısı (SQL) kaç.
      const recs = [];
      for (const r of (Array.isArray(ai?.recommendations) ? ai.recommendations : []).slice(0, 5)) {
        const norm = normalizeSegment(catalog, String(r?.segment || ''), r?.segment_params);
        const params = cleanParams(catalog, norm.segment, norm.params);
        if (!params) continue;
        const reward = cleanReward(r?.reward);
        recs.push({
          key: clip(r?.key, 40) || crypto.randomUUID().slice(0, 8),
          title: clip(r?.title, 120),
          why: clip(r?.why, 600),
          timing: clip(r?.timing, 200),
          expected: clip(r?.expected, 300),
          ab_test: r?.ab_test !== false,
          segment: norm.segment,
          segment_title: segmentTitle(norm.segment),
          segment_params: params,
          ...reward,
          audience: await countSegment(norm.segment, params),
        });
      }
      const report = {
        summary: clip(ai?.summary, 1500),
        highlights: (Array.isArray(ai?.highlights) ? ai.highlights : []).slice(0, 8).map((h: Record<string, unknown>) => ({
          label: clip(h?.label, 60), value: clip(String(h?.value ?? ''), 40), note: clip(h?.note, 160),
        })),
        insights: (Array.isArray(ai?.insights) ? ai.insights : []).slice(0, 8).map((i: Record<string, unknown>) => ({
          title: clip(i?.title, 120), detail: clip(i?.detail, 600),
          impact: ['high', 'medium', 'low'].includes(String(i?.impact)) ? i.impact : 'medium',
        })),
        recommendations: recs,
        notes: clip(ai?.notes, 600),
      };
      const now = new Date();
      const { data: saved, error: sErr } = await db.from('ai_reports').insert({
        period_month: `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-01`,
        metrics, report, model: REPORT_MODEL,
        trigger: isService ? 'cron' : 'manual',
        created_by: userId,
      }).select('*').single();
      if (sErr) throw new HttpError(500, 'save_failed', 'Rapor kaydedilemedi.');
      log('ai_report', { recs: recs.length, trigger: isService ? 'cron' : 'manual' });
      return ok({ report: saved });
    }

    // ------------------------------------------------------------ önizleme
    if (action === 'preview') {
      const segment = String(body.segment || '');
      const params = cleanParams(catalog, segment, body.segment_params);
      if (!params) return fail(400, 'invalid', 'Geçersiz segment.');
      return ok({ audience: await countSegment(segment, params), segment_params: params });
    }

    // ------------------------------------------------------------ taslak (AI 2 metin)
    const writeVariants = async (
      c: Reward & { segment: string; segment_params: Record<string, number>; name?: string },
      audience: number, goal: string, note = '',
    ): Promise<Variant[]> => {
      const seg = catalog.find((x) => x.key === c.segment);
      const ai = await openai(draftSystem(), JSON.stringify({
        hedef_kitle: seg?.title, kitle_tanimi: seg?.description, parametreler: c.segment_params,
        kisi_sayisi: audience, hediye: rewardText(c), kampanya_amaci: goal || c.name || seg?.title,
        ek_not: note || undefined,
      }), 0.8);
      const list = (Array.isArray(ai?.variants) ? ai.variants : []).slice(0, 2);
      return ['A', 'B'].map((k, i) => ({
        key: k,
        angle: clip(list[i]?.angle, 60),
        title: clip(list[i]?.title, TITLE_MAX) || "Serenity'den sana özel",
        message: clip(list[i]?.message, MESSAGE_MAX) || 'Seni yeniden görmek isteriz.',
      }));
    };

    if (action === 'draft') {
      const segment = String(body.segment || '');
      const params = cleanParams(catalog, segment, body.segment_params);
      if (!params) return fail(400, 'invalid', 'Geçersiz segment.');
      const reward = cleanReward(body);
      const name = clip(body.name, 120) || segmentTitle(segment);
      const audience = await countSegment(segment, params);
      const variants = await writeVariants({ segment, segment_params: params, name, ...reward }, audience, clip(body.goal, 300));
      const reportId = typeof body.report_id === 'string' && UUID.test(body.report_id) ? body.report_id : null;
      const { data: c, error } = await db.from('ai_campaigns').insert({
        report_id: reportId,
        recommendation_key: clip(body.recommendation_key, 40) || null,
        name, segment, segment_params: params, ...reward,
        variants, chosen_variant: 'A', ab_test: body.ab_test === true,
        audience_count: audience, created_by: userId,
      }).select('*').single();
      if (error) throw new HttpError(500, 'save_failed', 'Taslak kaydedilemedi.');
      return ok({ campaign: c });
    }

    const id = typeof body.campaign_id === 'string' && UUID.test(body.campaign_id) ? body.campaign_id : '';
    const { data: found } = id ? await db.from('ai_campaigns').select('*').eq('id', id).maybeSingle() : { data: null };
    const c = found as Campaign | null;
    if (!c) return fail(404, 'not_found', 'Kampanya bulunamadı.');

    if (action === 'refresh') {
      const { data } = await db.rpc('ai_campaign_refresh_results', { p_campaign: c.id });
      return ok({ results: data });
    }

    if (c.status !== 'draft') return fail(409, 'invalid_status', 'Bu kampanya artık düzenlenemez.');

    if (action === 'regenerate') {
      const variants = await writeVariants(c, c.audience_count || 0, '', clip(body.note, 300));
      const { data } = await db.from('ai_campaigns').update({ variants, updated_at: new Date().toISOString() }).eq('id', c.id).select('*').single();
      return ok({ campaign: data });
    }

    if (action === 'update') {
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (body.name !== undefined) patch.name = clip(body.name, 120) || c.name;
      if (body.segment !== undefined || body.segment_params !== undefined) {
        const segment = String(body.segment ?? c.segment);
        const params = cleanParams(catalog, segment, body.segment_params ?? c.segment_params);
        if (!params) return fail(400, 'invalid', 'Geçersiz segment.');
        patch.segment = segment;
        patch.segment_params = params;
        patch.audience_count = await countSegment(segment, params);
      }
      if (body.reward_type !== undefined) Object.assign(patch, cleanReward(body));
      if (Array.isArray(body.variants)) {
        const incoming = body.variants as Variant[];
        patch.variants = ['A', 'B'].map((k) => {
          const v = incoming.find((x) => x?.key === k) || c.variants.find((x) => x?.key === k) || ({} as Variant);
          return { key: k, angle: clip(v.angle, 60), title: clip(v.title, TITLE_MAX), message: clip(v.message, MESSAGE_MAX) };
        });
      }
      if (body.chosen_variant !== undefined) patch.chosen_variant = body.chosen_variant === 'B' ? 'B' : 'A';
      if (body.ab_test !== undefined) patch.ab_test = body.ab_test === true;
      if (body.holdout_pct !== undefined) patch.holdout_pct = clampInt(body.holdout_pct, 0, 30, 0);
      if (body.measure_days !== undefined) patch.measure_days = clampInt(body.measure_days, 3, 60, 14);
      const { data, error } = await db.from('ai_campaigns').update(patch).eq('id', c.id).select('*').single();
      if (error) throw new HttpError(500, 'save_failed', 'Kaydedilemedi.');
      return ok({ campaign: data });
    }

    if (action === 'cancel') {
      await db.from('ai_campaigns').update({ status: 'cancelled', updated_at: new Date().toISOString() }).eq('id', c.id);
      return ok({});
    }

    if (action === 'test_send') {
      const v = c.variants.find((x) => x.key === (body.variant === 'B' ? 'B' : 'A'));
      if (!v?.title || !v?.message) return fail(400, 'invalid', 'Metin boş olamaz.');
      // 'system' türü: test, yöneticinin ticari ileti tercihinden bağımsız ulaşsın.
      const { error } = await db.rpc('notify_user', {
        p_user: userId, p_type: 'system', p_title: `[TEST] ${v.title}`, p_body: v.message, p_href: '/notifications',
      });
      if (error) throw new HttpError(500, 'send_failed', 'Test bildirimi yazılamadı.');
      const push = await dispatchPush();
      return ok({ push });
    }

    if (action === 'send') {
      for (const v of c.variants || []) {
        if (!clip(v?.title, TITLE_MAX) || !clip(v?.message, MESSAGE_MAX)) return fail(400, 'invalid', 'Bildirim metinleri boş olamaz.');
      }
      const { data: exec, error } = await db.rpc('ai_campaign_execute', { p_campaign: c.id, p_sent_by: userId });
      if (error) {
        log('ai_campaign_execute', { code: error.code });
        throw new HttpError(500, 'send_failed', 'Kampanya gönderilemedi.');
      }
      if (!exec?.ok) return fail(409, exec?.code || 'send_failed', exec?.message || 'Kampanya gönderilemedi.');
      const push = await dispatchPush();
      log('ai_campaign_sent', { audience: exec.audience, holdout: exec.holdout });
      return ok({ audience: exec.audience, holdout: exec.holdout, push });
    }

    return fail(400, 'unknown_action', 'Geçersiz işlem.');
  } catch (e) {
    if (e instanceof HttpError) return fail(e.status, e.code, e.message);
    log('ai_campaigns_error', { action, message: String((e as Error)?.message || e).slice(0, 200) });
    return fail(500, 'unexpected', 'Beklenmeyen bir hata oluştu.');
  }
});

// Push kuyruğunu hemen boşalt (send-notification dispatch). Erişilemezse dakikalık zamanlayıcı gönderir.
async function dispatchPush() {
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!url || !key) return { queued: true };
  try {
    const res = await fetch(`${url}/functions/v1/send-notification`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'dispatch' }),
      signal: AbortSignal.timeout(60_000),
    });
    const j = await res.json().catch(() => null);
    return { queued: true, sent: Number(j?.queue?.sent) || 0 };
  } catch {
    return { queued: true };
  }
}
