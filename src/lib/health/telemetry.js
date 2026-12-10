// =============================================================================
// telemetry — çökme / hata kayıtları + açılış performansı (Uygulama Sağlığı)
// =============================================================================
// Koordinat config/telemetry.js'inden uyarlandı. Ekranlar yalnız bu modülü
// çağırır: reportIssue / reportError / perfMark. Kayıt hattı:
// lib/health/crashLog.js → app_health_ingest RPC'si.
// -----------------------------------------------------------------------------

import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useCatalogStore } from '../../state/catalog';
import { captureCrash, hasLeftHome, initCrashLog } from './crashLog';
import { recordStartup } from './healthPerf';

// Modül, kök layout'un ilk importları arasında yüklenir: JS açılışına en yakın an.
const JS_START = Date.now();

// Açılış sırasında uygulama arkaya alındı mı (o süre açılışa sayılmaz).
let _wentBackground = AppState.currentState === 'background';
try {
  AppState.addEventListener('change', (s) => {
    if (s === 'background') _wentBackground = true;
  });
} catch {
  // yut
}

// Açılış ekranının bilerek beklediği süre (tanıtım görseli vb.) home_* ölçümlerinden düşülür.
let _introHoldMs = 0;
export function noteIntroHold(ms) {
  _introHoldMs = Math.max(0, Math.round(Number(ms) || 0));
}

function flat(obj) {
  if (!obj) return {};
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v == null) continue;
    if (typeof v === 'object') out[k] = JSON.stringify(v).slice(0, 500);
    else out[k] = typeof v === 'string' ? v.slice(0, 500) : v;
  }
  return out;
}

/**
 * Exception olmayan sorunlar (ör. kamera açılmadı).
 * tags.category / tags.severity verilirse panelde o kategoride görünür
 * (qr, loyalty, gift, game, push, auth, …); yoksa "js" / "warning".
 */
export function reportIssue(message, { tags, extra } = {}) {
  if (__DEV__) console.warn('[issue]', message, tags ?? '', extra ?? '');
  const { category, severity, ...rest } = tags || {};
  captureCrash('issue', String(message || 'unknown'), {
    category: category || 'js',
    severity: severity || 'warning',
    extra: flat({ ...rest, ...extra }),
  });
}

/** Yakalanan hata (ErrorBoundary, kritik try/catch). */
export function reportError(error, context) {
  if (__DEV__) console.warn('[error]', error?.message || error, context ?? '');
  const { componentStack, category, severity, ...rest } = context || {};
  captureCrash(componentStack ? 'render_error' : 'js_error', error, {
    componentStack,
    category: category || (componentStack ? 'render' : 'js'),
    severity: severity || (componentStack ? 'critical' : 'error'),
    extra: flat(rest),
  });
}

let _installed = false;
/**
 * Yakalanmamış hatalar (global handler) + yakalanmamış promise redleri.
 * Önceki handler ZİNCİRLENİR — RN'in kırmızı ekranı / çökme davranışı aynen sürer.
 */
export function installCrashReporting() {
  if (_installed) return;
  _installed = true;
  initCrashLog();
  try {
    const EU = global.ErrorUtils;
    const prev = EU?.getGlobalHandler?.();
    EU?.setGlobalHandler?.((error, isFatal) => {
      if (!isFatal) {
        captureCrash('js_error', error);
        prev?.(error, isFatal);
        return;
      }
      // ÖLÜMCÜL: önce kayıt diske yazılır ve gönderim (en fazla 2,5 sn) denenir; sonra devredilir.
      let handed = false;
      const handOff = () => {
        if (handed) return;
        handed = true;
        prev?.(error, isFatal);
      };
      captureCrash('js_fatal', error, { fatal: true }).then(handOff, handOff);
      setTimeout(handOff, 3000);
    });
  } catch {
    // yut
  }
  try {
    // Hermes: üretimde varsayılan olarak promise redleri izlenmiyor.
    if (!__DEV__) {
      global.HermesInternal?.enablePromiseRejectionTracker?.({
        allRejections: true,
        onUnhandled: (_id, error) => captureCrash('unhandled_promise', error),
        onHandled: () => {},
      });
    }
  } catch {
    // yut
  }
}

const _perfDone = new Set();
/**
 * Açılış performansı — JS başlangıcından bu ana kadar geçen süre, oturumda
 * aşama başına bir kez. perfMark("home_first_paint") / perfMark("home_data").
 * Anasayfadan önce başka ekran açıldıysa (giriş, onboarding) ya da uygulama
 * arkaya alındıysa ölçüm atılır (açılış ≠ kullanıcının harcadığı süre).
 */
export function perfMark(stage) {
  if (_perfDone.has(stage)) return;
  _perfDone.add(stage);
  if (stage.startsWith('home_') && (hasLeftHome() || _wentBackground)) {
    recordStartup(stage, null, JS_START);
    return;
  }
  const hold = stage.startsWith('home_') ? _introHoldMs : 0;
  const ms = Date.now() - JS_START - hold;
  recordStartup(stage, ms, JS_START, hold);
}

/**
 * Anasayfa açılış ölçümü: ilk karede home_first_paint, katalog sunucudan
 * tazelendiğinde (catalog source = "server") home_data. Anasayfa bir kez çağırır.
 */
export function useHomePerf() {
  const fresh = useCatalogStore((s) => s.source === 'server');
  useEffect(() => {
    perfMark('home_first_paint');
  }, []);
  useEffect(() => {
    if (fresh) perfMark('home_data');
  }, [fresh]);
}
