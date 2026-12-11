/**
 * Sadakat ödül ürünü (panel › Ayarlar › Sadakat: "kahve" → "bira", "çay", "tatlı"…).
 * Kaynak: herkese açık `app_settings['loyalty.item']` → katalog deposu `publicSettings`.
 *
 *   { name, acc, dat, loc, abl, gen, ins, plural, poss2, poss2_acc, poss3, emoji }
 *
 * Eksik ya da boş form `name` üzerinden Türkçe ses uyumuyla türetilir (sunucudaki
 * public.loyalty_item ile aynı algoritma); `name` de yoksa varsayılan "kahve" formları kullanılır.
 *
 * Serbest metinlerde yer tutucular: {urun}, {urun.acc}, {urun.dat} … {urun.emoji};
 * büyük harfle başlayan sürüm ({Urun}, {Urun.acc} …) aynı formu ilk harfi büyütülmüş döner.
 * Bilinmeyen yer tutucu olduğu gibi kalır.
 */
import { useCallback, useMemo } from 'react';

import { getPublicSetting, usePublicSetting } from './appConfig';
import { DEFAULT_ITEM, deriveItem, fillItemWith, ITEM_SETTING_KEY } from './loyaltyItemForms';
import { isEN } from '../i18n';

export { capTr, DEFAULT_ITEM, deriveItem, ITEM_FORMS, ITEM_SETTING_KEY, lowerTr } from './loyaltyItemForms';

// İngilizce arayüzde ödül ürünü: Türkçe ek biçimleri yerine tek İngilizce ad (bilinen ürünler
// çevrilir; bilinmeyen ad olduğu gibi kalır). Tüm formlar aynı ada eşlenir, çoğul ayrıca.
const EN_ITEMS = {
  kahve: ['coffee', 'coffees'],
  çay: ['tea', 'teas'],
  bira: ['beer', 'beers'],
  tatlı: ['dessert', 'desserts'],
  dondurma: ['ice cream', 'ice creams'],
  pizza: ['pizza', 'pizzas'],
  burger: ['burger', 'burgers'],
  hamburger: ['burger', 'burgers'],
  kurabiye: ['cookie', 'cookies'],
  kokteyl: ['cocktail', 'cocktails'],
  limonata: ['lemonade', 'lemonades'],
  smoothie: ['smoothie', 'smoothies'],
  waffle: ['waffle', 'waffles'],
  kruvasan: ['croissant', 'croissants'],
};
function toEnglish(item) {
  const [one, many] = EN_ITEMS[item.name] || [item.name, item.name];
  const out = { emoji: item.emoji };
  for (const f of ITEM_FORMS_ALL) out[f] = one;
  out.plural = many;
  return out;
}
const ITEM_FORMS_ALL = ['name', 'acc', 'dat', 'loc', 'abl', 'gen', 'ins', 'plural', 'poss2', 'poss2_acc', 'poss3'];

// Aynı ham değer için tek hesap (getLoyaltyItem sık çağrılır).
let memoRaw;
let memoItem = isEN ? toEnglish(DEFAULT_ITEM) : { ...DEFAULT_ITEM };
const fromRaw = (raw) => {
  if (raw !== memoRaw) {
    memoRaw = raw;
    const tr = deriveItem(raw);
    memoItem = isEN ? toEnglish(tr) : tr;
  }
  return memoItem;
};

/** Bileşen dışı (sabitler, toast, bildirim) için anlık ödül ürünü. */
export const getLoyaltyItem = () => fromRaw(getPublicSetting(ITEM_SETTING_KEY));

/** Bileşenlerde: const item = useLoyaltyItem(); → item.name, item.poss2_acc … */
export function useLoyaltyItem() {
  const raw = usePublicSetting(ITEM_SETTING_KEY);
  return useMemo(() => fromRaw(raw), [raw]);
}

/** {urun…}/{Urun…} yer tutucularını doldurur; bilinmeyen yer tutucu olduğu gibi kalır. */
export const fillItem = (text, item) => fillItemWith(text, item || getLoyaltyItem());

/**
 * t benzeri yardımcı: const tx = useItemText(); tx('Ücretsiz {urun.poss2} hazır').
 * Ödül ürünü panelden değişince bileşen yeniden çizilir.
 */
export function useItemText() {
  const item = useLoyaltyItem();
  return useCallback((text) => fillItem(text, item), [item]);
}
