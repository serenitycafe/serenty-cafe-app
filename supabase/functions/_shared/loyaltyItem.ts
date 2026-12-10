// Sadakat ödül ürünü (panel › Ayarlar › Sadakat: "kahve" → "bira", "çay"…) — app_settings['loyalty.item'].
// Eksik/boş form `name` üzerinden Türkçe ses uyumuyla türetilir (public.loyalty_item ve mobil
// src/lib/loyaltyItem.js ile aynı algoritma); `name` de yoksa varsayılan "kahve" formları kullanılır.
// Metinlerde {urun}, {urun.acc} … {urun.emoji}; {Urun…} aynı formu ilk harfi büyütülmüş döner.
import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2';
import { adminClient } from './common.ts';

const FORMS = ['name', 'acc', 'dat', 'loc', 'abl', 'gen', 'ins', 'plural', 'poss2', 'poss2_acc', 'poss3'] as const;
export type LoyaltyItem = Record<(typeof FORMS)[number] | 'emoji', string>;

export const DEFAULT_ITEM: LoyaltyItem = Object.freeze({
  name: 'kahve', acc: 'kahveyi', dat: 'kahveye', loc: 'kahvede', abl: 'kahveden', gen: 'kahvenin',
  ins: 'kahveyle', plural: 'kahveler', poss2: 'kahven', poss2_acc: 'kahveni', poss3: 'kahvesi', emoji: '☕',
});

const BACK = 'aıou';
const VOWELS = 'aıoueiöü';
const HARD = 'fstkçşhp';
const PLAIN: Record<string, string> = { â: 'a', î: 'i', û: 'u' };
const lowerTr = (s: string) => s.replace(/I/g, 'ı').replace(/İ/g, 'i').toLocaleLowerCase('tr-TR');
const capTr = (s: string) => (!s ? s : (s[0] === 'i' ? 'İ' : s[0] === 'ı' ? 'I' : s[0].toLocaleUpperCase('tr-TR')) + s.slice(1));
const clean = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

function inflect(w: string): Record<string, string> {
  const chars = [...w].map((c) => PLAIN[c] || c);
  const v = chars.filter((c) => VOWELS.includes(c)).pop();
  const I = !v ? 'i' : 'aı'.includes(v) ? 'ı' : 'ei'.includes(v) ? 'i' : 'ou'.includes(v) ? 'u' : 'ü';
  const A = v && BACK.includes(v) ? 'a' : 'e';
  const last = chars[chars.length - 1] || '';
  const ve = VOWELS.includes(last);
  const D = HARD.includes(last) ? 't' : 'd';
  const poss2 = w + (ve ? '' : I) + 'n';
  return {
    acc: w + (ve ? 'y' : '') + I, dat: w + (ve ? 'y' : '') + A, loc: w + D + A, abl: w + D + A + 'n',
    gen: w + (ve ? 'n' : '') + I + 'n', ins: w + (ve ? 'y' : '') + 'l' + A, plural: w + 'l' + A + 'r',
    poss2, poss2_acc: poss2 + I, poss3: w + (ve ? 's' : '') + I,
  };
}

/** Ham ayar değeri → tam form kümesi (elle girilen dolu formlar korunur). */
export function deriveItem(raw: unknown): LoyaltyItem {
  const r = (typeof raw === 'string' ? { name: raw } : raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const name = lowerTr(clean(r.name)).replace(/\s+/g, ' ');
  if (!name) return { ...DEFAULT_ITEM };
  const words = name.split(' ');
  const head = words.slice(0, -1).join(' ');
  const der = inflect(words[words.length - 1]);
  const item = { name } as LoyaltyItem;
  for (const f of FORMS.slice(1)) item[f] = clean(r[f]) || (head ? `${head} ${der[f]}` : der[f]);
  item.emoji = clean(r.emoji) || DEFAULT_ITEM.emoji;
  return item;
}

/** Ayarı servis istemcisiyle okur; okunamazsa varsayılan (kahve). */
export async function loadLoyaltyItem(db?: SupabaseClient): Promise<LoyaltyItem> {
  try {
    const { data } = await (db ?? adminClient()).from('app_settings').select('value').eq('key', 'loyalty.item').maybeSingle();
    return deriveItem(data?.value);
  } catch {
    return { ...DEFAULT_ITEM };
  }
}

/** {urun…}/{Urun…} yer tutucularını doldurur; bilinmeyen yer tutucu olduğu gibi kalır. */
export function fillItem(text: string, item: LoyaltyItem): string {
  if (!text || !text.includes('run')) return text;
  return text.replace(/\{([Uu])run(?:\.([a-z0-9_]+))?\}/g, (m, u: string, form = 'name') => {
    const val = form === 'emoji' || (FORMS as readonly string[]).includes(form) ? item[form as keyof LoyaltyItem] : undefined;
    if (val == null) return m;
    return u === 'U' ? capTr(val) : val;
  });
}
