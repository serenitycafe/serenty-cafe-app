/**
 * Uzak bildirimler: izin + token alınır, register_push_token RPC ile sunucuya kaydedilir.
 * - Android: Firebase Cloud Messaging cihaz token'ı (getDevicePushTokenAsync) → provider 'fcm'.
 *   Sunucu (send-notification) bu cihazlara doğrudan FCM HTTP v1 ile gönderir. google-services.json gerekir.
 * - iOS: Expo push token'ı (APNs, Expo Push Service) → provider 'expo'.
 * İzin bağlam içinde istenir (ilk yaprak, bildirim ayarı), açılışta değil. Çıkışta token kaldırılır.
 * Token yenilenirse (FCM zaman zaman döndürür) addPushTokenListener ile yeniden kaydedilir.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { rpc } from './api';
import { ensureNotificationPermission } from './notify';

const TOKEN_KEY = '@serenity/push-token';

const appVersion = () => String(Constants.expoConfig?.version ?? '').slice(0, 20) || null;

/** Android: FCM kayıt token'ı. google-services.json olmayan derlemede null (Expo token'ına düşülür). */
async function fcmToken() {
  try {
    const t = await Notifications.getDevicePushTokenAsync();
    return t?.type === 'android' && typeof t.data === 'string' && t.data.length >= 20 ? t.data : null;
  } catch {
    return null;
  }
}

async function saveToken(token, provider) {
  const res = await rpc('register_push_token', { p_token: token, p_platform: Platform.OS, p_app_version: appVersion(), p_provider: provider });
  if (res && res.ok === false) return false;
  const prev = await AsyncStorage.getItem(TOKEN_KEY).catch(() => null);
  if (prev && prev !== token) await rpc('unregister_push_token', { p_token: prev }, { timeout: 6000 }).catch(() => {});
  await AsyncStorage.setItem(TOKEN_KEY, token).catch(() => {});
  return true;
}

let rotationSub = null;
/** FCM token'ı yenilendiğinde yeni token'ı kaydeder (yalnız Android/FCM; Expo token'ı sabittir). */
function watchTokenRotation() {
  if (rotationSub || Platform.OS !== 'android') return;
  rotationSub = Notifications.addPushTokenListener((t) => {
    if (t?.type === 'android' && typeof t.data === 'string' && t.data.length >= 20) saveToken(t.data, 'fcm').catch(() => {});
  });
}

const projectId = () => Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? null;

/**
 * @param {{ ask?: boolean }} opts ask=true ise izin yoksa istenir; aksi halde yalnızca izin zaten verildiyse kaydedilir.
 * @returns {Promise<boolean>}
 */
export async function registerPush({ ask = false } = {}) {
  if (Platform.OS === 'web') return false;
  const pid = projectId();
  if (!pid) return false;
  try {
    const granted = ask ? await ensureNotificationPermission() : (await Notifications.getPermissionsAsync()).granted;
    if (!granted) return false;
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', { name: 'Serenity Cafe', importance: 5 /* AndroidImportance.DEFAULT */ }).catch(() => {});
    }
    const fcm = Platform.OS === 'android' ? await fcmToken() : null;
    const token = fcm ?? (await Notifications.getExpoPushTokenAsync({ projectId: pid })).data;
    if (!token) return false;
    const ok = await saveToken(token, fcm ? 'fcm' : 'expo');
    if (ok) watchTokenRotation();
    return ok;
  } catch {
    // Simülatör, ağ ya da izin sorunu: sessizce geç.
    return false;
  }
}

/** Çıkış/hesap silme öncesi: bu cihaza push gönderilmesin. */
export async function unregisterPush() {
  try {
    rotationSub?.remove();
    rotationSub = null;
    const token = await AsyncStorage.getItem(TOKEN_KEY);
    if (!token) return;
    await rpc('unregister_push_token', { p_token: token }, { timeout: 6000 }).catch(() => {});
    await AsyncStorage.removeItem(TOKEN_KEY);
  } catch {
    // yok say
  }
}
