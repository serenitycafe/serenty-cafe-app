/**
 * Uzak bildirimler (Expo Push): izin + token alınır, register_push_token RPC ile sunucuya kaydedilir.
 * İzin bağlam içinde istenir (ilk yaprak, bildirim ayarı), açılışta değil. Çıkışta token kaldırılır.
 * EAS projectId yoksa (app.json → extra.eas.projectId) push kaydı atlanır; yerel bildirimler çalışmaya devam eder.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { rpc } from './api';
import { ensureNotificationPermission } from './notify';

const TOKEN_KEY = '@serenity/push-token';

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
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: pid });
    if (!token) return false;
    const res = await rpc('register_push_token', { p_token: token, p_platform: Platform.OS, p_app_version: String(Constants.expoConfig?.version ?? '').slice(0, 20) || null });
    if (res && res.ok === false) return false;
    await AsyncStorage.setItem(TOKEN_KEY, token).catch(() => {});
    return true;
  } catch {
    // Simülatör, ağ ya da izin sorunu: sessizce geç.
    return false;
  }
}

/** Çıkış/hesap silme öncesi: bu cihaza push gönderilmesin. */
export async function unregisterPush() {
  try {
    const token = await AsyncStorage.getItem(TOKEN_KEY);
    if (!token) return;
    await rpc('unregister_push_token', { p_token: token }, { timeout: 6000 }).catch(() => {});
    await AsyncStorage.removeItem(TOKEN_KEY);
  } catch {
    // yok say
  }
}
