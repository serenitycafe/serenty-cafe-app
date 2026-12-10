// =============================================================================
// crashLog — UYGULAMA SAĞLIĞI çekirdeği: hata / çökme / ölçüm kayıtları
// =============================================================================
// Koordinat uygulamasının config/crashLog.js'inden uyarlandı.
// Sunucu: supabase/migrations/20261212100300_app_health.sql (app_health_ingest
// RPC'si, 7 gün saklama). Panel: Yönetim paneli > Uygulama Sağlığı.
// Giriş noktaları:
//   lib/health/telemetry.js   reportError / reportIssue / global handler → captureCrash
//   lib/health/healthApi.js   Supabase istekleri (gecikme, hata, zaman aşımı)
//   lib/health/healthOps.js   kritik işlem sonuçları (QR, hediye, skor, çark) + oyun oturumları
//   lib/health/healthPerf.js  açılış, ekran geçişi, JS takılması (örneklemli)
//
// HER HATA KAYDINDA: olay kimliği (tekilleştirme), tür + kategori + önem,
// mesaj, yığın, en üst fonksiyon, ekran + modül, ilgili istek (uç nokta,
// durum kodu, istek kimliği, süre), son ~40 adım (breadcrumbs), cihaz
// (marka, model, OS, RAM), sürüm (mağaza sürümü + build numarası — kaynak
// haritası eşlemesi bu ikisiyle yapılır: sourcemaps/<platform>/embedded-<sürüm>-<build>.map),
// oturum.
//
// GİZLİLİK: hata + cihaz + ekran + gezinme / uygulama durumu / istek (yalnız
// yol + durum) izleri. Serenity'de ayrı "kullanım analizi rızası" olmadığından
// dokunuş etiketi ve ürün olayı izleri HİÇ tutulmaz (consent = false).
// Hassas desenler (JWT, Bearer, e-posta, telefon, UUID, SRN davet kodu, kasa
// QR içeriği) GÖNDERİLMEDEN maskelenir; sunucu da ayrıca maskeler.
//
// ÇÖKMELER
//   • JS ölümcül: kayıt önce diske, gönderim en fazla 2,5 sn beklenir, sonra
//     RN'in handler'ı (uygulama kapanır). Gönderilemeyen sonraki açılışta gider.
//   • Native çökme (native modül yok): oturum işareti "ön planda + temiz
//     kapanmadı" ise sonraki açılışta unclean_exit yazılır.
//
// SINIRLAR: oturumda en fazla 40 hata, aynı hata oturumda bir kez (ölümcül
// hariç); bekleyen kuyruk 30 hata + 200 ölçüm, 3 günden eski kayıt atılır;
// gönderim toplu (en fazla 20 hata + 100 ölçüm / istek); başarısız gönderim
// üstel bekleme; sunucu kurulum başına saatte 60 hata / 300 ölçüm.
// -----------------------------------------------------------------------------

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Application from 'expo-application';
import * as Crypto from 'expo-crypto';
import * as Device from 'expo-device';
import * as Updates from 'expo-updates';
import { AppState, Platform } from 'react-native';

// Geliştirmede kapalı; test için .env: EXPO_PUBLIC_HEALTH_DEV=1 (+ Metro yeniden başlat).
// Emülatör / simülatör hiç kaydetmez (sunucu da ayrıca reddeder). Web'de kapalı.
export const HEALTH_ENABLED =
  Platform.OS !== 'web' && (!__DEV__ || process.env.EXPO_PUBLIC_HEALTH_DEV === '1') && Device.isDevice !== false;

const INSTALL_KEY = 'health_install_id_v1';
const PENDING_KEY = 'health_pending_v1';
const SESSION_KEY = 'health_session_v1';

const MAX_CRUMBS = 40;
const MAX_PENDING_ERR = 30;
const MAX_PENDING_MET = 200;
const MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;
const MAX_PER_SESSION = 40;
const FATAL_SEND_WAIT_MS = 2500;
const MARKER_THROTTLE_MS = 3000;
const SESSION_GAP_MS = 30 * 60 * 1000;

export const SESSION_ID = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

let installId = null;
let crumbs = [];
let screen = null;
let pendingErr = [];
let pendingMet = [];
let pendingLoaded = false;
let sentThisSession = 0;
const seen = new Set();
let sending = null;
let initDone = false;
let fatalLogged = false;
let markerTimer = null;
let lastMarkerAt = 0;
let flushTimer = null;
let failStreak = 0;
let nextAllowedAt = 0;
let sessionStartPending = true;
let backgroundAt = 0;
let inCapture = false;

// -----------------------------------------------------------------------------
// Yardımcılar
// -----------------------------------------------------------------------------
/** Kullanım analizi rızası — Serenity'de ayrı bir rıza yok; dokunuş/ürün izi tutulmaz. */
export function hasConsent() {
  return false;
}

const clip = (v, n) => (typeof v === 'string' ? v.slice(0, n) : v == null ? undefined : String(v).slice(0, n));

// Sunucudaki _ah_scrub ile AYNI desenler (ikisi birlikte savunma).
const SCRUB = [
  [/eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}/g, '<jwt>'],
  [/bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer <token>'],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '<email>'],
  [/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/g, '<uuid>'],
  [/SERENITY:QR:[A-Za-z0-9]+/gi, 'SERENITY:QR:<qr>'],
  [/SRN-[A-Z0-9]{6}/gi, '<kod>'],
  [/(\+?90[\s-]?)?\b0?5[0-9]{2}[\s-]?[0-9]{3}[\s-]?[0-9]{2}[\s-]?[0-9]{2}\b/g, '<tel>'],
];
export function scrub(v) {
  if (typeof v !== 'string' || !v) return v;
  let s = v;
  for (const [re, rep] of SCRUB) s = s.replace(re, rep);
  return s;
}

// Düz, küçük değerler (iç içe nesne → kırpılmış JSON metni), maskeli.
export function flat(obj, max = 300) {
  if (!obj || typeof obj !== 'object') return undefined;
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v == null) continue;
    if (typeof v === 'object') out[k] = scrub(clip(JSON.stringify(v), max));
    else out[k] = typeof v === 'string' ? scrub(v.slice(0, max)) : v;
  }
  return out;
}

// "game/kahve-kulesi" → "game", "home" → "home", "(tabs)/qr" → "qr"
export function moduleOf(s) {
  if (!s) return undefined;
  return s.split('/')[0] || 'home';
}

export function newId() {
  try {
    return Crypto.randomUUID();
  } catch {
    const h = () => Math.floor(Math.random() * 0x10000).toString(16).padStart(4, '0');
    return `${h()}${h()}-${h()}-4${h().slice(1)}-a${h().slice(1)}-${h()}${h()}${h()}`;
  }
}

// Hermes yığınının en üst anlamlı fonksiyonu (gruplama + panel özeti).
export function topFrame(stack) {
  if (typeof stack !== 'string') return undefined;
  for (const line of stack.split('\n').slice(0, 8)) {
    const m = line.match(/^\s*at\s+([^\s(]+)\s*\(/);
    if (m && !/^(anonymous|Object\.|Promise|tryCallOne|tryCallTwo|doResolve|callFunction)/.test(m[1])) return m[1].slice(0, 120);
  }
  return undefined;
}

export function getScreen() {
  return screen;
}

let _device = null;
function deviceInfo() {
  if (_device) return _device;
  let locale;
  try {
    locale = Intl.DateTimeFormat().resolvedOptions().locale;
  } catch {
    // yut
  }
  // OTA (expo-updates): kaynak haritası OTA paketinde update_id ile, mağaza
  // paketinde (is_embedded_launch) sürüm + build numarasıyla eşlenir.
  let updateCreatedAt;
  try {
    updateCreatedAt = Updates.createdAt ? new Date(Updates.createdAt).toISOString() : undefined;
  } catch {
    // yut
  }
  _device = {
    platform: Platform.OS,
    os_version: clip(Device.osVersion ?? String(Platform.Version ?? ''), 32),
    device_brand: clip(Device.brand, 64),
    device_manufacturer: clip(Device.manufacturer, 64),
    device_model: clip(Device.modelName, 96),
    device_model_id: clip(Device.modelId ?? Device.designName, 64),
    device_memory_mb: Device.totalMemory ? Math.round(Device.totalMemory / 1048576) : undefined,
    is_device: Device.isDevice,
    app_version: clip(Application.nativeApplicationVersion, 32),
    build_number: clip(Application.nativeBuildVersion, 32),
    runtime_version: clip(Updates.runtimeVersion, 32),
    update_id: clip(Updates.updateId, 64),
    update_created_at: updateCreatedAt,
    update_channel: clip(Updates.channel, 32),
    is_embedded_launch: Updates.isEnabled ? Updates.isEmbeddedLaunch : undefined,
    locale: clip(locale, 16),
  };
  return _device;
}

function ctx() {
  return {
    ...deviceInfo(),
    install_id: installId,
    session_id: SESSION_ID,
    consent: hasConsent(),
  };
}

// Native sağlık modülü (Koordinat modules/app-health) Serenity'de yok: iOS
// MetricKit / Android ApplicationExitInfo raporları ve bellek ölçümü alınmaz.
// Native çökmeler oturum işaretinden unclean_exit olarak çıkarılır.
export function nativeHealth() {
  return null;
}

// -----------------------------------------------------------------------------
// İzler (breadcrumbs) — bellekte halka tampon
// -----------------------------------------------------------------------------
// c: nav | app | net | op | log   m: kısa açıklama   d: küçük veri
function push(c, m, d) {
  const item = { t: Date.now(), c, m: scrub(clip(m, 140)) };
  if (d) item.d = d;
  crumbs.push(item);
  if (crumbs.length > MAX_CRUMBS) crumbs = crumbs.slice(-MAX_CRUMBS);
}

/** Teknik iz (ağ, işlem, uygulama durumu). */
export function breadcrumb(category, message, data) {
  if (!HEALTH_ENABLED) return;
  try {
    push(category, message, flat(data, 120));
    saveMarkerSoon();
  } catch {
    // yut
  }
}

// Oturumda anasayfa dışında bir ekran açıldı mı (onboarding, giriş, profil
// kurulumu…). Açılış süresi ölçümü buna bakar (telemetry perfMark).
let leftHome = false;
export function hasLeftHome() {
  return leftHome;
}

/** Ekran değişimi (useScreenTracking). */
export function setScreen(next, from) {
  if ((next || null) !== screen) screenSince = Date.now();
  screen = next || null;
  // Kök "/" açılış yönlendiricisidir (lib/entry) — anasayfadan ayrılma sayılmaz.
  if (next && next !== 'home' && next !== 'index') leftHome = true;
  if (!HEALTH_ENABLED) return;
  push('nav', next, from ? { from } : undefined);
  saveMarker();
}

// -----------------------------------------------------------------------------
// Oturum işareti (native çökme tespiti)
// -----------------------------------------------------------------------------
// "inactive" ön plan SAYILMAZ: iOS'ta uygulama değiştiricide kaydırarak kapatma
// inactive'ken olur (çökme değil). Soğuk açılışta durum bilinmeyebilir →
// ön plan say: ilk saniyelerdeki çökme kaçmasın.
function isForeground() {
  const s = AppState.currentState;
  return s === 'active' || s == null || s === 'unknown';
}

function markerPayload(extra) {
  const d = deviceInfo();
  return JSON.stringify({
    sid: SESSION_ID,
    fg: isForeground(),
    screen,
    crumbs: crumbs.slice(-25),
    at: Date.now(),
    ver: d.app_version,
    build: d.build_number,
    fatal: fatalLogged,
    // Sürecin kendi bağlamı: unclean_exit sonraki açılışta yazılır; yeni
    // sürecin bağlamı (up_s 0) teşhisi yanıltmasın.
    ctx: eventContext(),
    ...extra,
  });
}

function saveMarker(extra) {
  if (!HEALTH_ENABLED) return Promise.resolve();
  lastMarkerAt = Date.now();
  if (markerTimer) {
    clearTimeout(markerTimer);
    markerTimer = null;
  }
  try {
    return AsyncStorage.setItem(SESSION_KEY, markerPayload(extra)).catch(() => {});
  } catch {
    return Promise.resolve();
  }
}

// Sık olaylarda diske en fazla 3 sn'de bir.
function saveMarkerSoon() {
  if (!HEALTH_ENABLED || markerTimer) return;
  const wait = Math.max(0, MARKER_THROTTLE_MS - (Date.now() - lastMarkerAt));
  markerTimer = setTimeout(() => {
    markerTimer = null;
    saveMarker();
  }, wait);
}

/** Bilinçli yeniden başlatma öncesi — çökme sayılmasın. */
export function markCleanExit() {
  return saveMarker({ clean: true });
}

function prevContext(prev) {
  const c = prev?.ctx;
  if (!c || typeof c !== 'object') return undefined;
  const at = Number(prev.at) || 0;
  return { ...c, app_state: prev.fg ? 'active' : c.app_state, from_marker: true, marker_age_s: at ? Math.round((Date.now() - at) / 1000) : undefined };
}

function checkPreviousSession(prev) {
  if (!prev || prev.sid === SESSION_ID) return;
  if (prev.fg && !prev.clean && !prev.fatal) {
    const lastAt = Number(prev.at) || null;
    enqueueError({
      event_id: newId(),
      category: 'crash',
      kind: 'unclean_exit',
      fatal: true,
      message: 'Uygulama ön plandayken beklenmedik şekilde kapandı (native çökme / bellek yetersizliği)',
      screen: prev.screen || undefined,
      module: moduleOf(prev.screen),
      breadcrumbs: Array.isArray(prev.crumbs) ? prev.crumbs : [],
      occurred_at: lastAt ? new Date(lastAt).toISOString() : undefined,
      extra: {
        prev_session: prev.sid,
        prev_app_version: prev.ver,
        prev_build: prev.build,
        native_module: false,
        ctx: prevContext(prev),
      },
    });
  }
}

// -----------------------------------------------------------------------------
// Kuyruk + gönderim
// -----------------------------------------------------------------------------
async function loadPending() {
  if (pendingLoaded) return;
  pendingLoaded = true;
  try {
    const raw = await AsyncStorage.getItem(PENDING_KEY);
    const saved = raw ? JSON.parse(raw) : null;
    const cutoff = Date.now() - MAX_AGE_MS;
    const fresh = (x) => !x?.occurred_at || Date.parse(x.occurred_at) > cutoff;
    if (saved?.e?.length) pendingErr = [...saved.e.filter(fresh), ...pendingErr].slice(-MAX_PENDING_ERR);
    if (saved?.m?.length) pendingMet = [...saved.m.filter(fresh), ...pendingMet].slice(-MAX_PENDING_MET);
  } catch {
    // yut
  }
}

function persistPending() {
  try {
    return AsyncStorage.setItem(PENDING_KEY, JSON.stringify({ e: pendingErr, m: pendingMet })).catch(() => {});
  } catch {
    return Promise.resolve();
  }
}

async function ensureInstallId() {
  if (installId) return installId;
  try {
    installId = await AsyncStorage.getItem(INSTALL_KEY);
    if (!installId) {
      installId = newId();
      await AsyncStorage.setItem(INSTALL_KEY, installId);
    }
  } catch {
    installId = installId || newId();
  }
  return installId;
}

// --- Olay anı bağlamı ----------------------------------------------------------
// Her hataya "o an uygulama ne durumdaydı" eklenir: kaç sn'dir açık, ön planda
// mı, ekranda ne kadardır. Teşhis kuralları (_ah_diagnose) bunları okur.
const JS_START = Date.now();
let screenSince = JS_START;
let lastMem = null;
export function setMemorySample(m) {
  if (m && typeof m === 'object') lastMem = { ...m, at: Date.now() };
}
export function getMemorySample() {
  return lastMem;
}
function eventContext() {
  const now = Date.now();
  return {
    up_s: Math.round((now - JS_START) / 1000),
    screen_s: Math.round((now - screenSince) / 1000),
    app_state: AppState.currentState || undefined,
    mem_used_mb: lastMem?.appUsedMb ?? undefined,
    mem_avail_mb: lastMem?.availableMb ?? undefined,
    mem_low: lastMem?.lowMemory || undefined,
    mem_age_s: lastMem ? Math.round((now - lastMem.at) / 1000) : undefined,
  };
}

function enqueueError(partial) {
  const rec = {
    occurred_at: new Date().toISOString(),
    screen: screen || undefined,
    module: moduleOf(screen),
    breadcrumbs: crumbs.slice(),
    ...partial,
  };
  // unclean_exit kendi (önceki sürecin) bağlamını getirir — üzerine yazılmaz.
  if (rec.source !== 'native' && !rec.extra?.ctx) rec.extra = { ...(rec.extra || {}), ctx: eventContext() };
  rec.message = scrub(rec.message);
  rec.stack = scrub(rec.stack);
  pendingErr.push(rec);
  if (pendingErr.length > MAX_PENDING_ERR) pendingErr = pendingErr.slice(-MAX_PENDING_ERR);
  return rec;
}

/**
 * Ölçüm / işlem sonucu (healthApi, healthOps, healthPerf).
 * id: gönderim sunucuda yazılıp yanıtı kaybolursa kuyruk tekrar gönderir —
 * sunucu aynı kimliği ikinci kez yazmaz.
 */
export function enqueueMetric(m) {
  if (!HEALTH_ENABLED) return;
  pendingMet.push({ id: newId(), occurred_at: new Date().toISOString(), ...m });
  if (pendingMet.length > MAX_PENDING_MET) pendingMet = pendingMet.slice(-MAX_PENDING_MET);
  scheduleFlush(15000);
}

function scheduleFlush(ms) {
  if (!HEALTH_ENABLED || flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushCrashLogs();
  }, ms);
}

/** Bekleyen kayıtları gönder. Eşzamanlı çağrılar aynı gönderimi paylaşır. */
export function flushCrashLogs({ force = false } = {}) {
  if (!HEALTH_ENABLED) return Promise.resolve();
  if (sending) return sending;
  if (!force && Date.now() < nextAllowedAt) {
    scheduleFlush(nextAllowedAt - Date.now());
    return Promise.resolve();
  }
  sending = (async () => {
    try {
      await loadPending();
      if (!pendingErr.length && !pendingMet.length && !sessionStartPending) return;
      // Döngüsel içe aktarma olmasın: supabase.js → healthApi → crashLog.
      const { supabase, isSupabaseConfigured } = require('../supabase');
      if (!isSupabaseConfigured) return;
      await ensureInstallId();
      const errs = pendingErr.slice(0, 20);
      const mets = pendingMet.slice(0, 100);
      const { error } = await supabase.rpc('app_health_ingest', {
        p: { ctx: ctx(), errors: errs, metrics: mets, session: { start: sessionStartPending } },
      });
      if (error) throw error;
      sessionStartPending = false;
      failStreak = 0;
      nextAllowedAt = 0;
      // KİMLİKLE çıkar, sırayla değil: gönderim sürerken gelen kayıtlar kaybolmasın.
      const sentE = new Set(errs);
      const sentM = new Set(mets);
      pendingErr = pendingErr.filter((x) => !sentE.has(x));
      pendingMet = pendingMet.filter((x) => !sentM.has(x));
      await persistPending();
      if (pendingErr.length || pendingMet.length) scheduleFlush(2000);
    } catch {
      // Üstel bekleme: 30 sn → 1 → 2 → … en fazla 30 dk. Kuyruk diskte durur.
      failStreak += 1;
      nextAllowedAt = Date.now() + Math.min(30000 * 2 ** (failStreak - 1), 30 * 60 * 1000);
    } finally {
      sending = null;
    }
  })();
  return sending;
}

// Cihazın bağlantısından doğan, uygulama hatası OLMAYAN mesajlar. Ölümcül
// değilse hata kaydı açmaz — API sekmesindeki sayaçlarda zaten görünür.
const CONNECTIVITY_NOISE = /^(TypeError: )?(Network request failed|Network request timed out|Aborted|The operation was aborted|AbortError|Failed to fetch|Load failed|The Internet connection appears to be offline|The network connection was lost|A server with the specified hostname could not be found|timeout|Request timed out|Bağlantı yok\..*|Sunucu yanıt vermedi\..*)\.?$/i;

/**
 * Hata kaydı.
 *   kind: js_error | js_fatal | unhandled_promise | render_error | issue | …
 *   opts: { fatal, category, severity, componentStack, extra, op, endpoint,
 *           http_status, request_id, duration_ms, dedupeKey }
 * Ölümcül hatada dönen promise "diske yazıldı + gönderim denendi" demek.
 */
export function captureCrash(kind, error, opts = {}) {
  if (!HEALTH_ENABLED || inCapture) return Promise.resolve();
  inCapture = true;
  try {
    const { fatal = false, componentStack, extra, dedupeKey } = opts;
    const message = clip(error?.message || (typeof error === 'string' ? error : String(error ?? 'unknown')), 1000);
    if (!fatal && (kind === 'network_error' || kind === 'timeout' || CONNECTIVITY_NOISE.test((message || '').trim()))) {
      return Promise.resolve();
    }
    const key = dedupeKey || `${kind}:${message}`;
    if (!fatal && (seen.has(key) || sentThisSession >= MAX_PER_SESSION)) return Promise.resolve();
    seen.add(key);
    sentThisSession += 1;
    if (fatal) fatalLogged = true;
    const stack = clip(error?.stack, 6000);
    enqueueError({
      event_id: newId(),
      category: opts.category || (fatal ? 'crash' : kind === 'render_error' ? 'render' : 'js'),
      kind,
      severity: opts.severity,
      fatal,
      message,
      stack,
      top_frame: topFrame(stack),
      component_stack: clip(componentStack, 3000),
      op: opts.op,
      endpoint: opts.endpoint,
      http_status: opts.http_status,
      request_id: opts.request_id,
      duration_ms: opts.duration_ms,
      extra: flat(extra, 500),
    });
    const saved = Promise.all([persistPending(), fatal ? saveMarker() : null]);
    if (!fatal) {
      saved.then(() => scheduleFlush(2000));
      return saved;
    }
    // Ölümcül: önce disk, sonra (sınırlı süre) ağ.
    return saved.then(() =>
      Promise.race([flushCrashLogs({ force: true }), new Promise((r) => setTimeout(r, FATAL_SEND_WAIT_MS))]),
    );
  } catch {
    return Promise.resolve();
  } finally {
    inCapture = false;
  }
}

/** Açılışta bir kez (telemetry installCrashReporting). */
export function initCrashLog() {
  if (initDone || !HEALTH_ENABLED) return;
  initDone = true;
  (async () => {
    try {
      await loadPending();
      let prev = null;
      try {
        prev = JSON.parse((await AsyncStorage.getItem(SESSION_KEY)) || 'null');
      } catch {
        prev = null;
      }
      checkPreviousSession(prev);
      push('app', 'launch', { update: deviceInfo().update_id && !deviceInfo().is_embedded_launch ? 'ota' : 'embedded' });
      await saveMarker();
      await persistPending();
      // İlk gönderim açılışı yormasın.
      setTimeout(() => flushCrashLogs({ force: true }), 4000);
    } catch {
      // yut
    }
  })();
  try {
    AppState.addEventListener('change', (state) => {
      push('app', state);
      saveMarker();
      if (state === 'background') {
        backgroundAt = Date.now();
        persistPending();
        flushCrashLogs({ force: true });
      } else if (state === 'active') {
        // 30 dk'dan uzun arka plan = yeni oturum (crash-free paydası).
        if (backgroundAt && Date.now() - backgroundAt > SESSION_GAP_MS) sessionStartPending = true;
        backgroundAt = 0;
        flushCrashLogs();
      }
    });
    // Sistem bellek uyarısı (iOS + Android) — OOM öncesi en iyi sinyal.
    AppState.addEventListener('memoryWarning', () => {
      push('app', 'memory_warning');
      saveMarker();
      enqueueMetric({ kind: 'memory', name: 'memory_warning', data: { screen: screen || undefined } });
    });
  } catch {
    // yut
  }
}
