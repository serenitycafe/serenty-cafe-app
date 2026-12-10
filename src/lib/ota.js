/**
 * EAS Update ile sessiz arka plan güncellemesi + panelden "Kritik OTA" (Koordinat useOtaUpdates birebir).
 *
 * 1) Soğuk açılış: expo-updates (app.json updates.checkAutomatically = ON_LOAD, fallbackToCacheTimeout 0)
 *    yeni paketi beklemeden arkada indirir; bir sonraki açılışta devreye girer.
 * 2) Uygulama günlerce arka planda kalıyorsa öne gelişte kontrol edilir, indirilir; en az
 *    APPLY_AFTER_BG_MS arka planda kaldıysa öne gelişte reloadAsync ile uygulanır.
 * 3) KRİTİK: panel (Ayarlar → Sürüm → Kritik OTA) app.ota.critical_after'a bir an yazar. Çalışan paketi
 *    bu andan ESKİ cihaz kritik moddadır: kontrol aralığı 2 dk olur ve indirilen güncelleme beklemeden
 *    uygulanır. Düzeltmeyi alan cihaz (paketi critical_after'dan yeni) kendiliğinden çıkar.
 *
 * Native değişiklikler (yeni paket, izin, SDK) OTA ile GİTMEZ; onlar için mağaza sürümü + panelden
 * minimum sürüm (app.min_version) gerekir. Geliştirmede (__DEV__) ve Updates kapalıyken hiçbir şey yapmaz.
 */
import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import * as Updates from 'expo-updates';

import { isSupabaseConfigured, supabase } from './supabase';
import { markCleanExit } from './health/crashLog';

const CHECK_INTERVAL_MS = 30 * 60 * 1000;
const APPLY_AFTER_BG_MS = 10 * 60 * 1000;
const CRITICAL_CHECK_MS = 2 * 60 * 1000;
const FLAG_TTL_MS = 5 * 60 * 1000;

const enabledHere = () => Platform.OS !== 'web' && !__DEV__ && Updates.isEnabled;

// Çalışan paket panelin "kritik" anından eski mi?
function isRunningBundleBefore(iso) {
  const at = Date.parse(iso);
  if (!Number.isFinite(at)) return false;
  const created = Updates.createdAt ? Updates.createdAt.getTime() : 0;
  return created < at;
}

async function readCriticalAfter() {
  if (!isSupabaseConfigured) return null;
  try {
    const { data, error } = await supabase.from('app_settings').select('value').eq('key', 'app.ota').maybeSingle();
    if (error) return null;
    return data?.value?.critical_after || null;
  } catch {
    return null;
  }
}

export function useOtaUpdates(enabled) {
  const lastCheckRef = useRef(0);
  const bgSinceRef = useRef(null);
  const readyRef = useRef(false);
  const busyRef = useRef(false);
  const criticalRef = useRef(false);
  const flagAtRef = useRef(0);

  useEffect(() => {
    if (!enabled || !enabledHere()) return undefined;

    // Uygulama Sağlığı: bilinçli yeniden başlatma çökme (unclean_exit) sayılmasın.
    const reload = () => markCleanExit().then(() => Updates.reloadAsync()).catch(() => {});

    const refreshCritical = async () => {
      if (Date.now() - flagAtRef.current < FLAG_TTL_MS) return;
      flagAtRef.current = Date.now();
      const iso = await readCriticalAfter();
      criticalRef.current = !!iso && isRunningBundleBefore(iso);
    };

    const checkAndFetch = async () => {
      if (busyRef.current) return;
      await refreshCritical();
      if (readyRef.current) {
        if (criticalRef.current) reload();
        return;
      }
      const interval = criticalRef.current ? CRITICAL_CHECK_MS : CHECK_INTERVAL_MS;
      if (Date.now() - lastCheckRef.current < interval) return;
      busyRef.current = true;
      lastCheckRef.current = Date.now();
      try {
        const res = await Updates.checkForUpdateAsync();
        if (res.isAvailable) {
          const fetched = await Updates.fetchUpdateAsync();
          if (fetched.isNew) {
            readyRef.current = true;
            if (criticalRef.current) reload();
          }
        }
      } catch {
        // ağ yok / sunucu hatası: sonraki öne gelişte denenir
      } finally {
        busyRef.current = false;
      }
    };

    // Açılışta native kontrol zaten çalışıyor; kritik moddaysak hemen kontrol edilir.
    lastCheckRef.current = Date.now();
    refreshCritical().then(() => {
      if (!criticalRef.current) return;
      lastCheckRef.current = 0;
      checkAndFetch();
    });

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') {
        bgSinceRef.current = Date.now();
        return;
      }
      if (state !== 'active') return;
      const bgFor = bgSinceRef.current ? Date.now() - bgSinceRef.current : 0;
      bgSinceRef.current = null;
      if (readyRef.current && bgFor >= APPLY_AFTER_BG_MS) {
        reload();
        return;
      }
      checkAndFetch();
    });
    return () => sub.remove();
  }, [enabled]);

  // Açılıştaki native kontrol güncellemeyi indirip bitirdiyse onu da "hazır" say.
  const { isUpdatePending } = Updates.useUpdates();
  useEffect(() => {
    if (!enabled || !enabledHere() || !isUpdatePending) return;
    readyRef.current = true;
    if (criticalRef.current) markCleanExit().then(() => Updates.reloadAsync()).catch(() => {});
  }, [enabled, isUpdatePending]);
}
