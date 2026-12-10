// Edge function ortak yardımcıları: Supabase istemcileri, JSON yanıtları, CORS (yalnız panel uçları).
import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

/** Çağıranın JWT'siyle çalışan istemci: RLS ve RPC yetki kontrolleri kullanıcı adına uygulanır. */
export function userClient(req: Request): SupabaseClient {
  return createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Servis rolü: RLS'i atlar. Yalnız yetki kontrolünden SONRA ve dar amaçla kullanılır. */
export function adminClient(): SupabaseClient {
  return createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}

function safeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Zamanlayıcı (pg_cron → pg_net) çağrısı mı? Öncelik: x-cron-secret başlığı = CRON_SECRET sırrı.
 * Yedek: Authorization'da servis anahtarı. Karşılaştırmalar sabit zamanlıdır.
 */
export function isServiceCall(req: Request): boolean {
  const cronSecret = Deno.env.get('CRON_SECRET') ?? '';
  if (cronSecret.length >= 32 && safeEqual(req.headers.get('x-cron-secret') ?? '', cronSecret)) return true;
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  return safeEqual(token, SERVICE_KEY);
}

const BASE_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

/**
 * Panel uçları tarayıcıdan çağrılır. İzinli kökenler PANEL_ORIGINS (virgülle ayrılmış) ile sınırlanır;
 * tanımlı değilse yalnız yerel geliştirme kökenleri kabul edilir.
 */
export function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') ?? '';
  const allowed = (Deno.env.get('PANEL_ORIGINS') ?? 'http://localhost:5173,http://localhost:4173')
    .split(',').map((s) => s.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return { Vary: 'Origin' };
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
}

export function json(status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...BASE_HEADERS, ...extra } });
}

/** Kişisel veri içermeyen tek satırlık yapılandırılmış günlük. */
export function log(evt: string, data: Record<string, unknown> = {}) {
  try {
    console.log(JSON.stringify({ evt, ...data }));
  } catch {
    // yok say
  }
}

export async function readJson(req: Request, maxBytes = 64_000): Promise<Record<string, unknown> | null> {
  const len = Number(req.headers.get('content-length') ?? '0');
  if (len > maxBytes) return null;
  try {
    const text = await req.text();
    if (text.length > maxBytes) return null;
    const v = text ? JSON.parse(text) : {};
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}
