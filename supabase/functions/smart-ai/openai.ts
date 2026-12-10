// =============================================================================
// OpenAI yardımcıları — JSON sohbet (smart-ai, weather-sync otomatik pilot)
// =============================================================================
// Ortam: OPENAI_API_KEY (zorunlu) · SMART_AI_MODEL (vars. gpt-4o)
// =============================================================================

import { fillItem, loadLoyaltyItem } from '../_shared/loyaltyItem.ts';

export const TEXT_MODEL = Deno.env.get('SMART_AI_MODEL') || 'gpt-4o';
export const BUSINESS = 'Serenity Cafe (Türkiye\'de bir kahve dükkânı; sadakat uygulaması: kasada QR okut → yaprak, Huzur Kartı dolunca ücretsiz {urun})';

export class AiConfigError extends Error {}

function key() {
  const k = Deno.env.get('OPENAI_API_KEY');
  if (!k) throw new AiConfigError('AI yapılandırılmamış: OPENAI_API_KEY sırrı eksik (supabase secrets set OPENAI_API_KEY=…)');
  return k;
}

/** Sistem + kullanıcı mesajı → JSON nesne. Zaman aşımı 60 sn. {urun…} yer tutucuları ödül ürünüyle doldurulur. */
// deno-lint-ignore no-explicit-any
export async function chatJSON(system: string, user: string, temperature = 0.7, model = TEXT_MODEL): Promise<any> {
  const item = await loadLoyaltyItem();
  system = fillItem(system, item);
  user = fillItem(user, item);
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    signal: AbortSignal.timeout(60_000),
    headers: { Authorization: `Bearer ${key()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      temperature,
      max_tokens: 3000,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  });
  if (!res.ok) {
    console.error('OpenAI chat', res.status, (await res.text()).slice(0, 400));
    throw new Error('AI yanıt vermedi (' + res.status + ')');
  }
  const out = await res.json();
  try {
    return JSON.parse(out?.choices?.[0]?.message?.content || '{}');
  } catch {
    throw new Error('AI yanıtı okunamadı');
  }
}

/** Kısa metin alanı: kırp + boşluk temizle. */
export const clip = (v: unknown, n: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
