// =============================================================================
// push-worker — Expo push kuyruğunu işler (push_batches) + makbuzları okur
// =============================================================================
// Koordinat'taki push-worker ile AYNI. Çağıran: pg_cron `serenity-push-worker` (dakikada bir,
// yalnız iş varken — push_dispatch_tick) ve büyük kampanyada enqueue sonrası kickWorker().
// Yalnız servis çağrısı (x-cron-secret ya da servis anahtarı). Aynı anda TEK worker
// (push_worker_acquire kirası) → Expo hız sınırı küresel olarak korunur; ikinci çağrı "busy".
// Her çalışma ~50 sn gönderir; kalan iş bir sonraki dakikaya kalır. Ayrıntı: _shared/push.ts.
// -----------------------------------------------------------------------------

import { adminClient, isServiceCall, json } from '../_shared/common.ts';
import { withHealth } from '../_shared/health.ts';
import { checkReceipts, processQueue } from '../_shared/push.ts';

const RUN_MS = 50_000;

Deno.serve(withHealth('push-worker', async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });
  if (!isServiceCall(req)) return json(403, { error: 'forbidden' });

  const db = adminClient();
  const holder = crypto.randomUUID();
  const { data: got, error } = await db.rpc('push_worker_acquire', { p_holder: holder, p_seconds: 70 });
  if (error) return json(500, { error: error.message });
  if (got !== true) return json(200, { ok: true, skipped: 'busy' });

  const deadline = Date.now() + RUN_MS;
  try {
    const sent = await processQueue(db, { deadline: deadline - 8_000 });
    const receipts = await checkReceipts(db, deadline);
    const { ok: accepted, ...rest } = sent;
    return json(200, { ok: true, accepted, ...rest, ...receipts });
  } finally {
    await db.rpc('push_worker_release', { p_holder: holder });
  }
}));
