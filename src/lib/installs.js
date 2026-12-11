/**
 * Kurulum / edinme kaydı (panel: Analiz → Kayıtlar; Koordinat'taki kurulum takibinin karşılığı).
 *
 * Koordinat cihazları OneSignal SDK'sının ilk açılış kaydından alıyordu. Serenity'de OneSignal yok:
 * uygulama ilk açılışta cihazda rastgele bir kurulum kimliği üretir (reklam/cihaz kimliği DEĞİL;
 * uygulama silinince kaybolur) ve her açılışta track_app_install RPC'siyle bildirir — giriş
 * yapılmadan da. Oturum açılınca aynı kurulum hesaba bağlanır; böylece panel üyenin platformunu
 * (iOS / Android) bilir. Push token'ı varsa eklenir: installs-sync, token'ı pasifleşen (uygulaması
 * silinmiş) kurulumları bu eşleşmeyle işaretler.
 * Gönderilenler: platform, OS sürümü, marka/model, uygulama sürümü, ilk açılış zamanı. Kişisel veri yok.
 * Hata asla yukarı fırlatılmaz: ölçüm uygulamayı bozamaz.
 */
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Application from 'expo-application';
import * as Crypto from 'expo-crypto';
import * as Device from 'expo-device';

import { useSession } from './session';
import { isSupabaseConfigured, supabase } from './supabase';

const ID_KEY = '@serenity/install-id';
const FIRST_KEY = '@serenity/install-first-open';
const PUSH_TOKEN_KEY = '@serenity/push-token'; // src/lib/push.js ile aynı anahtar
const MIN_GAP_MS = 10 * 60 * 1000; // aynı hesapla 10 dakikada bir

let installId = null;
let firstOpen = null;
let lastSent = 0;
let lastUser;
let started = false;

/** Kurulum kimliği (push cihaz kaydı push_register da aynı kimliği kullanır — Koordinat installation_id). */
export async function ensureId() {
  if (installId) return installId;
  const [id, first] = await Promise.all([AsyncStorage.getItem(ID_KEY), AsyncStorage.getItem(FIRST_KEY)]);
  if (id && /^[0-9a-f-]{36}$/i.test(id)) {
    installId = id;
    firstOpen = first || null;
    return installId;
  }
  installId = Crypto.randomUUID();
  // Kurulum zamanı biliniyorsa (native) onu, yoksa şimdiyi ilk açılış say.
  const installedAt = await Application.getInstallationTimeAsync().catch(() => null);
  firstOpen = (installedAt instanceof Date && !Number.isNaN(installedAt.getTime()) ? installedAt : new Date()).toISOString();
  await AsyncStorage.multiSet([[ID_KEY, installId], [FIRST_KEY, firstOpen]]).catch(() => {});
  return installId;
}

async function send(force = false) {
  if (!isSupabaseConfigured || (Platform.OS !== 'ios' && Platform.OS !== 'android')) return;
  const user = useSession.getState().userId ?? null;
  if (!force && user === lastUser && Date.now() - lastSent < MIN_GAP_MS) return;
  lastSent = Date.now();
  lastUser = user;
  try {
    const id = await ensureId();
    const token = await AsyncStorage.getItem(PUSH_TOKEN_KEY).catch(() => null);
    await supabase.rpc('track_app_install', {
      p_install_id: id,
      p_platform: Platform.OS,
      p_os_version: String(Device.osVersion ?? '').slice(0, 32) || null,
      p_brand: String(Device.brand ?? '').slice(0, 40) || null,
      p_model: String(Device.modelName ?? '').slice(0, 80) || null,
      p_app_version: String(Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? '').slice(0, 24) || null,
      p_first_open: firstOpen,
      p_push_token: token || null,
    });
  } catch {
    // ölçüm kaybı kritik değil
  }
}

/** Kök layout'ta bir kez çağrılır: açılış, öne gelme ve oturum değişiminde kurulumu bildirir. */
export function initInstallTracking() {
  if (started) return;
  started = true;
  send(true);
  AppState.addEventListener('change', (s) => {
    if (s === 'active') send();
  });
  // Giriş / çıkış: kurulum hesaba bağlanır (girişte), sonraki açılışlar hesapsız sayılır (çıkışta).
  useSession.subscribe((s, prev) => {
    if (s.userId !== prev.userId && s.status !== 'loading') send(true);
  });
}
