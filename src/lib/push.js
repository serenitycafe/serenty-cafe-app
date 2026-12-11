/**
 * Push bildirimleri — Expo Push Service (Koordinat config/push.js ile aynı yapı).
 * Gönderim sunucuda: supabase/functions/_shared/push.ts (kampanya + kuyruk + push-worker).
 * Teslim: Android → Expo → Firebase Cloud Messaging (FCM v1), iOS → Expo → APNs.
 *
 * CİHAZ KAYDI: her kurulumun rastgele bir kurulum kimliği var (src/lib/installs.js, analitikle aynı);
 * push_register RPC'si bu kimlikle TEK satır tutar. Oturum varsa satır o kullanıcıya bağlanır,
 * oturum yokken yapılan kayıt bağı çözer — çıkışta (oturum silindikten sonra) güvenli çalışır.
 * İzin durumu da yazılır: sunucu izni olmayan cihaza göndermez. Token / izin / kullanıcı / sürüm
 * değişmedikçe ağa çıkılmaz (yerel önbellek; haftada bir "hâlâ buradayım" tazelemesi).
 * İzin bağlam içinde istenir (ilk yaprak, bildirim ayarı), açılışta değil.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Application from 'expo-application';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AppState, Platform } from 'react-native';

import { ensureId } from './installs';
import { ensureNotificationPermission } from './notify';
import { isSupabaseConfigured, supabase } from './supabase';

const TOKEN_KEY = '@serenity/push-token'; // installs.js da okur (kurulum ↔ token eşleşmesi)
const REG_KEY = '@serenity/push-reg-v2';
const REFRESH_MS = 7 * 24 * 3600 * 1000;

const projectId = () => Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? null;
const appVersion = () => String(Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? '').slice(0, 20) || null;

function permissionState(p) {
  if (!p) return 'undetermined';
  if (p.granted) return 'granted';
  if (p.ios?.status === 3 /* IosAuthorizationStatus.PROVISIONAL */) return 'provisional';
  return p.status === 'denied' ? 'denied' : 'undetermined';
}

// Kayıtlar sıraya dizilir: login → logout arka arkaya gelirse son durum kazanır.
let chain = Promise.resolve(false);
function register(reason, { force = false } = {}) {
  const run = chain.then(() => doRegister(reason, force));
  chain = run.catch(() => false);
  return run;
}

async function doRegister(reason, force) {
  if (Platform.OS === 'web' || !isSupabaseConfigured || !Device.isDevice) return false;
  const pid = projectId();
  if (!pid) return false;
  const [instId, perm, sessionRes] = await Promise.all([
    ensureId().catch(() => null),
    Notifications.getPermissionsAsync().catch(() => null),
    supabase.auth.getSession().catch(() => null),
  ]);
  if (!instId) return false;
  const base = { userId: sessionRes?.data?.session?.user?.id ?? null, permission: permissionState(perm), appVersion: appVersion() };

  // Değişiklik yoksa token bile istenmez (getExpoPushTokenAsync Expo sunucusuna gider).
  let prev = null;
  try {
    prev = JSON.parse((await AsyncStorage.getItem(REG_KEY)) || 'null');
  } catch {
    prev = null;
  }
  const fresh = prev && prev.userId === base.userId && prev.permission === base.permission &&
    prev.appVersion === base.appVersion && Date.now() - (prev.at || 0) < REFRESH_MS;
  if (fresh && !force) return true;

  let token;
  try {
    // İzin olmadan da token alınır (Android FCM, iOS APNs kaydı); bildirim yalnız izin verilince görünür.
    token = (await Notifications.getExpoPushTokenAsync({ projectId: pid })).data;
  } catch {
    // Ağ yok / Play Services yok / google-services.json'suz derleme: sonraki açılışta tekrar denenir.
    return false;
  }
  const { error } = await supabase.rpc('push_register', {
    p_installation_id: instId,
    p_token: token,
    p_platform: Platform.OS === 'ios' ? 'ios' : 'android',
    p_permission: base.permission,
    p_app_version: base.appVersion,
    p_os_version: String(Device.osVersion || Platform.Version || '').slice(0, 32) || null,
    p_device_model: Device.modelName || null,
    p_locale: Intl.DateTimeFormat().resolvedOptions().locale || null,
  });
  if (error) {
    if (__DEV__) console.warn(`push_register (${reason}) error:`, error.message);
    return false;
  }
  await AsyncStorage.multiSet([
    [REG_KEY, JSON.stringify({ ...base, token, at: Date.now() })],
    [TOKEN_KEY, token],
  ]).catch(() => {});
  return true;
}

let watching = false;
/** Token değişimi (FCM yenilemesi, geri yükleme) ve ayarlardan izin değişimi yakalanır. */
function watch() {
  if (watching || Platform.OS === 'web') return;
  watching = true;
  try {
    Notifications.addPushTokenListener(() => {
      AsyncStorage.removeItem(REG_KEY).catch(() => {}).finally(() => register('token_changed'));
    });
    AppState.addEventListener('change', (s) => {
      if (s === 'active') register('foreground');
    });
  } catch {
    // yok say
  }
}

/**
 * Cihazı kaydeder / oturumdaki kullanıcıya bağlar (kimlik RPC'de auth.uid()'den alınır).
 * @param {{ ask?: boolean }} opts ask=true ise izin yoksa istenir (bağlamsal).
 * @returns {Promise<boolean>} izin verildi ve cihaz kaydı tamam mı
 */
export async function registerPush({ ask = false } = {}) {
  if (Platform.OS === 'web') return false;
  watch();
  try {
    const granted = ask ? await ensureNotificationPermission() : (await Notifications.getPermissionsAsync()).granted;
    // İzin yoksa da kaydedilir (permission='denied'/'undetermined'): sunucu göndermez, panel sayar.
    const ok = await register(ask ? 'permission' : 'login', { force: ask });
    return !!granted && ok;
  } catch {
    // Simülatör, ağ ya da izin sorunu: sessizce geç.
    return false;
  }
}

/**
 * Çıkışta bağı çöz: oturum silindikten SONRA çağrılır → kayıt user_id = null.
 * Başka biri aynı cihazda giriş yaparsa önceki kullanıcının bildirimlerini almaz.
 */
export function unlinkPushUser() {
  if (Platform.OS === 'web') return Promise.resolve(false);
  return register('logout').catch(() => false);
}

/** Eski ad (geriye uyumluluk): bağı çöz. */
export const unregisterPush = unlinkPushUser;
