// =============================================================================
// healthPerf — performans ölçümleri (Uygulama Sağlığı > Performans)
// =============================================================================
// Koordinat config/healthPerf.js'inden uyarlandı.
// MALİYET KONTROLÜ: açılış süresi her soğuk açılışta TEK satır.
// HER OTURUMDA:
//   • JS donması ≥ 2 sn : hata olayı (js_hang) — tam bağlamla, ekran başına 1
// YALNIZ ÖRNEKLENEN oturumlarda (%20, açılışta zarla):
//   • ekran geçişi   : rota değişimi → etkileşimler + ilk kare bitti (≤ 40/oturum)
//   • JS takılması   : 250 ms'lik zamanlayıcının gecikmesi ≥ 700 ms (≤ 20/oturum)
// ÖLÇÜLEMEYEN METRİK GÖNDERİLMEZ: native modül olmadığından bellek ve süreç
// başlangıcı tabanlı açılış süresi gönderilmez (açılış yalnız JS tabanlı: *_js).
// -----------------------------------------------------------------------------

import { AppState, InteractionManager } from 'react-native';
import { HEALTH_ENABLED, breadcrumb, captureCrash, enqueueMetric, getMemorySample, getScreen } from './crashLog';

const SAMPLE_RATE = 0.2;
const SAMPLED = Math.random() < SAMPLE_RATE;
export const isPerfSampled = () => HEALTH_ENABLED && SAMPLED;

// --- Açılış ------------------------------------------------------------------
/**
 * Açılış aşaması (telemetry perfMark çağırır, aşama başına bir kez).
 *   jsMs: JS başlangıcından bu ana kadar
 */
export function recordStartup(stage, jsMs, _jsStartAt, holdMs = 0) {
  if (!HEALTH_ENABLED) return;
  scheduleMonitors();
  if (jsMs == null) {
    if (stage === 'home_data') startSampledMonitors();
    return;
  }
  const name = stage === 'home_data' ? 'interactive' : stage === 'home_first_paint' ? 'first_paint' : stage;
  const data = { js_ms: jsMs, from: 'js' };
  if (holdMs > 0) data.intro_ms = holdMs;
  // Soğuk açılış dışı (çok uzun) değerler ölçüm hatasıdır — gönderilmez.
  if (jsMs < 120000) enqueueMetric({ kind: 'startup', name: `${name}_js`, value_ms: jsMs, data });
  if (stage === 'home_data') startSampledMonitors();
}

// --- Ekran geçişi --------------------------------------------------------------
let screenCount = 0;
export function recordRouteChange(screen) {
  if (!isPerfSampled() || screenCount >= 40 || !screen) return;
  screenCount += 1;
  const t0 = Date.now();
  InteractionManager.runAfterInteractions(() => {
    requestAnimationFrame(() => {
      const ms = Date.now() - t0;
      if (ms < 30000) enqueueMetric({ kind: 'screen', name: screen, value_ms: ms });
    });
  });
}

// --- JS donması ---------------------------------------------------------------
// ≥ HANG_MS donma bir HATA OLAYIDIR (kind js_hang, kategori freeze).
//   • Zamanlayıcı JS thread'inde: donma bitince geciken tikten ölçülür.
//   • Arka plan / askıya alma sayılmaz: AppState aktif değilse, sapma >
//     MAX_HANG_MS ise ya da durum değişiminin 3 sn yakınındaysa yok sayılır.
const TICK = 250;
const STALL_MS = 700;
const HANG_MS = 2000;
const SEVERE_HANG_MS = 5000;
const MAX_HANG_MS = 60000;
const STATE_SETTLE_MS = 3000;
const HANG_CONFIRM_MS = 1500;
let monitorsStarted = false;
function startSampledMonitors() {
  if (!HEALTH_ENABLED || monitorsStarted) return;
  monitorsStarted = true;
  if (isPerfSampled()) enqueueMetric({ kind: 'sampled', name: 'session', data: {} });

  let last = Date.now();
  let stalls = 0;
  let active = AppState.currentState === 'active';
  let prevScr = getScreen();
  let lastStateChangeAt = 0;
  let tickTimer = null;
  const tick = () => {
    const now = Date.now();
    const drift = now - last - TICK;
    last = now;
    const scr = getScreen() || '?';
    const from = prevScr || '?';
    prevScr = scr;
    if (!active || AppState.currentState !== 'active' || drift < STALL_MS || drift > MAX_HANG_MS) return;
    if (now - lastStateChangeAt < STATE_SETTLE_MS) return;
    if (isPerfSampled() && stalls < 20) {
      stalls += 1;
      enqueueMetric({ kind: 'js_stall', name: scr, value_ms: drift, data: from !== scr ? { from } : undefined });
    }
    if (drift < HANG_MS) return;
    const hangStart = now - drift;
    setTimeout(() => {
      if (AppState.currentState !== 'active' || lastStateChangeAt >= hangStart - STATE_SETTLE_MS) return;
      breadcrumb('log', `JS ${drift} ms dondu`);
      const mem = getMemorySample();
      captureCrash('js_hang', `JS thread donması: ${scr}`, {
        category: 'freeze',
        severity: drift >= SEVERE_HANG_MS ? 'critical' : 'error',
        duration_ms: drift,
        extra: {
          hang_ms: drift,
          screen: scr,
          from_screen: from !== scr ? from : undefined,
          game: scr.startsWith('game/') ? scr.slice(5) : undefined,
          mem_used_mb: mem?.appUsedMb,
        },
        dedupeKey: `js_hang:${scr}`,
      });
    }, HANG_CONFIRM_MS);
  };
  const setTicking = (on) => {
    if (on && !tickTimer) {
      last = Date.now();
      tickTimer = setInterval(tick, TICK);
    } else if (!on && tickTimer) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
  };
  setTicking(active);

  AppState.addEventListener('change', (s) => {
    active = s === 'active';
    last = Date.now();
    lastStateChangeAt = last;
    setTicking(active);
  });
}

// Anasayfaya hiç gelinmeyen oturumlarda (tanıtım / giriş) da izleyiciler
// başlasın: ilk açılış aşamasından 8 sn sonra.
let _startTimer = null;
function scheduleMonitors() {
  if (monitorsStarted || _startTimer) return;
  _startTimer = setTimeout(startSampledMonitors, 8000);
}
