// =============================================================================
// smart-ai / automation — otomasyon akışı adım metinleri (TR + EN)
// =============================================================================
// Girdi: { trigger, params, steps: [{delay_hours, reward_type, reward_amount, reward_valid_days,
// only_if_no_visit}], brief } — adım YAPISINI panel belirler; AI yalnız başlık/mesaj yazar (kişi
// verisi GİTMEZ). Yer tutucular: {ad} {damga} {kalan} {bedava} {gun}.
// =============================================================================
import { BUSINESS, chatJSON, clip } from './openai.ts';

const TRIGGER_TEXT: Record<string, string> = {
  welcome: 'Uygulamaya yeni kayıt olan kişi (hoş geldin serisi). Amaç: ilk ziyaret, ilk yaprak.',
  first_visit: 'İlk kez {urun} alıp ilk yaprağını kazanan kişi. Amaç: teşekkür, ikinci ziyaret.',
  near_reward_idle: 'Ücretsiz {urun} hakkına {kalan} yaprak kalmış ama birkaç gündür gelmeyen müşteri. Amaç: kartı tamamlatmak.',
  winback: 'Eskiden düzenli gelen ama uzun süredir gelmeyen müşteri (geri kazanma). Amaç: geri getirmek, suçlamadan.',
  unused_free: 'Hesabında kullanılmamış ücretsiz {urun} hakkı olan ve bir süredir gelmeyen müşteri. Amaç: hakkını hatırlatmak.',
};

function rewardText(s: Record<string, unknown>) {
  switch (s.reward_type) {
    case 'stamps': return `${s.reward_amount} hediye yaprak (gönderimle birlikte Huzur Kartı'na EKLENDİ)`;
    case 'free_coffee': return `${s.reward_amount} ücretsiz {urun} (hesabına TANIMLANDI)`;
    case 'discount': return `%${s.reward_amount} indirim kuponu (Ödüllerim'de, kasada QR ile; ${s.reward_valid_days || 7} gün geçerli)`;
    default: return 'hediye yok';
  }
}
const when = (h: number) => (h === 0 ? 'tetiklenince hemen' : h % 24 === 0 ? `${h / 24} gün sonra` : `${h} saat sonra`);

// deno-lint-ignore no-explicit-any
export async function automationCopy(body: any) {
  const trig = TRIGGER_TEXT[body?.trigger];
  if (!trig) throw new Error('Geçersiz tetikleyici');
  // deno-lint-ignore no-explicit-any
  const steps: any[] = Array.isArray(body?.steps) ? body.steps.slice(0, 6) : [];
  if (!steps.length) throw new Error('Önce en az bir adım ekle');
  const plan = steps.map((s, i) =>
    `${i + 1}. adım — ${when(Number(s.delay_hours) || 0)}; hediye: ${rewardText(s)}${s.only_if_no_visit ? '; yalnız hâlâ gelmediyse gider' : ''}`
  ).join('\n');
  const out = await chatJSON(
    `Sen ${BUSINESS} için push bildirimi yazarsın.
Otomatik akış: ${trig}
Parametreler: ${JSON.stringify(body?.params || {})}
KURALLAR:
  • Başlık ≤ 45 karakter, mesaj ≤ 140 karakter. Sıcak, samimi, kısa; emoji en fazla 1. Suçlayıcı/ısrarcı olma.
  • Adımlar bir SERİ: tekrar etme, her adım bir öncekinden farklı açıdan yaklaşsın; son adım en güçlü teklif olabilir.
  • Hediye varsa net söyle ("kartına 1 yaprak ekledik"); yoksa hediye VAADETME. Serenity'de damga yerine "yaprak" denir.
  • Kişiselleştirme için yer tutucu kullanabilirsin: {ad} (ilk ad), {kalan} (ücretsize kalan yaprak), {damga} (karttaki yaprak), {bedava} (ücretsiz {urun} hakkı), {gun} (son ziyaretten beri gün). {ad} en fazla adımların yarısında.
  • title_en/body_en: turistler için doğal İngilizce (yer tutucuları AYNEN koru).
YANIT: {"name": "kısa akış adı", "steps":[{"title","body","title_en","body_en"}]}  — adım sayısı ve sırası AYNI.`,
    `Adım planı:\n${plan}\n\nEk istek: ${String(body?.brief || '—').slice(0, 600)}`,
    0.8,
  );
  // deno-lint-ignore no-explicit-any
  const res = (Array.isArray(out?.steps) ? out.steps : []).slice(0, steps.length).map((x: any) => ({
    title: clip(x?.title, 60), body: clip(x?.body, 180), title_en: clip(x?.title_en, 60), body_en: clip(x?.body_en, 180),
  }));
  if (res.length !== steps.length || res.some((x: { title: string; body: string }) => !x.title || !x.body)) {
    throw new Error('AI eksik metin döndürdü, tekrar dene');
  }
  return { name: clip(out?.name, 80), steps: res };
}
