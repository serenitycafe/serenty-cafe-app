// =============================================================================
// _shared/push — Expo Push Service gönderim katmanı (kampanya + kuyruk + worker)
// =============================================================================
// Koordinat'taki supabase/functions/_shared/push.ts ile AYNI mimari. Tüm push'lar buradan
// geçer: send-notification (panel), send-user-notification (tekil), app-health-alert.
// Kişisel SQL bildirimleri (push_queue) push_dispatch_tick içinde kampanyaya çevrilir.
//
//   createCampaign()  → push_campaigns satırı (idempotency_key ile tekil)
//   enqueueCampaign() → kitle SQL'de çözülür, ≤100'lük partiler (push_batches) yazılır;
//                       küçük kitle (≤3 parti) HEMEN bu istekte gönderilir, büyükse
//                       push-worker uyandırılır.
//   processQueue()    → push-worker: partileri kiralar, Expo'ya gönderir, sonucu yazar.
//                       Hız ≤ PUSH_RATE_PER_SEC (vars. 500/sn; Expo sınırı 600/sn).
//                       Ağ/429/5xx → üstel geri çekilme.
//   checkReceipts()   → 15 dk sonra makbuzlar; DeviceNotRegistered → token kapanır.
//
// Teslim: Android → Expo → Firebase Cloud Messaging (FCM v1; Firebase hizmet hesabı anahtarı
// EAS'ta), iOS → Expo → APNs (APNs anahtarı EAS'ta). Supabase'te Firebase sırrı yoktur.
//
// Secrets: EXPO_ACCESS_TOKEN (opsiyonel; EAS'ta "Enhanced push security" açılırsa ZORUNLU),
// PUSH_RATE_PER_SEC (opsiyonel).
// -----------------------------------------------------------------------------

import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2';
import { recordPushDelivery } from './health.ts';

type Db = SupabaseClient;

const EXPO_SEND = 'https://exp.host/--/api/v2/push/send';
const EXPO_RECEIPTS = 'https://exp.host/--/api/v2/push/getReceipts';
const BATCH = 100; // Expo: istek başına ≤100 mesaj
const RECEIPT_IDS = 1000; // Expo: makbuz isteği başına ≤1000 id
const INLINE_BATCHES = 3; // bu kadar partiye kadar istek içinde hemen gönder
const MAX_PAYLOAD = 3800; // Expo/APNs/FCM ~4096 bayt; pay bırak

export type PushMessage = {
  title: string;
  body: string;
  subtitle?: string;
  image?: string; // HTTPS (R2: panel medya alanı)
  data?: Record<string, unknown>;
  ttl?: number;
};

export type Audience = {
  userIds?: string[];
  notificationId?: string; // Serenity: notifications.id → o bildirimin kitlesi
  segment?: string;
  segmentParams?: Record<string, unknown>;
  pref?: string | null;
};

// ---------------------------------------------------------------- rota allowlist
// ⚠️ Uygulamadaki safeHref (src/app/_layout.js) ile AYNI kalıp (uygulama ayrıca doğrular).
const ROUTE_RE = /^\/[A-Za-z0-9/_\-[\]]*$/;

export function isAllowedRoute(route: unknown): route is string {
  return typeof route === 'string' && route.length <= 200 && !route.startsWith('//') && ROUTE_RE.test(route);
}

export function isHttpsImage(url: unknown): url is string {
  if (typeof url !== 'string' || url.length > 500) return false;
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- mesaj
// Android kanal kimliği uygulamadaki ile AYNI (src/lib/push.js → ANDROID_CHANNEL).
const ANDROID_CHANNEL = 'default';

function expoMessage(to: string, p: PushMessage) {
  const data: Record<string, unknown> = { ...(p.data || {}) };
  if (p.image) data.image = p.image;
  return {
    to,
    title: p.title,
    body: p.body,
    ...(p.subtitle ? { subtitle: p.subtitle } : {}),
    data,
    sound: 'default',
    channelId: ANDROID_CHANNEL,
    priority: 'high',
    ...(p.ttl ? { ttl: p.ttl } : {}),
    ...(p.image ? { richContent: { image: p.image }, mutableContent: true } : {}),
  };
}

/** Payload sınırı / görsel / rota doğrulaması. Hata metni ya da null. */
export function validateMessage(p: PushMessage): string | null {
  if (!p.title?.trim() || !p.body?.trim()) return 'Başlık ve mesaj zorunludur';
  if (p.image && !isHttpsImage(p.image)) return 'Görsel HTTPS bir adres olmalı';
  const route = p.data?.href;
  if (route != null && !isAllowedRoute(route)) return 'Geçersiz hedef ekran: ' + String(route);
  const size = new TextEncoder().encode(JSON.stringify(expoMessage('ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]', p))).length;
  if (size > MAX_PAYLOAD) return `Bildirim çok uzun (${size} bayt; sınır ~4 KB)`;
  return null;
}

async function gzip(s: string) {
  const stream = new Blob([s]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function postExpo(url: string, payload: unknown) {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Accept-Encoding': 'gzip, deflate',
    'Content-Type': 'application/json',
    'Content-Encoding': 'gzip',
  };
  const token = Deno.env.get('EXPO_ACCESS_TOKEN');
  if (token) headers.Authorization = `Bearer ${token}`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20_000);
  try {
    const res = await fetch(url, { method: 'POST', headers, body: await gzip(JSON.stringify(payload)), signal: ctrl.signal });
    const json = await res.json().catch(() => null);
    const ra = Number(res.headers.get('retry-after'));
    return { status: res.status, json, retryAfter: Number.isFinite(ra) && ra > 0 ? ra : null };
  } catch (e) {
    return { status: 0, json: null, retryAfter: null, error: (e as Error).message };
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------- kampanya
export async function createCampaign(db: Db, o: {
  key?: string | null; source: string; type: string; message: PushMessage; audience: Audience; createdBy?: string | null;
}) {
  const { data, error } = await db.rpc('push_campaign_create', {
    p_key: o.key || null,
    p_source: o.source,
    p_type: o.type,
    p_payload: o.message,
    p_audience: o.audience,
    p_created_by: o.createdBy ?? null,
  });
  if (error) throw new Error(error.message.replace(/^rate_limited:\s*/, ''));
  return data as { id: string; duplicate: boolean; status?: string; targeted?: number; sent?: number; admin_notification_id?: string };
}

/**
 * Kitleyi partilere yaz + küçükse hemen gönder.
 * Dönüş: { users, tokens, batches, sent? }
 */
export async function enqueueCampaign(db: Db, campaignId: string, o: {
  audience: Audience; message: PushMessage; source: string; adminNotificationId?: string | null;
}) {
  const a = o.audience;
  const { data, error } = await db.rpc('push_campaign_enqueue', {
    p_id: campaignId,
    p_user_ids: a.userIds ?? null,
    p_segment: a.userIds || a.notificationId ? null : a.segment || 'all',
    p_params: a.segmentParams || {},
    p_pref: a.pref ?? null,
    p_admin_notification_id: o.adminNotificationId ?? a.notificationId ?? null,
  });
  if (error) {
    await db.rpc('push_campaign_fail', { p_id: campaignId, p_error: error.message });
    throw new Error('Kitle hesaplanamadı: ' + error.message);
  }
  const r = data as { users: number; tokens: number; batches: number };

  let inline: QueueStats | null = null;
  if (r.batches > 0 && r.batches <= INLINE_BATCHES) {
    inline = await processQueue(db, { deadline: Date.now() + 15_000, campaign: campaignId });
  } else if (r.batches > 0) {
    kickWorker();
  }
  return { users: r.users, tokens: r.tokens, batches: r.batches, sent: inline?.ok ?? null };
}

/** push-worker'ı beklemeden uyandır (büyük kampanya). */
export function kickWorker() {
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return;
  const p = fetch(`${url}/functions/v1/push-worker`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: '{}',
  }).then((r) => r.body?.cancel()).catch(() => {});
  // deno-lint-ignore no-explicit-any
  (globalThis as any).EdgeRuntime?.waitUntil?.(p);
}

// ---------------------------------------------------------------- worker
type Claimed = { batch_id: number; campaign_id: string; attempts: number; payload: PushMessage; tokens: [number, string][] };
export type QueueStats = { batches: number; ok: number; failed: number; invalid: number; retried: number };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const backoff = (attempt: number) => Math.min(3600, 15 * 2 ** Math.max(0, attempt - 1)) + Math.floor(Math.random() * 10);

async function sendBatch(db: Db, b: Claimed, stats: QueueStats): Promise<{ throttled: number | null }> {
  const complete = async (args: Record<string, unknown>) => {
    const { data, error } = await db.rpc('push_complete_batch', { p_batch_id: b.batch_id, ...args });
    if (error) console.error('push_complete_batch', b.batch_id, error.message);
    const fin = data as { finished?: boolean; campaign_id?: string; source?: string; status?: string; sent?: number; failed?: number; invalid?: number; targeted?: number } | null;
    if (fin?.finished) {
      recordPushDelivery(fin.source || 'push-worker', {
        provider_id: fin.campaign_id ?? null,
        recipients: fin.sent ?? 0,
        status: (fin.sent ?? 0) > 0 || (fin.failed ?? 0) === 0 ? 'accepted' : 'failed',
        ref: { provider: 'expo', targeted: fin.targeted, failed: fin.failed, invalid: fin.invalid },
      });
    }
  };

  // Tüm token'lar bu arada devre dışı kaldıysa gönderecek bir şey yok.
  if (!b.tokens.length) {
    await complete({ p_outcome: 'sent' });
    stats.batches++;
    return { throttled: null };
  }

  const messages = b.tokens.map(([, t]) => expoMessage(t, b.payload));
  const res = await postExpo(EXPO_SEND, messages);

  // İstek düzeyi: ağ / 429 / 5xx → tekrar; 4xx → kalıcı.
  if (res.status === 0 || res.status === 429 || res.status >= 500) {
    const err = `HTTP ${res.status || 'ağ'}: ${JSON.stringify(res.json?.errors ?? (res as { error?: string }).error ?? '').slice(0, 300)}`;
    await complete({ p_outcome: 'retry', p_error: err, p_retry_in: res.retryAfter ?? backoff(b.attempts) });
    stats.retried++;
    if (res.status !== 429) console.error('expo push', b.batch_id, err);
    return { throttled: res.status === 429 ? (res.retryAfter ?? 5) : null };
  }
  const tickets = Array.isArray(res.json?.data) ? res.json.data : null;
  if (res.status >= 400 || !tickets) {
    const err = `HTTP ${res.status}: ${JSON.stringify(res.json?.errors ?? res.json ?? '').slice(0, 300)}`;
    console.error('expo push kalıcı hata', b.batch_id, err);
    recordPushDelivery('push-worker', { status: 'failed', error: err, ref: { campaign_id: b.campaign_id, batch: b.batch_id } });
    await complete({ p_outcome: 'failed', p_error: err });
    stats.failed += b.tokens.length;
    stats.batches++;
    return { throttled: null };
  }

  const okTokens: number[] = [];
  const ticketIds: string[] = [];
  const invalid: number[] = [];
  const retry: number[] = [];
  const codes: Record<string, number> = {};
  let failed = 0;
  let lastErr: string | null = null;
  tickets.forEach((t: { status: string; id?: string; message?: string; details?: { error?: string } }, i: number) => {
    const tokenId = b.tokens[i]?.[0];
    if (tokenId == null) return;
    if (t?.status === 'ok' && t.id) {
      okTokens.push(tokenId);
      ticketIds.push(t.id);
      return;
    }
    const code = t?.details?.error || 'Unknown';
    codes[code] = (codes[code] || 0) + 1;
    if (code === 'DeviceNotRegistered') invalid.push(tokenId);
    else if (code === 'MessageRateExceeded') retry.push(tokenId);
    else {
      failed++;
      lastErr = `${code}: ${String(t?.message || '').slice(0, 200)}`;
    }
  });
  await complete({
    p_outcome: 'sent',
    p_ticket_token_ids: okTokens,
    p_ticket_ids: ticketIds,
    p_ok: okTokens.length,
    p_failed: failed,
    p_invalid_token_ids: invalid,
    p_retry_token_ids: retry,
    p_error_counts: codes,
    p_error: lastErr,
  });
  if (lastErr) console.error('expo ticket hatası', b.batch_id, lastErr, codes);
  stats.batches++;
  stats.ok += okTokens.length;
  stats.failed += failed;
  stats.invalid += invalid.length;
  return { throttled: retry.length ? 5 : null };
}

/**
 * Kuyruğu işle: saniyede ≤ ceil(rate/100) istek, paralel. campaign verilirse yalnız o
 * kampanyanın partileri (küçük gönderimlerin anında yolu).
 */
export async function processQueue(db: Db, o: { deadline: number; campaign?: string }): Promise<QueueStats> {
  const stats: QueueStats = { batches: 0, ok: 0, failed: 0, invalid: 0, retried: 0 };
  let rate = Math.max(100, Math.min(600, Number(Deno.env.get('PUSH_RATE_PER_SEC')) || 500));
  while (Date.now() < o.deadline - 1500) {
    const started = Date.now();
    const perRound = Math.max(1, Math.floor(rate / BATCH));
    const { data, error } = await db.rpc('push_claim_batches', { p_limit: perRound, p_campaign: o.campaign ?? null });
    if (error) {
      console.error('push_claim_batches', error.message);
      break;
    }
    const claimed = (data || []) as Claimed[];
    if (!claimed.length) break;
    const results = await Promise.all(claimed.map((b) => sendBatch(db, b, stats)));
    const throttled = Math.max(0, ...results.map((r) => r.throttled ?? 0));
    if (throttled) {
      // Expo hız sınırı: bu çalışmanın kalanında hızı yarıya indir + bekle.
      rate = Math.max(100, Math.floor(rate / 2));
      await sleep(Math.min(throttled * 1000, Math.max(0, o.deadline - Date.now() - 1500)));
      continue;
    }
    const wait = 1000 - (Date.now() - started);
    if (wait > 0) await sleep(wait);
  }
  return stats;
}

/** Makbuz kontrolü (≤1000 id/istek). */
export async function checkReceipts(db: Db, deadline: number) {
  let checked = 0;
  let errors = 0;
  while (Date.now() < deadline - 1500) {
    const { data, error } = await db.rpc('push_receipts_due', { p_limit: Math.floor(RECEIPT_IDS / BATCH) });
    if (error || !data?.length) break;
    const rows = data as { batch_id: number; ticket_ids: string[] | null; ticket_token_ids: number[] | null }[];
    const ids = rows.flatMap((r) => r.ticket_ids || []);
    let receipts: Record<string, { status: string; message?: string; details?: { error?: string } }> = {};
    if (ids.length) {
      const res = await postExpo(EXPO_RECEIPTS, { ids });
      if (res.status !== 200 || !res.json?.data) {
        console.error('expo receipts', res.status, JSON.stringify(res.json ?? '').slice(0, 300));
        break; // bir sonraki çalışmada tekrar (makbuzlar 24 saat durur)
      }
      receipts = res.json.data;
    }
    const items = rows.map((r) => {
      const codes: Record<string, number> = {};
      const invalid: number[] = [];
      let ok = 0;
      let err = 0;
      (r.ticket_ids || []).forEach((id, i) => {
        const rc = receipts[id];
        if (!rc) return; // henüz yok / silinmiş
        if (rc.status === 'ok') return void ok++;
        err++;
        const code = rc.details?.error || 'Unknown';
        codes[code] = (codes[code] || 0) + 1;
        if (code === 'DeviceNotRegistered' && r.ticket_token_ids?.[i] != null) invalid.push(r.ticket_token_ids[i]);
      });
      errors += err;
      return { batch_id: r.batch_id, ok, errors: err, invalid, codes };
    });
    const { error: applyErr } = await db.rpc('push_apply_receipts', { p_items: items });
    if (applyErr) {
      console.error('push_apply_receipts', applyErr.message);
      break;
    }
    checked += ids.length;
  }
  return { receipts_checked: checked, receipt_errors: errors };
}
