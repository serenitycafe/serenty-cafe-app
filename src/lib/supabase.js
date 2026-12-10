/**
 * Supabase istemcisi (Expo SDK 58 önerilen kurulum: https://docs.expo.dev/guides/using-supabase/).
 *
 * - Yalnızca herkese açık değerler: EXPO_PUBLIC_SUPABASE_URL ve EXPO_PUBLIC_SUPABASE_ANON_KEY (publishable/anon).
 *   Veriyi RLS ve SECURITY DEFINER fonksiyonlar korur. Servis anahtarı ASLA uygulamaya girmez.
 * - Oturum (erişim + yenileme token'ı) expo-secure-store'da (Keychain / Keystore) saklanır. Değerler ~2 KB'ı
 *   aşabildiği için parçalara bölünür (ChunkedSecureStore).
 * - Token yenileme yalnızca uygulama öndeyken çalışır (AppState).
 * - URL polyfill gerekmez: Expo global URL sağlar.
 */
import { createClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { AppState, Platform } from 'react-native';
import { instrumentedFetch } from './health/healthApi';

const RAW_URL = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
const RAW_KEY = (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '').trim();

/** Üretimde yalnızca https; geliştirmede yerel Supabase (http://LAN-IP:54321) serbest. */
function validUrl(v) {
  if (!v) return false;
  if (/^https:\/\/[^\s/]+/i.test(v)) return true;
  return __DEV__ && /^http:\/\/[^\s/]+/i.test(v);
}

export const SUPABASE_URL = validUrl(RAW_URL) ? RAW_URL : null;
export const SUPABASE_ANON_KEY = RAW_KEY || null;
/** Sunucu bağlantısı yapılandırılmış mı? Değilse uygulama önbellek/gömülü içerikle çalışır, giriş yapılamaz. */
export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

if (!isSupabaseConfigured && __DEV__) {
  console.warn('[supabase] EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY tanımlı değil (.env.example).');
}

// ---------------------------------------------------------------------------------------------
// Parçalı güvenli depolama: SecureStore bazı platformlarda ~2048 bayttan büyük değerleri reddeder.
// key → "<key>.n" (parça sayısı) + "<key>.0", "<key>.1", …
// ---------------------------------------------------------------------------------------------
const CHUNK = 1800;
const SS_OPTS = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };
const safeKey = (k) => String(k).replace(/[^A-Za-z0-9._-]/g, '_');

export const ChunkedSecureStore = {
  async getItem(key) {
    const k = safeKey(key);
    const count = Number(await SecureStore.getItemAsync(`${k}.n`, SS_OPTS));
    if (!count) return SecureStore.getItemAsync(k, SS_OPTS);
    const parts = await Promise.all(Array.from({ length: count }, (_, i) => SecureStore.getItemAsync(`${k}.${i}`, SS_OPTS)));
    if (parts.some((p) => p == null)) return null;
    return parts.join('');
  },
  async setItem(key, value) {
    const k = safeKey(key);
    const str = String(value);
    const prev = Number(await SecureStore.getItemAsync(`${k}.n`, SS_OPTS)) || 0;
    const count = Math.max(1, Math.ceil(str.length / CHUNK));
    for (let i = 0; i < count; i += 1) {
      await SecureStore.setItemAsync(`${k}.${i}`, str.slice(i * CHUNK, (i + 1) * CHUNK), SS_OPTS);
    }
    await SecureStore.setItemAsync(`${k}.n`, String(count), SS_OPTS);
    for (let i = count; i < prev; i += 1) await SecureStore.deleteItemAsync(`${k}.${i}`, SS_OPTS).catch(() => {});
    await SecureStore.deleteItemAsync(k, SS_OPTS).catch(() => {});
  },
  async removeItem(key) {
    const k = safeKey(key);
    const count = Number(await SecureStore.getItemAsync(`${k}.n`, SS_OPTS)) || 0;
    await Promise.all([
      ...Array.from({ length: count }, (_, i) => SecureStore.deleteItemAsync(`${k}.${i}`, SS_OPTS).catch(() => {})),
      SecureStore.deleteItemAsync(`${k}.n`, SS_OPTS).catch(() => {}),
      SecureStore.deleteItemAsync(k, SS_OPTS).catch(() => {}),
    ]);
  },
};

// Web'de (geliştirme önizlemesi) SecureStore yoktur; tarayıcının localStorage'ı kullanılır.
const storage = Platform.OS === 'web' ? undefined : ChunkedSecureStore;

export const supabase = createClient(SUPABASE_URL ?? 'https://not-configured.invalid', SUPABASE_ANON_KEY ?? 'not-configured', {
  auth: {
    storage,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
  global: {
    headers: { 'x-client-info': 'serenity-cafe-app/1' },
    // Uygulama Sağlığı: istek gecikmesi / hata oranı + x-request-id (lib/health/healthApi). Yalnız ölçer.
    fetch: (input, init) => instrumentedFetch(input, init, fetch),
  },
});

// Token'ı yalnızca uygulama öndeyken yenile.
if (Platform.OS !== 'web') {
  if (AppState.currentState === 'active') supabase.auth.startAutoRefresh();
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

/** Edge function adresi: `${SUPABASE_URL}/functions/v1/<name>` */
export const functionUrl = (name) => (SUPABASE_URL ? `${SUPABASE_URL}/functions/v1/${name}` : null);
