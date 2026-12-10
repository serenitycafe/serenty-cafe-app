/**
 * Panelden yönetilen açılış görseli (Ayarlar → Açılış & Karşılama → Açılış Ekranı).
 *
 * Native açılış ekranı kalkınca, panelde ayarlanan süre boyunca tam ekran 9:16 görsel (yoksa
 * zemin rengi + Serenity logosu) gösterilir, sonra yumuşakça kaybolur. Panelde hiç kayıt yoksa
 * hiçbir şey çizilmez (bugünkü davranış).
 *
 * ⚠️ ÖNBELLEK ŞART: açılış ağı bekleyemez. Yapılandırma AsyncStorage'dan ANINDA okunur (bir önceki
 * açılıştan kalan); ağdan gelen taze değer bir SONRAKİ açılış için yazılır. Panelden yapılan
 * değişiklik kullanıcıya bir açılış gecikmeli yansır (panelde de böyle yazıyor).
 */
import { useEffect, useRef, useState } from 'react';
import { Animated, Image, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { Wordmark } from './ui';
import { normalizeSplash, pickSplashSetting } from '../lib/appConfig';
import { useCatalogStore } from '../state/catalog';

const CACHE_KEY = 'serenity_splash_v1';

// Modül yüklenir yüklenmez okunmaya başlar: fontlar yüklenene kadar çoğunlukla hazırdır.
let cached;
const cachedPromise = AsyncStorage.getItem(CACHE_KEY)
  .then((raw) => {
    cached = raw ? normalizeSplash(JSON.parse(raw)) : null;
    return cached;
  })
  .catch(() => {
    cached = null;
    return null;
  });
// Soğuk açılış başına bir kez.
let shown = false;

function useCacheWriter() {
  const value = useCatalogStore((s) => (s.source === 'server' ? pickSplashSetting(s.publicSettings) : undefined));
  useEffect(() => {
    if (value === undefined) return;
    const cfg = normalizeSplash(value);
    if (cfg) {
      AsyncStorage.setItem(
        CACHE_KEY,
        JSON.stringify({ image_url: cfg.url, duration_ms: cfg.durationMs, background_color: cfg.backgroundColor }),
      ).catch(() => {});
      // Görsel bir sonraki açılış için şimdiden indirilsin.
      if (cfg.url) Image.prefetch(cfg.url).catch(() => {});
    } else {
      AsyncStorage.removeItem(CACHE_KEY).catch(() => {});
    }
  }, [value]);
}

export default function SplashOverlay() {
  useCacheWriter();
  const [cfg, setCfg] = useState(() => (shown ? null : cached));
  const [gone, setGone] = useState(shown);
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (shown) return undefined;
    let alive = true;
    let timer;
    cachedPromise.then((c) => {
      if (!alive) return;
      shown = true;
      if (!c) {
        setGone(true);
        return;
      }
      setCfg(c);
      timer = setTimeout(() => {
        Animated.timing(opacity, { toValue: 0, duration: 350, useNativeDriver: true }).start(() => alive && setGone(true));
      }, c.durationMs);
    });
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [opacity]);

  if (gone || !cfg) return null;
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, styles.root, { backgroundColor: cfg.backgroundColor, opacity }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {cfg.url ? (
        <Image source={{ uri: cfg.url }} resizeMode="cover" style={StyleSheet.absoluteFill} />
      ) : (
        <View style={styles.center}>
          <Wordmark size="lg" tone="light" align="center" />
        </View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { zIndex: 1000, elevation: 1000 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
