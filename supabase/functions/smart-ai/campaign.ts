// =============================================================================
// smart-ai / campaign — segment kampanyası ("Seni özledik") A/B bildirim metinleri
// =============================================================================
// Alıcıları AI SEÇMEZ: segment kuralları sunucuda (smart_segment_users). AI'a yalnız segment
// açıklaması + kişi SAYISI + hediye gider. Gönderim/hediye yalnız panelde "Gönder" onayıyla
// (smart_campaign_send RPC'si, tek işlem).
// =============================================================================
import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2';
import { BUSINESS, chatJSON, clip } from './openai.ts';
// deno-lint-ignore no-explicit-any
type Db = SupabaseClient<any, any, any>;

const TITLE_MAX = 60;
const MESSAGE_MAX = 180;
const REWARD_LIMITS: Record<string, [number, number]> = { none: [0, 0], stamps: [1, 5], free_coffee: [1, 3], discount: [5, 50] };
type Seg = { key: string; title: string; description: string; params: { key: string; default: number; min: number; max: number }[] };

const clampInt = (v: unknown, lo: number, hi: number, def: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : def;
};

function cleanReward(raw: Record<string, unknown>) {
  const type = String(raw?.reward_type ?? 'none');
  if (!(type in REWARD_LIMITS)) return { reward_type: 'none', reward_amount: 0, reward_valid_days: 14 };
  const [min, max] = REWARD_LIMITS[type];
  return {
    reward_type: type,
    reward_amount: type === 'none' ? 0 : clampInt(raw?.reward_amount, min, max, min),
    reward_valid_days: clampInt(raw?.reward_valid_days, 1, 60, 14),
  };
}

function rewardText(r: { reward_type: string; reward_amount: number; reward_valid_days: number }) {
  switch (r.reward_type) {
    case 'stamps': return `${r.reward_amount} hediye yaprak (hemen Huzur Kartı'na eklenir; kart dolarsa ücretsiz {urun.dat} dönüşür)`;
    case 'free_coffee': return `${r.reward_amount} ücretsiz {urun} (hemen hesabına tanımlanır)`;
    case 'discount': return `%${r.reward_amount} indirim kuponu (uygulamada Ödüllerim'de; kasada QR ile kullanılır, ${r.reward_valid_days} gün geçerli, tek kullanımlık)`;
    default: return 'hediye yok — yalnızca bildirim';
  }
}

function draftSystem() {
  return `Sen ${BUSINESS} için push bildirim metni yazan deneyimli bir metin yazarısın.
İki FARKLI yaklaşımla (A ve B) kısa kampanya bildirimi yaz. Ör. A: sıcak/samimi, B: net fayda.
KURALLAR:
- Türkçe, doğal, samimi ama abartısız. Yanlış ya da uydurma vaat YOK; hediyeyi TAM olarak verilen şekilde anlat.
- Hediye varsa geçerlilik süresini ve nasıl kullanılacağını doğru yaz. Hediye yoksa hediye vaat etme. Damga yerine "yaprak" de.
- Başlık en fazla ${TITLE_MAX - 15} karakter, mesaj en fazla ${MESSAGE_MAX - 30} karakter. En fazla 1-2 emoji.
- Kişi adı, yer tutucu ({ad} vb.) KULLANMA. Büyük harfle bağırma.
- YASAK ifadeler: "son şans", "kaçırma", "hemen", "acele et", "sınırlı sayıda" ve benzeri baskı/korku dili.
ÇIKTI (yalnızca JSON): {"variants": [{"key": "A", "angle": "yaklaşım", "title": "...", "message": "..."}, {"key": "B", "angle": "...", "title": "...", "message": "..."}]}`;
}

async function catalog(db: Db): Promise<Seg[]> {
  const { data, error } = await db.rpc('smart_segment_catalog');
  if (error) throw new Error('Segmentler okunamadı: ' + error.message);
  return Array.isArray(data) ? data : [];
}

function cleanParams(cat: Seg[], segment: string, raw: Record<string, unknown> | null | undefined) {
  const seg = cat.find((s) => s.key === segment);
  if (!seg) return null;
  const out: Record<string, number> = { exclude_recent_days: clampInt(raw?.exclude_recent_days, 0, 90, 14) };
  for (const p of seg.params || []) out[p.key] = clampInt(raw?.[p.key], p.min, p.max, p.default);
  return out;
}

async function writeVariants(cat: Seg[], c: { segment: string; segment_params: Record<string, number>; reward_type: string;
  reward_amount: number; reward_valid_days: number; name?: string }, audience: number, goal: string, note = '') {
  const seg = cat.find((x) => x.key === c.segment);
  const ai = await chatJSON(draftSystem(), JSON.stringify({
    hedef_kitle: seg?.title, kitle_tanimi: seg?.description, parametreler: c.segment_params,
    kisi_sayisi: audience, hediye: rewardText(c), kampanya_amaci: goal || c.name || seg?.title, ek_not: note || undefined,
  }), 0.8);
  const list = (Array.isArray(ai?.variants) ? ai.variants : []).slice(0, 2);
  return ['A', 'B'].map((k, i) => ({
    key: k,
    angle: clip(list[i]?.angle, 60),
    title: clip(list[i]?.title, TITLE_MAX) || "Serenity'den sana özel",
    message: clip(list[i]?.message, MESSAGE_MAX) || 'Seni tekrar görmek isteriz {urun.emoji}',
  }));
}

/** Yeni taslak (panel ya da churn_nightly otomatik önerisi). */
// deno-lint-ignore no-explicit-any
export async function campaignDraft(db: Db, body: any, userId: string | null) {
  const cat = await catalog(db);
  const segment = String(body?.segment || '');
  const params = cleanParams(cat, segment, body?.segment_params);
  if (!params) throw new Error('Geçersiz segment');
  const reward = cleanReward(body);
  const name = clip(body?.name, 80) || cat.find((s) => s.key === segment)?.title || 'Kampanya';
  const { data: audience, error: cErr } = await db.rpc('smart_segment_count', { p_segment: segment, p_params: params });
  if (cErr) throw new Error('Kitle sayılamadı: ' + cErr.message);
  const variants = await writeVariants(cat, { segment, segment_params: params, name, ...reward }, Number(audience) || 0, clip(body?.goal, 300));
  const { data, error } = await db.from('smart_campaigns').insert({
    name, segment, segment_params: params, ...reward, variants, chosen_variant: 'A', ab_test: body?.ab_test === true,
    audience_count: Number(audience) || 0, auto: clip(body?.auto, 20) || null, goal: clip(body?.goal, 600) || null,
    created_by: userId,
  }).select('*').single();
  if (error) throw new Error('Taslak kaydedilemedi: ' + error.message);
  return data;
}

/** Taslağın metinlerini AI ile yeniden yaz. */
// deno-lint-ignore no-explicit-any
export async function campaignRegenerate(db: Db, body: any) {
  const { data: c } = await db.from('smart_campaigns').select('*').eq('id', String(body?.campaign_id || '')).maybeSingle();
  if (!c) throw new Error('Kampanya bulunamadı');
  if (c.status !== 'draft') throw new Error('Gönderilmiş kampanya değiştirilemez');
  const cat = await catalog(db);
  const variants = await writeVariants(cat, c, c.audience_count || 0, c.goal || '', clip(body?.note, 300));
  const { data, error } = await db.from('smart_campaigns').update({ variants }).eq('id', c.id).eq('status', 'draft').select('*').single();
  if (error) throw new Error('Kaydedilemedi: ' + error.message);
  return data;
}
