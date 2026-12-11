/**
 * smartModules — panelden açılan "Akıllı Modüller"in uygulama istemcisi
 * (Koordinat config/smartModules.js karşılığı).
 *
 * Modüller (panel › Akıllı Modüller; app_settings smart.*). HEPSİ VARSAYILAN KAPALI; kapalı
 * modülde sunucu boş döner ve bu dosya hiçbir şey çizdirmez:
 *   smart.weather (+ smart.automations) → hava fırsatları (anasayfa kartı + QR sonucunda ödül)
 *   smart.churn                          → "Seni özledik" hediye kartı
 *   smart.content_calendar               → zamanlama SUNUCUDA (açılış: lib/appConfig pickSplashSetting)
 *   dil                                   → set_preferred_language (cihaz dili; push metinleri EN/TR)
 *
 * AĞ: anasayfa için TEK RPC (home_smart_feed), 2 dk bellekte. Modül durumları herkese açık
 * olmadığından istemci modülleri ayrıca sormaz; sunucu kapalı modülleri atlar (boş {} döner).
 * Sunucu: supabase/migrations/20261212100200_smart_modules.sql
 */
import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { isSupabaseConfigured, supabase } from './supabase';
import { useSession } from './session';
import { fillItem, getLoyaltyItem } from './loyaltyItem';
import { LANG, t, tp } from '../i18n';

const FEED_TTL = 2 * 60 * 1000;

let feedCache = null;
let feedAt = 0;
let feedUser = null;

const signedInUser = () => {
  const s = useSession.getState();
  return isSupabaseConfigured && s.status === 'signedIn' ? s.userId : null;
};

/** Cihaz dili: 'en' ya da 'tr' (uygulama arayüzü Türkçe; yalnız bildirim dili için). */
// Uygulamanın etkin dili (Ayarlar › Dil; "Sistem" → cihaz dili). Sunucu tarafı bildirim ve
// akıllı modül metinleri de bu dilde hazırlanır.
export function deviceLanguage() {
  return LANG;
}

let langSyncedFor = null;
/** Cihaz dilini profile yaz (otomasyon / hava bildirimleri bu dille gider). Oturum başına bir kez; hata yutulur. */
export function syncPreferredLanguage() {
  const uid = signedInUser();
  if (!uid || langSyncedFor === uid) return;
  langSyncedFor = uid;
  supabase.rpc('set_preferred_language', { p_lang: deviceLanguage() }).then(
    () => {},
    () => {
      langSyncedFor = null;
    },
  );
}

/** Anasayfa akıllı akışı: { weather: { deals[] }, welcome_back } — modüller kapalıysa {}. */
export async function fetchSmartFeed(force = false) {
  const uid = signedInUser();
  if (!uid) return null;
  if (!force && feedCache && feedUser === uid && Date.now() - feedAt < FEED_TTL) return feedCache;
  try {
    // Uygulama arayüzü Türkçe olduğundan kart metinleri Türkçe istenir.
    const { data, error } = await supabase.rpc('home_smart_feed', { p_lang: LANG });
    if (error) return feedUser === uid ? feedCache : null;
    feedCache = data || null;
    feedAt = Date.now();
    feedUser = uid;
  } catch {
    // ağ yok — son bilinen
  }
  return feedUser === uid ? feedCache : null;
}

export function invalidateSmartFeed() {
  feedAt = 0;
}

/**
 * QR okutma sonrası hava kampanyası kazanımı:
 * { title, bonus_stamps, free_coffees, discount_percent, discount_label, stamps, rewards, goal }.
 * Bu okutmada kampanya yoksa (ya da modül kapalıysa) null.
 */
export async function fetchMicroPromo(token) {
  if (!token || !signedInUser()) return null;
  try {
    const { data, error } = await supabase.rpc('micro_promo_for_token', { p_token: token });
    if (error || !data?.title) return null;
    invalidateSmartFeed();
    return data;
  } catch {
    return null;
  }
}

/** QR sonucu için tek satır: "☔ Yağmur sürprizi: +1 yaprak, %10 indirim (Tatlılarda)". */
export function microPromoLine(p) {
  if (!p) return '';
  const parts = [];
  if (p.bonus_stamps > 0) parts.push(tp(p.bonus_stamps, '+{n} yaprak', '+{n} leaf', '+{n} leaves'));
  if (p.free_coffees > 0) {
    const it = getLoyaltyItem();
    parts.push(t('{n} ücretsiz {name}', { n: p.free_coffees, name: it.name, plural: p.free_coffees === 1 ? it.name : it.plural }));
  }
  if (p.discount_percent > 0) parts.push(`${t('%{n} indirim', { n: p.discount_percent })}${p.discount_label ? ` (${p.discount_label})` : ''}`);
  return `☔ ${fillItem(p.title)}${parts.length ? `: ${parts.join(', ')}` : ''}`;
}

/** Anasayfa kancası: akıllı akış (hava fırsatları + "Seni özledik"); odaklanınca tazelenir. */
export function useSmartHome() {
  const [feed, setFeed] = useState(() => (feedUser && feedUser === signedInUser() ? feedCache : null));
  const alive = useRef(true);

  const load = useCallback(async (force = false) => {
    syncPreferredLanguage();
    const f = await fetchSmartFeed(force);
    if (!alive.current) return;
    setFeed((prev) => (JSON.stringify(prev) === JSON.stringify(f) ? prev : f));
  }, []);

  useFocusEffect(
    useCallback(() => {
      alive.current = true;
      load();
      return () => {
        alive.current = false;
      };
    }, [load]),
  );

  return { feed, reload: load };
}
