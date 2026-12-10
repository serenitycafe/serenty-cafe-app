/**
 * Sadakat ödül ürünü: saf yardımcılar (React / depo bağımlılığı yok; katalog deposu da kullanır).
 * Uygulama kodu bunları src/lib/loyaltyItem.js üzerinden içe aktarır.
 * Algoritma sunucudaki public.loyalty_item ile birebir aynıdır.
 */
export const ITEM_SETTING_KEY = 'loyalty.item';

export const ITEM_FORMS = ['name', 'acc', 'dat', 'loc', 'abl', 'gen', 'ins', 'plural', 'poss2', 'poss2_acc', 'poss3'];

export const DEFAULT_ITEM = Object.freeze({
  name: 'kahve',
  acc: 'kahveyi',
  dat: 'kahveye',
  loc: 'kahvede',
  abl: 'kahveden',
  gen: 'kahvenin',
  ins: 'kahveyle',
  plural: 'kahveler',
  poss2: 'kahven',
  poss2_acc: 'kahveni',
  poss3: 'kahvesi',
  emoji: '☕',
});

const BACK = 'aıou';
const FRONT = 'eiöü';
const VOWELS = BACK + FRONT;
const HARD = 'fstkçşhp';
// Şapkalı ünlüler uyumda düz karşılıklarıyla sayılır.
const PLAIN = { â: 'a', î: 'i', û: 'u' };

/** Türkçe küçük harf: I→ı, İ→i. */
export const lowerTr = (s) => String(s ?? '').replace(/I/g, 'ı').replace(/İ/g, 'i').toLocaleLowerCase('tr-TR');

/** İlk harfi Türkçe kurala göre büyütür (i→İ, ı→I). */
export const capTr = (s) => {
  const str = String(s ?? '');
  if (!str) return str;
  const first = str[0] === 'i' ? 'İ' : str[0] === 'ı' ? 'I' : str[0].toLocaleUpperCase('tr-TR');
  return first + str.slice(1);
};

const clean = (v) => (typeof v === 'string' ? v.trim() : '');

/** Tek kelime (çok kelimelide son kelime) için tüm çekimli formlar. */
function inflect(w) {
  const chars = [...lowerTr(w)].map((c) => PLAIN[c] || c);
  const vowels = chars.filter((c) => VOWELS.includes(c));
  const v = vowels[vowels.length - 1];
  const back = v ? BACK.includes(v) : false;
  const I = !v ? 'i' : v === 'a' || v === 'ı' ? 'ı' : v === 'e' || v === 'i' ? 'i' : v === 'o' || v === 'u' ? 'u' : 'ü';
  const A = back ? 'a' : 'e';
  const last = chars[chars.length - 1] || '';
  const vowelEnd = VOWELS.includes(last);
  const D = HARD.includes(last) ? 't' : 'd';
  const poss2 = w + (vowelEnd ? '' : I) + 'n';
  return {
    acc: w + (vowelEnd ? 'y' : '') + I,
    dat: w + (vowelEnd ? 'y' : '') + A,
    loc: w + D + A,
    abl: w + D + A + 'n',
    gen: w + (vowelEnd ? 'n' : '') + I + 'n',
    ins: w + (vowelEnd ? 'y' : '') + 'l' + A,
    plural: w + 'l' + A + 'r',
    poss2,
    poss2_acc: poss2 + I,
    poss3: w + (vowelEnd ? 's' : '') + I,
  };
}

/**
 * Ham ayar değerinden tam form kümesi. Panelde elle girilen formlar korunur, boşlar türetilir.
 * Dize verilirse ad kabul edilir.
 */
export function deriveItem(raw) {
  const r = typeof raw === 'string' ? { name: raw } : raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const name = lowerTr(clean(r.name)).replace(/\s+/g, ' ');
  if (!name) return { ...DEFAULT_ITEM };
  const words = name.split(' ');
  const head = words.slice(0, -1).join(' ');
  const derived = inflect(words[words.length - 1]);
  const item = { name };
  for (const f of ITEM_FORMS.slice(1)) {
    item[f] = clean(r[f]) || (head ? `${head} ${derived[f]}` : derived[f]);
  }
  item.emoji = clean(r.emoji) || DEFAULT_ITEM.emoji;
  return item;
}

const PLACEHOLDER = /\{([Uu])run(?:\.([a-z0-9_]+))?\}/g;

/** {urun…}/{Urun…} yer tutucularını doldurur; bilinmeyen yer tutucu olduğu gibi kalır. */
export function fillItemWith(text, item = DEFAULT_ITEM) {
  if (text == null) return text;
  const s = String(text);
  if (!s.includes('run')) return s;
  return s.replace(PLACEHOLDER, (m, u, form = 'name') => {
    const val = form === 'emoji' ? item.emoji : ITEM_FORMS.includes(form) ? item[form] : undefined;
    if (val == null) return m;
    return u === 'U' ? capTr(val) : val;
  });
}
