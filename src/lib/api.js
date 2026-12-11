/**
 * Sunucu çağrıları için ortak katman: RPC/sorgu hatalarını Türkçe, tutarlı ApiError'a çevirir.
 * İş sonuçları RPC'lerden { ok:false, code } olarak döner (hata değildir); yalnızca oturum/yetki
 * sorunları (not_authenticated, account_disabled, forbidden) ve ağ hataları ApiError fırlatır.
 */
import { isSupabaseConfigured, supabase } from './supabase';
import { t } from '../i18n';

export const MESSAGES = {
  network: t('Bağlantı yok. İnternetini kontrol edip tekrar dene.'),
  timeout: t('Sunucu yanıt vermedi. Bağlantını kontrol edip tekrar dene.'),
  not_configured: t('Sunucu bağlantısı yapılandırılmamış.'),
  not_authenticated: t('Oturumun sona erdi. Lütfen yeniden giriş yap.'),
  account_disabled: t('Hesabın devre dışı bırakıldı. Destek için bizimle iletişime geçebilirsin.'),
  forbidden: t('Bu işlem için yetkin yok.'),
  server: t('Bir şeyler ters gitti. Birazdan tekrar dener misin?'),
};

export class ApiError extends Error {
  constructor(code, message, details) {
    super(message ?? MESSAGES[code] ?? MESSAGES.server);
    this.code = code;
    this.details = details;
  }
}

let authErrorHandler = null;
/** Oturum katmanı kaydeder: account_disabled / not_authenticated olduğunda çağrılır. */
export const setAuthErrorHandler = (fn) => {
  authErrorHandler = fn;
};

const NETWORK_RE = /network request failed|failed to fetch|network error|load failed|timed? ?out|aborted|abort/i;

export const isNetworkError = (e) => e?.code === 'network' || e?.code === 'timeout' || (!!e?.message && NETWORK_RE.test(e.message) && !e?.code);

/** Supabase hata nesnesini ApiError'a çevirir. */
export function toApiError(error, aborted = false) {
  if (error instanceof ApiError) return error;
  if (aborted) return new ApiError('timeout');
  const msg = String(error?.message ?? '');
  if (/account_disabled/.test(msg)) return new ApiError('account_disabled');
  if (/not_authenticated|JWT expired|invalid JWT/i.test(msg) || error?.code === 'PGRST301' || error?.code === '28000') return new ApiError('not_authenticated');
  if (/forbidden/.test(msg) || error?.code === '42501') return new ApiError('forbidden');
  if (NETWORK_RE.test(msg) || (!error?.code && /fetch|network/i.test(msg))) return new ApiError('network');
  return new ApiError('server', MESSAGES.server, { code: error?.code, message: msg.slice(0, 200) });
}

function report(err) {
  if ((err.code === 'account_disabled' || err.code === 'not_authenticated') && authErrorHandler) {
    try {
      authErrorHandler(err.code);
    } catch {
      // yok say
    }
  }
  return err;
}

/** Bir Supabase sorgu oluşturucusunu (rpc/from) zaman aşımıyla çalıştırır. */
export async function run(builder, { timeout = 20000 } = {}) {
  if (!isSupabaseConfigured) throw new ApiError('not_configured');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const q = typeof builder.abortSignal === 'function' ? builder.abortSignal(controller.signal) : builder;
    const { data, error } = await q;
    if (error) throw report(toApiError(error, controller.signal.aborted));
    return data;
  } catch (e) {
    throw report(toApiError(e, controller.signal.aborted));
  } finally {
    clearTimeout(timer);
  }
}

/** RPC çağrısı. Dönen jsonb aynen döner ({ ok, code, … } iş sonucu dahil). */
export const rpc = (name, args, opts) => run(supabase.rpc(name, args ?? {}), opts);

/** Oturumdaki kullanıcının kimliği (yoksa null). */
export async function currentUserId() {
  const { data } = await supabase.auth.getSession();
  return data?.session?.user?.id ?? null;
}

/** Kullanıcıya gösterilecek hata metni. */
export const errorMessage = (e, fallback = MESSAGES.server) => (e instanceof ApiError ? e.message : isNetworkError(e) ? MESSAGES.network : fallback);
