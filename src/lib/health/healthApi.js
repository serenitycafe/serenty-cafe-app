// =============================================================================
// healthApi — Supabase istek sağlığı (gecikme, hata oranı, zaman aşımı)
// =============================================================================
// Koordinat config/healthApi.js'inden uyarlandı. lib/supabase.js istemcisinin
// global fetch'i buradan geçer. Davranışı DEĞİŞTİRMEZ; yalnız ölçer.
//
//   • Her isteğe x-request-id (correlation id) eklenir; edge function hataları
//     sunucuda aynı kimlikle kaydedilir.
//   • Uç nokta normalize edilir (sorgu parametresi / kimlik ATILIR):
//       rpc:<ad>  rest:<tablo>  fn:<ad>  auth:<yol>  storage:<kova>
//   • Ölçüm bellekte TOPLANIR (uç nokta başına sayı, hata, zaman aşımı,
//     toplam/maks süre, gecikme histogramı) ve arka plana geçişte ya da
//     15 dk'da bir TEK satır/uç nokta olarak gönderilir.
//   • Hata kaydı YALNIZ KUSURDA: 5xx ve kod/şema kaynaklı 4xx (isDefect).
//     Ağ hatası, zaman aşımı, iş kuralı reddi, oturum / kullanıcı girdisi
//     kayıt açmaz — yalnız sayılır.
//   • Kayıt isteğinin kendisi (app_health_ingest) ölçülmez.
//   • Arka planı kapsayan istek (bg), anında (<150 ms) düşen istek (off) ve
//     kullanıcı girdisi auth yanıtı (user) ayrı sayaçta tutulur.
// Not: Serenity'de bağlantı durumu modülü (expo-network) yok → çevrimiçi kabul.
// -----------------------------------------------------------------------------

import { AppState } from 'react-native';
import { HEALTH_ENABLED, breadcrumb, captureCrash, enqueueMetric, newId } from './crashLog';

// Sunucudaki _ah_hist_pct ile AYNI sınırlar (ms).
const BOUNDS = [100, 250, 500, 1000, 2000, 5000, 10000];
const FLUSH_EVERY_MS = 15 * 60 * 1000;
const MAX_ENDPOINTS = 30;
const SLOW_MS = 3000;
const FROZEN_MS = 90000;
// lib/api.js run() zaman aşımı (varsayılan 20 sn) AbortController ile keser;
// bu süreyi aşan iptal zaman aşımı sayılır, daha kısa iptal çağıranın isteğidir.
const CALLER_TIMEOUT_MIN_MS = 5000;

let agg = new Map();
let lastFlush = Date.now();

export function normalizeEndpoint(url) {
  try {
    const u = typeof url === 'string' ? url : url?.url || '';
    const path = u.replace(/^https?:\/\/[^/]+/, '').split('?')[0];
    let m;
    if ((m = path.match(/^\/rest\/v1\/rpc\/([^/]+)/))) return `rpc:${m[1]}`;
    if ((m = path.match(/^\/rest\/v1\/([^/]+)/))) return `rest:${m[1]}`;
    if ((m = path.match(/^\/functions\/v1\/([^/]+)/))) return `fn:${m[1]}`;
    if ((m = path.match(/^\/auth\/v1\/([^/?]+)/))) return `auth:${m[1]}`;
    if ((m = path.match(/^\/storage\/v1\/object\/(?:public\/|sign\/|authenticated\/)?([^/]+)/))) return `storage:${m[1]}`;
    if ((m = path.match(/^\/realtime\//))) return 'realtime';
    const host = u.match(/^https?:\/\/([^/]+)/)?.[1];
    return host ? `ext:${host}` : 'other';
  } catch {
    return 'other';
  }
}

const CATEGORY_BY_KIND = { rpc: 'db', rest: 'db', fn: 'edge', auth: 'auth', storage: 'api', realtime: 'realtime' };

// Kullanıcının girdisinden doğan auth yanıtları (GoTrue error_code).
const EXPECTED_AUTH_CODES = new Set([
  'invalid_credentials', 'user_already_exists', 'email_exists', 'email_address_invalid',
  'email_not_confirmed', 'weak_password', 'same_password', 'otp_expired',
  'over_email_send_rate_limit', 'over_request_rate_limit', 'validation_failed',
]);

function bucket(endpoint) {
  let a = agg.get(endpoint);
  if (!a) {
    if (agg.size >= MAX_ENDPOINTS) return null;
    a = { n: 0, err: 0, to: 0, sum: 0, max: 0, h: [0, 0, 0, 0, 0, 0, 0, 0] };
    agg.set(endpoint, a);
  }
  return a;
}

function recordAside(endpoint, key) {
  const a = bucket(endpoint);
  if (a) a[key] = (a[key] || 0) + 1;
}

function record(endpoint, ms, { status, error, timeout }) {
  const a = bucket(endpoint);
  if (!a) return;
  a.n += 1;
  if (error || timeout || (status && status >= 400)) {
    a.err += 1;
    const k = status ? String(status) : timeout ? 'to' : 'net';
    (a.s || (a.s = {}))[k] = (a.s[k] || 0) + 1;
  }
  if (timeout) a.to += 1;
  a.sum += ms;
  if (ms > a.max) a.max = ms;
  let i = BOUNDS.findIndex((b) => ms <= b);
  if (i < 0) i = BOUNDS.length;
  a.h[i] += 1;
  if (Date.now() - lastFlush > FLUSH_EVERY_MS) flushApiStats();
}

/** Toplanan istek ölçümlerini kuyruğa yaz (uç nokta başına bir satır). */
export function flushApiStats() {
  if (!agg.size) return;
  lastFlush = Date.now();
  const rows = [...agg.entries()];
  agg = new Map();
  for (const [name, a] of rows) {
    enqueueMetric({ kind: 'api', name, value_ms: Math.round(a.sum / Math.max(a.n, 1)), data: { ...a, sum: Math.round(a.sum), max: Math.round(a.max) } });
  }
}

let bgEpoch = 0;
let _appStateHooked = false;
function hookAppState() {
  if (_appStateHooked) return;
  _appStateHooked = true;
  try {
    AppState.addEventListener('change', (s) => {
      if (s === 'background') {
        bgEpoch += 1;
        flushApiStats();
      }
    });
  } catch {
    // yut
  }
}

async function errorBody(res) {
  try {
    return (await res.clone().text()).slice(0, 300);
  } catch {
    return '';
  }
}

function errCode(body) {
  try {
    const j = JSON.parse(body);
    return j?.code || j?.error_code || null;
  } catch {
    return null;
  }
}

// HTTP hatası UYGULAMA/SUNUCU KUSURU mu? Yalnız kusurlar hata kaydı açar.
//   • 5xx: sunucu arızası.
//   • rest/rpc 4xx: yalnız kod/şema kusuru — PGRST1xx/2xx, 42xxx, 22xxx, 23502.
//     İş kuralı reddi (P0001), 23505, PGRST116 beklenen dallardır.
//   • auth / fn / storage 4xx: kullanıcı girdisi ya da iş kuralı — kusur değil.
function isDefect(kind, status, body) {
  if (status >= 500) return true;
  if (kind !== 'rpc' && kind !== 'rest') return false;
  const code = String(errCode(body) || '');
  if (code === 'PGRST116') return false;
  return /^PGRST[12]\d\d$/.test(code) || /^42/.test(code) || /^22/.test(code) || code === '23502';
}

/** fetch'i ölçerek çalıştırır. Yanıt / hata aynen döner. */
export function instrumentedFetch(input, init = {}, baseFetch = fetch) {
  if (!HEALTH_ENABLED) return baseFetch(input, init);
  const url = typeof input === 'string' ? input : input?.url || '';
  if (url.includes('/rpc/app_health_ingest')) return baseFetch(input, init);
  hookAppState();
  const endpoint = normalizeEndpoint(url);
  const kind = endpoint.split(':')[0];
  const method = init?.method || 'GET';
  const requestId = newId();
  let headers = init?.headers;
  try {
    if (typeof Headers !== 'undefined' && headers instanceof Headers) {
      headers = new Headers(headers);
      headers.set('x-request-id', requestId);
    } else {
      headers = { ...(headers || {}), 'x-request-id': requestId };
    }
  } catch {
    // başlık eklenemezse ölçüm yine çalışır
  }
  const t0 = Date.now();
  const epoch0 = bgEpoch;
  const bgAtStart = AppState.currentState === 'background';
  const spannedBackground = () => bgAtStart || bgEpoch !== epoch0 || Date.now() - t0 > FROZEN_MS;
  return baseFetch(input, { ...init, headers }).then(
    (res) => {
      const ms = Date.now() - t0;
      const bg = spannedBackground();
      const isErr = res.status >= 400 && res.status !== 401;
      const userInputCheck = isErr && kind === 'auth' && res.status < 500;
      if (bg) recordAside(endpoint, 'bg');
      else if (!userInputCheck) record(endpoint, ms, { status: res.status });
      if (kind !== 'rest' || res.status >= 400 || ms > SLOW_MS) {
        breadcrumb('net', `${method} ${endpoint} → ${res.status} (${ms} ms${bg ? ', arka plan' : ''})`);
      }
      if (isErr) {
        errorBody(res).then((body) => {
          if (userInputCheck) {
            const code = errCode(body);
            if (EXPECTED_AUTH_CODES.has(code)) {
              if (!bg) recordAside(endpoint, 'user');
              breadcrumb('net', `${endpoint}: ${code}`);
              return;
            }
            if (!bg) record(endpoint, ms, { status: res.status });
          }
          if (!isDefect(kind, res.status, body)) {
            breadcrumb('net', `${endpoint}: HTTP ${res.status} ${errCode(body) || ''}`.trim());
            return;
          }
          captureCrash('http_error', `${endpoint} HTTP ${res.status}${body ? `: ${body}` : ''}`, {
            category: CATEGORY_BY_KIND[kind] || 'api',
            severity: 'error',
            endpoint, http_status: res.status, request_id: requestId, duration_ms: ms,
            dedupeKey: `http:${endpoint}:${res.status}`,
          });
        });
      }
      return res;
    },
    (err) => {
      const ms = Date.now() - t0;
      const aborted = !!init?.signal?.aborted;
      // Çağıran kısa sürede bilerek iptal ettiyse hata değil; uzun süre sonra
      // iptal (lib/api.js run zaman aşımı) zaman aşımı sayılır.
      if (aborted && ms < CALLER_TIMEOUT_MIN_MS) throw err;
      const timeout = aborted || err?.name === 'AbortError';
      const bg = spannedBackground();
      // ANINDA düşen istek çevrimdışı sayılır: bağlantı cihazdan hiç çıkmadı.
      const off = !bg && !timeout && ms < 150;
      if (bg) recordAside(endpoint, 'bg');
      else if (off) recordAside(endpoint, 'off');
      else record(endpoint, ms, { error: true, timeout });
      // Ağ hatası / zaman aşımı hata kaydı DEĞİL (cihazın bağlantısı) — yalnız
      // sayılır ve iz olarak kalır.
      breadcrumb('net', `${method} ${endpoint} → ${timeout ? 'zaman aşımı' : 'ağ hatası'} (${ms} ms${bg ? ', arka plan' : off ? ', çevrimdışı' : ''})`);
      throw err;
    },
  );
}
