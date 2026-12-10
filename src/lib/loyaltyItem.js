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

export { capTr, DEFAULT_ITEM, deriveItem, ITEM_FORMS, ITEM_SETTING_KEY, lowerTr } from './loyaltyItemForms';

// Aynı ham değer için tek hesap (getLoyaltyItem sık çağrılır).
let memoRaw;
let memoItem = { ...DEFAULT_ITEM };
const fromRaw = (raw) => {
  if (raw !== memoRaw) {
    memoRaw = raw;
    memoItem = deriveItem(raw);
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
