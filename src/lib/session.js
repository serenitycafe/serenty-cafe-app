/**
 * Oturum ve sunucu durumu senkronu.
 * - Supabase oturumunu dinler (SecureStore'dan geri yüklenir); kullanıcı değişirse yerel önbellek silinir.
 * - Oturum açıldığında ve uygulama öne geldiğinde get_my_state ile tüm kişisel durum çekilir.
 * - Realtime: loyalty_accounts (yaprak/ödül), user_coupons (kupon kullanıldı), feedback_threads (yanıt geldi).
 * - account_disabled / not_authenticated → yerel çıkış.
 */
import { AppState, Platform } from 'react-native';
import { create } from 'zustand';

import { signOutGoogle } from '../services/socialAuth';
import { flushScoreQueue, useAppStore } from '../state/AppState';
import { useCatalogStore } from '../state/catalog';
import { flushAnalytics, setAnalyticsUser, track } from './analytics';
import { rpc, setAuthErrorHandler } from './api';
import { registerPush, unlinkPushUser } from './push';
import { ChunkedSecureStore, isSupabaseConfigured, supabase } from './supabase';
import { toast } from './toast';
import { t } from '../i18n';

export const useSession = create(() => ({
  status: 'loading', // loading | signedOut | signedIn
  userId: null,
  email: null,
  disabled: false, // hesap panelden devre dışı bırakıldı
  recovering: false, // şifre sıfırlama kodu doğrulandı, yeni şifre bekleniyor
  syncing: false,
  syncError: null,
}));

const listeners = new Set();
/** Realtime değişikliklerinde (feedback, kupon) ekranların yenilenmesi için. */
export const onRealtime = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const emit = (table, row) => listeners.forEach((fn) => fn(table, row));

let channel = null;
let lastSync = 0;
let syncPromise = null;
let debounce = null;

const later = () => {
  clearTimeout(debounce);
  debounce = setTimeout(() => syncUser({ force: true, quiet: true }), 1200);
};

function subscribe(uid) {
  unsubscribe();
  channel = supabase
    .channel(`me-${uid}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'loyalty_accounts', filter: `user_id=eq.${uid}` }, (p) => {
      if (p.new?.user_id) useAppStore.getState().patchAccount(p.new);
      emit('loyalty_accounts', p.new);
      later();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'user_coupons', filter: `user_id=eq.${uid}` }, (p) => {
      emit('user_coupons', p.new);
      later();
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'feedback_threads', filter: `user_id=eq.${uid}` }, (p) => {
      if (p.new?.unread_user && !p.old?.unread_user) toast.info(t('Yeni yanıt'), t('Görüşüne Serenity ekibinden yanıt geldi.'));
      emit('feedback_threads', p.new);
      later();
    })
    .subscribe();
}

function unsubscribe() {
  if (channel) supabase.removeChannel(channel).catch(() => {});
  channel = null;
}

/** Tüm kullanıcı durumu. 30 sn içinde tekrar çağrılırsa (force değilse) atlanır. */
export function syncUser({ force = false, quiet = false } = {}) {
  const { status, userId } = useSession.getState();
  if (status !== 'signedIn' || !userId) return Promise.resolve(false);
  if (syncPromise) return syncPromise;
  if (!force && Date.now() - lastSync < 30000) return Promise.resolve(false);
  if (!quiet) useSession.setState({ syncing: true });
  syncPromise = (async () => {
    try {
      const state = await rpc('get_my_state');
      useAppStore.getState().applyServerState(state, userId);
      lastSync = Date.now();
      useSession.setState({ syncError: null });
      return true;
    } catch (e) {
      useSession.setState({ syncError: e });
      return false;
    } finally {
      syncPromise = null;
      useSession.setState({ syncing: false });
    }
  })();
  return syncPromise;
}

async function onSignedIn(session) {
  const uid = session.user.id;
  const prev = useSession.getState().userId;
  // Başka bir hesabın önbelleği bu kullanıcıya görünmesin.
  const cachedUser = useAppStore.getState().userId;
  if (cachedUser && cachedUser !== uid) useAppStore.getState().wipe();
  useSession.setState({ status: 'signedIn', userId: uid, email: session.user.email ?? null, disabled: false });
  if (prev !== uid) {
    setAnalyticsUser(uid);
    subscribe(uid);
    syncUser({ force: true });
    registerPush({ ask: false });
    track('session_start');
    // Çevrimdışıyken biten turların skorları (kuyruk) gönderilsin
    setTimeout(() => flushScoreQueue().catch(() => {}), 3000);
  }
}

/** Depodaki oturumu ağ beklemeden okur (yalnız kullanıcı kimliği için; token'ı istemci yeniler). */
async function readStoredSession() {
  try {
    const key = supabase.auth.storageKey;
    if (!key) return null;
    const raw = Platform.OS === 'web' ? globalThis.localStorage?.getItem(key) : await ChunkedSecureStore.getItem(key);
    if (!raw) return null;
    const s = JSON.parse(raw);
    const sess = s?.currentSession ?? s;
    return sess?.user?.id && sess?.refresh_token ? sess : null;
  } catch {
    return null;
  }
}

let initialized = false;
/** Kök layout'ta bir kez çağrılır. */
export function initSession() {
  if (initialized) return;
  initialized = true;

  setAuthErrorHandler((code) => {
    if (code === 'account_disabled') useSession.setState({ disabled: true });
    signOut({ remote: code !== 'not_authenticated', keepDisabled: code === 'account_disabled' });
  });

  if (!isSupabaseConfigured) {
    useSession.setState({ status: 'signedOut' });
    return;
  }

  // ÖNCE DEPO, SONRA getSession (Koordinat Uygulama Sağlığı #411 dersi): süresi dolmuş token + zayıf
  // ağda getSession yenilemeyi geri çekilmeli tekrarlarla bekler ve açılış saniyelerce asılı kalır.
  // Depodaki oturum yerel ve anında; token arka planda yenilenir. Sunucu oturumu iptal ettiyse
  // yenileme SIGNED_OUT verir ve aşağıdaki dinleyici kullanıcıyı girişe alır.
  (async () => {
    const stored = await readStoredSession();
    if (stored) onSignedIn(stored);
    try {
      const { data } = await supabase.auth.getSession();
      if (data?.session) onSignedIn(data.session);
      else if (!stored) useSession.setState({ status: 'signedOut' });
    } catch {
      if (!stored) useSession.setState({ status: 'signedOut' });
    }
  })();

  supabase.auth.onAuthStateChange((event, session) => {
    // Supabase istemcisi içinde beklememek için sonraki tura ertelenir.
    setTimeout(() => {
      if (session?.user) {
        if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') onSignedIn(session);
      } else if (event === 'SIGNED_OUT') {
        unsubscribe();
        lastSync = 0;
        setAnalyticsUser(null);
        useSession.setState({ status: 'signedOut', userId: null, email: null });
      }
    }, 0);
  });

  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      syncUser();
      useCatalogStore.getState().refresh();
      flushScoreQueue().catch(() => {});
    } else if (state === 'background') {
      flushAnalytics();
    }
  });
}

/** Çıkış: oturum kapatılır, push cihaz bağı çözülür, cihazdaki kullanıcı önbelleği silinir. */
export async function signOut({ keepDisabled = false } = {}) {
  await flushAnalytics();
  unsubscribe();
  lastSync = 0;
  // Yalnızca bu cihazın oturumu kapanır.
  await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
  // Oturum silindikten SONRA: kayıt anonim yapılır → bu cihaza o hesabın bildirimi gitmez
  // (Koordinat unlinkPushUser). Hesap silindiyse satır zaten bağsız kalır (on delete set null).
  unlinkPushUser();
  signOutGoogle();
  setAnalyticsUser(null);
  useAppStore.getState().wipe();
  useSession.setState({ status: 'signedOut', userId: null, email: null, syncError: null, recovering: false, ...(keepDisabled ? null : { disabled: false }) });
}
