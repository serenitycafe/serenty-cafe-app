// POST /functions/v1/app-health-symbolicate — Hermes yığınını kaynak haritasıyla okunur yap.
//   Panel:  { group_id }  — Authorization: panel kullanıcısının JWT'si ('app_health' görüntüleme yetkisi)
//   Cron:   { group_id }  — x-cron-secret (app_health_evaluate_alerts → _ah_edge_call): yeni JS grupları otomatik çözülür
//
// Harita kaynağı: özel Storage kovası "sourcemaps" (serentycafe-app/scripts/upload-embedded-sourcemap.js yükler):
//   <platform>/<update_id>.map                  — OTA paketleri (expo-updates eklenirse)
//   <platform>/embedded-<sürüm>-<build>.map      — mağaza binary'sine gömülü paket
// Haritalar sourcesContent'siz yüklenir (kaynak kod depolanmaz). Sonuç gruba önbelleklenir
// (app_error_groups.symbolicated).
import { SourceMapConsumer } from 'npm:source-map@0.7.4';
import { adminClient, json, readJson } from '../_shared/common.ts';
import { fail, healthCaller, healthCors, withHealth } from '../_shared/health.ts';

let wasmReady = false;
function ensureWasm() {
  if (wasmReady) return;
  (SourceMapConsumer as any).initialize({
    'lib/mappings.wasm': 'https://unpkg.com/source-map@0.7.4/lib/mappings.wasm',
  });
  wasmReady = true;
}

type Frame = { fn: string | null; file: string | null; line: number | null; column: number | null; raw: string };

// Hermes yığın satırları:
//   at handleScanned (address at index.android.bundle:1:123456)   ← bytecode (sanal ofset)
//   at anonymous (/path/main.jsbundle:1:98765)
//   at foo (native)
const FRAME_RE = /^\s*at\s+(?:(.*?)\s+\()?(address at\s+)?([^()]*?):(\d+):(\d+)\)?\s*$/;

function parseStack(stack: string) {
  return stack.split('\n').map((raw) => {
    const m = raw.match(FRAME_RE);
    if (!m) return { raw, parsed: null };
    return { raw, parsed: { fn: m[1] || null, bytecode: !!m[2], file: m[3], line: Number(m[4]), column: Number(m[5]) } };
  });
}

Deno.serve(withHealth('app-health-symbolicate', async (req) => {
  const cors = healthCors(req);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return fail(405, 'method_not_allowed', 'Yalnız POST', cors);

  const me = await healthCaller(req, false);
  if (!me) return fail(403, 'forbidden', 'Bu işlem için Uygulama Sağlığı yetkisi gerekli', cors);

  const body = await readJson(req);
  const groupId = Number(body?.group_id);
  if (!Number.isSafeInteger(groupId) || groupId <= 0) return fail(400, 'bad_request', 'group_id gerekli', cors);

  const db = adminClient();
  const { data: ev } = await db.from('app_error_events')
    .select('stack, platform, update_id, app_version, build_number, is_embedded_launch')
    .eq('group_id', groupId).not('stack', 'is', null)
    .order('occurred_at', { ascending: false }).limit(1).maybeSingle();
  if (!ev?.stack) return json(200, { available: false, reason: 'Bu sorunda JavaScript yığını yok (native rapor ya da yığınsız hata).' }, cors);
  if (!ev.platform || !['ios', 'android'].includes(ev.platform)) {
    return json(200, { available: false, reason: 'Platform bilinmiyor.' }, cors);
  }

  const candidates = [
    ...(ev.update_id && ev.is_embedded_launch === false ? [`${ev.platform}/${ev.update_id}.map`] : []),
    `${ev.platform}/embedded-${ev.app_version}-${ev.build_number}.map`,
  ];
  let mapText: string | null = null;
  let used: string | null = null;
  for (const path of candidates) {
    const { data } = await db.storage.from('sourcemaps').download(path);
    if (data) {
      mapText = await data.text();
      used = path;
      break;
    }
  }
  if (!mapText) {
    return json(200, {
      available: false,
      reason: `Bu sürüm için kaynak haritası yüklenmemiş (${candidates.join(' / ')}). Mağaza derlemesinden sonra scripts/upload-embedded-sourcemap.js ile yükleyin.`,
    }, cors);
  }

  ensureWasm();
  const frames: Frame[] = [];
  const consumer = await new SourceMapConsumer(JSON.parse(mapText));
  try {
    for (const { raw, parsed } of parseStack(ev.stack).slice(0, 40)) {
      if (!parsed) {
        if (raw.trim()) frames.push({ fn: null, file: null, line: null, column: null, raw: raw.trim() });
        continue;
      }
      // Bytecode satırında sütun = sanal ofset (harita da aynı birimde); JS satırında sütun 1 tabanlı → haritada 0 tabanlı.
      const pos = consumer.originalPositionFor({
        line: parsed.line,
        column: parsed.bytecode ? parsed.column : Math.max(parsed.column - 1, 0),
      });
      frames.push({
        fn: pos.name || parsed.fn,
        file: pos.source ? pos.source.replace(/^.*?\/(src|app|components|lib|state|node_modules)\//, '$1/') : null,
        line: pos.line ?? null,
        column: pos.column ?? null,
        raw: raw.trim(),
      });
    }
  } finally {
    consumer.destroy();
  }

  const result = { frames, map: used, symbolicated_at: new Date().toISOString() };
  await db.from('app_error_groups').update({ symbolicated: result, symbolicated_at: result.symbolicated_at }).eq('id', groupId);
  return json(200, { available: true, ...result }, cors);
}));
