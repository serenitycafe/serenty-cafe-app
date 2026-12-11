/**
 * Görünüm ve dil tercihleri: EŞZAMANLI okunur (tema ve dil modülleri yüklenirken, ilk çizimden önce).
 * Yerel: expo-secure-store'un senkron getItem/setItem'ı · Web: localStorage.
 *
 *   theme: 'system' | 'light' | 'dark'   (varsayılan: system → telefonun teması)
 *   lang:  'system' | 'tr' | 'en'        (varsayılan: system → cihaz dili İngilizce ise en, aksi tr)
 *
 * Tercih değişince uygulama yeniden yüklenir (reloadApp): stiller modül düzeyinde bir kez
 * hesaplandığı için yeni tema/dil temiz bir açılışla uygulanır.
 */
import { DevSettings, Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const KEYS = { theme: 'serenity_pref_theme', lang: 'serenity_pref_lang' };
const ALLOWED = { theme: ['system', 'light', 'dark'], lang: ['system', 'tr', 'en'] };

function rawGet(key) {
  try {
    if (Platform.OS === 'web') return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
    return SecureStore.getItem(key);
  } catch {
    return null;
  }
}

function rawSet(key, value) {
  try {
    if (Platform.OS === 'web') localStorage.setItem(key, value);
    else SecureStore.setItem(key, value);
  } catch {
    // tercih kaydedilemezse varsayılan (system) geçerli kalır
  }
}

export function getPref(name) {
  const v = rawGet(KEYS[name]);
  return ALLOWED[name].includes(v) ? v : 'system';
}

export function setPref(name, value) {
  if (!ALLOWED[name].includes(value)) return;
  rawSet(KEYS[name], value);
}

/** Uygulamayı yeniden yükler (yayın: expo-updates · geliştirme: DevSettings · web: sayfa yenileme). */
export async function reloadApp() {
  if (Platform.OS === 'web') {
    window.location.reload();
    return;
  }
  if (__DEV__) {
    DevSettings.reload();
    return;
  }
  try {
    const Updates = await import('expo-updates');
    await Updates.reloadAsync();
  } catch {
    DevSettings.reload();
  }
}
