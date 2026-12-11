// Uygulama Sağlığı — edge function ortak yardımcıları (Koordinat _shared/health.ts karşılığı).
//
// withHealth("fn-adı", handler): handler'ın fırlattığı hatayı ve 5xx yanıtları
// public.app_health_server_error RPC'siyle kaydeder (kategori "edge"). İstemcinin
// gönderdiği x-request-id başlığı kayda yazılır → panelde aynı isteğin istemci
// tarafı hatasıyla ilişkilendirilir (correlation id).
// ⚠️ Kayıt yanıtı BEKLETMEZ ve asla fırlatmaz. İstek gövdesi KAYDEDİLMEZ.
import { adminClient, corsHeaders, isServiceCall, json, userClient } from './common.ts';

type Handler = (req: Request) => Response | Promise<Response>;

/** Panel CORS'u + x-request-id başlığı (panel supabase-js ile çağırır). */
export function healthCors(req: Request): Record<string, string> {
  const c = corsHeaders(req);
  if (c['Access-Control-Allow-Headers']) c['Access-Control-Allow-Headers'] += ', x-request-id';
  return c;
}

/** Hata yanıtı: panel (callHealthFn) `error` alanını gösterir. */
export function fail(status: number, code: string, error: string, cors: Record<string, string>): Response {
  return json(status, { ok: false, code, error }, cors);
}

/**
 * Çağıran: zamanlayıcı (pg_cron → pg_net, x-cron-secret) ya da app_health yetkili panel
 * kullanıcısı. Döner: { service: true } | { userId } | null.
 */
export async function healthCaller(req: Request, edit: boolean): Promise<{ service: boolean; userId: string | null } | null> {
  if (isServiceCall(req)) return { service: true, userId: null };
  if (!(req.headers.get('Authorization') ?? '').trim()) return null;
  const user = userClient(req);
  const [{ data: u }, { data: ok }] = await Promise.all([
    user.auth.getUser(),
    user.rpc('has_panel_perm', { p_module: 'app_health', p_edit: edit }),
  ]);
  if (!u?.user || ok !== true) return null;
  return { service: false, userId: u.user.id };
}

function report(fn: string, message: string, stack: string | undefined, requestId: string | null, status: number | null) {
  try {
    const p = adminClient()
      .rpc('app_health_server_error', {
        p_function: fn,
        p_message: String(message || 'unknown').slice(0, 1000),
        p_stack: stack ? String(stack).slice(0, 4000) : null,
        p_request_id: requestId,
        p_status: status,
      })
      .then(() => {}, () => {});
    // Yanıt döndükten sonra da tamamlansın (Supabase Edge Runtime).
    (globalThis as any).EdgeRuntime?.waitUntil?.(p);
  } catch {
    // yut
  }
}

const reported = new WeakSet<Request>();

/** Fonksiyonun bilerek döndürdüğü 5xx için ASIL sebebi kaydeder (ör. üçüncü parti API yanıtı). */
export function reportServerFailure(fn: string, message: string, req: Request, status = 502) {
  reported.add(req);
  report(fn, message, undefined, req.headers.get('x-request-id')?.slice(0, 64) ?? null, status);
}

// Push sağlayıcısının (Expo) yanıtı → public.push_deliveries (Uygulama Sağlığı > Bildirimler).
// "accepted" = Expo kabul etti; cihaza teslim DEĞİL (makbuzlar push_campaigns'te).
export function recordPushDelivery(source: string, d: {
  provider_id?: string | null; recipients?: number | null; status: 'accepted' | 'failed';
  error?: string | null; ref?: Record<string, unknown>;
}) {
  try {
    const p = adminClient()
      .from('push_deliveries')
      .insert({
        source, provider_id: d.provider_id ?? null, recipients: d.recipients ?? null, status: d.status,
        error: d.error ? String(d.error).slice(0, 500) : null, ref: d.ref ?? {},
      })
      .then(() => {}, () => {});
    (globalThis as any).EdgeRuntime?.waitUntil?.(p);
  } catch {
    // yut
  }
}

export function withHealth(fn: string, handler: Handler): Handler {
  return async (req: Request) => {
    const requestId = req.headers.get('x-request-id')?.slice(0, 64) ?? null;
    try {
      const res = await handler(req);
      if (res.status >= 500 && !reported.has(req)) {
        let body = '';
        try {
          body = (await res.clone().text()).slice(0, 500);
        } catch {
          // yut
        }
        report(fn, `HTTP ${res.status}: ${body || res.statusText}`, undefined, requestId, res.status);
      }
      return res;
    } catch (e) {
      const err = e as Error;
      report(fn, err?.message ?? String(e), err?.stack, requestId, 500);
      return json(500, { ok: false, code: 'internal_error', error: 'Beklenmeyen hata', request_id: requestId }, healthCors(req));
    }
  };
}
