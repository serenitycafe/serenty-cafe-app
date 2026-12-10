// POST /functions/v1/app-health-ai — bir hata grubunun AI destekli ön analizi (İSTEK ÜZERİNE).
//   { group_id, force? } — Authorization: panel kullanıcısının JWT'si ('app_health' DÜZENLEME yetkisi)
// Çağıran: Panel > Uygulama Sağlığı > sorun detayı > "AI ile Analiz Et". Otomatik ÇALIŞMAZ.
// Sırlar: OPENAI_API_KEY (zorunlu), APP_HEALTH_AI_MODEL (isteğe bağlı, vars. gpt-4o-mini).
// Sonuç gruba önbelleklenir (app_error_groups.ai_analysis); force olmadan önbellek döner,
// force ile de 2 dk içinde ikinci istek önbellekten döner.
//
// ⚠️ Gönderilen veri TEMİZLENİR: kullanıcı/kurulum kimliği, istek kimliği, dokunuş etiketleri
// ve iz verileri GÖNDERİLMEZ; yalnız hata metni (sunucuda zaten maskeli), yığının ilk satırları,
// iz kategorileri + kısa açıklama, cihaz/sürüm dağılımı ve sayılar. Çıktı kesin teşhis değildir.
import { adminClient, json, readJson } from '../_shared/common.ts';
import { fail, healthCaller, healthCors, reportServerFailure, withHealth } from '../_shared/health.ts';

const MODEL = Deno.env.get('APP_HEALTH_AI_MODEL') || 'gpt-4o-mini';
const COOLDOWN_MS = 2 * 60 * 1000;

// İzlerden yalnız güvenli parçalar: kategori + kısa metin ("tap" izleri yalnız "dokunuş").
function safeCrumbs(crumbs: any[]): string[] {
  if (!Array.isArray(crumbs)) return [];
  return crumbs.slice(-20).map((c) => {
    const cat = String(c?.c ?? '?');
    if (cat === 'tap') return 'tap: (dokunuş)';
    return `${cat}: ${String(c?.m ?? '').slice(0, 100)}`;
  });
}

Deno.serve(withHealth('app-health-ai', async (req) => {
  const cors = healthCors(req);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return fail(405, 'method_not_allowed', 'Yalnız POST', cors);

  const me = await healthCaller(req, true);
  if (!me || me.service) return fail(403, 'forbidden', 'Bu işlem için Uygulama Sağlığı düzenleme yetkisi gerekli', cors);

  const body = await readJson(req);
  const groupId = Number(body?.group_id);
  const force = body?.force === true;
  if (!Number.isSafeInteger(groupId) || groupId <= 0) return fail(400, 'bad_request', 'group_id gerekli', cors);

  const db = adminClient();
  const { data: g, error: gErr } = await db.from('app_error_groups')
    .select('id, title, category, kind, severity, module, top_frame, first_seen, last_seen, events_total, installs_total, platforms, status, ai_analysis, ai_analyzed_at, symbolicated')
    .eq('id', groupId).maybeSingle();
  if (gErr || !g) return fail(404, 'not_found', 'Sorun bulunamadı', cors);

  const age = g.ai_analyzed_at ? Date.now() - Date.parse(g.ai_analyzed_at) : Infinity;
  if (g.ai_analysis && (!force || age < COOLDOWN_MS)) {
    return json(200, { analysis: g.ai_analysis, cached: true, analyzed_at: g.ai_analyzed_at }, cors);
  }

  const key = Deno.env.get('OPENAI_API_KEY');
  if (!key) return fail(400, 'not_configured', 'AI analizi yapılandırılmamış: OPENAI_API_KEY sırrı tanımlı değil (supabase secrets set OPENAI_API_KEY=…)', cors);

  const { data: events } = await db.from('app_error_events')
    .select('message, stack, component_stack, screen, module, op, endpoint, http_status, duration_ms, breadcrumbs, native, platform, os_version, device_model, device_memory_mb, app_version, build_number, update_id, network_type, fatal, kind')
    .eq('group_id', groupId).order('occurred_at', { ascending: false }).limit(5);
  const ev: any[] = events ?? [];
  const latest = ev[0] ?? {};

  // Dağılımlar (sayılar; kimlik yok)
  const count = (k: string) => {
    const m = new Map<string, number>();
    for (const e of ev) {
      const v = String(e[k] ?? '?');
      m.set(v, (m.get(v) ?? 0) + 1);
    }
    return Object.fromEntries(m);
  };

  const context = {
    title: g.title, category: g.category, kind: g.kind, severity: g.severity, module: g.module,
    top_frame: g.top_frame, status: g.status,
    counts: { events_total: g.events_total, affected_devices: g.installs_total },
    first_seen: g.first_seen, last_seen: g.last_seen, platforms: g.platforms,
    message: String(latest.message ?? '').slice(0, 800),
    stack_head: String(latest.stack ?? '').split('\n').slice(0, 25).join('\n').slice(0, 3000),
    component_stack_head: String(latest.component_stack ?? '').split('\n').slice(0, 12).join('\n'),
    symbolicated_frames: (g.symbolicated as any)?.frames?.slice(0, 15) ?? null,
    screen: latest.screen, op: latest.op, endpoint: latest.endpoint, http_status: latest.http_status,
    duration_ms: latest.duration_ms, network_type: latest.network_type,
    native: latest.native ? {
      type: latest.native.type, reason: latest.native.reason, signal: latest.native.signal,
      exceptionType: latest.native.exceptionType, terminationReason: latest.native.terminationReason,
      stack_head: String(latest.native.stack ?? '').split('\n').slice(0, 20).join('\n'),
    } : null,
    breadcrumbs_before_error: safeCrumbs(latest.breadcrumbs),
    sample_distribution: {
      device_model: count('device_model'), os_version: count('os_version'),
      app_version: count('app_version'), platform: count('platform'),
    },
    app: 'Serenity Cafe — Expo SDK 58 / React Native (Hermes), JavaScript, expo-router (src/app), Zustand durum (src/state), Supabase (RPC + Edge Functions, src/lib/api.js), HTML oyunlar react-native-webview içinde (src/components/GameView.js), Expo Push.',
  };

  const system = `Sen deneyimli bir React Native / Expo ve Supabase mühendisisin. Sana bir mobil uygulama hata grubunun TEMİZLENMİŞ teknik özeti verilecek. Türkçe, sade ve somut yanıt ver. Kesin teşhis koyma; olasılık dili kullan. Yalnız verilen bilgilere dayan, uydurma dosya yolu verme — dosya/modül önerirken "olası" de ve verilen ekran/modül/fonksiyon adlarından türet. Yanıt YALNIZ şu JSON: {"summary": string (2-3 cümle sade açıklama), "root_causes": string[] (en olasıdan başlayarak 2-4), "files": string[] (kontrol edilecek dosya/modül/fonksiyon, 2-6), "fixes": string[] (uygulanabilir çözüm adımları, 2-5), "severity": {"level": "kritik"|"yüksek"|"orta"|"düşük", "reason": string}}`;

  let resp: Response;
  try {
    resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      signal: AbortSignal.timeout(60_000),
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        temperature: 0.2,
        max_tokens: 900,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: JSON.stringify(context) },
        ],
      }),
    });
  } catch (e) {
    reportServerFailure('app-health-ai', `OpenAI isteği başarısız: ${(e as Error)?.message ?? e}`, req);
    return fail(502, 'ai_unreachable', 'AI servisine ulaşılamadı', cors);
  }
  if (!resp.ok) {
    const t = (await resp.text().catch(() => '')).slice(0, 300);
    reportServerFailure('app-health-ai', `OpenAI HTTP ${resp.status}: ${t}`, req);
    return fail(502, 'ai_failed', `AI servisi yanıt vermedi (${resp.status})`, cors);
  }
  const out = await resp.json().catch(() => null);
  let analysis: Record<string, any> | null = null;
  try {
    analysis = JSON.parse(out?.choices?.[0]?.message?.content ?? 'null');
  } catch {
    analysis = null;
  }
  if (!analysis || typeof analysis !== 'object') return fail(502, 'ai_bad_response', 'AI yanıtı çözümlenemedi', cors);

  const list = (v: unknown, n: number, len: number) => (Array.isArray(v) ? v : []).slice(0, n).map((x) => String(x).slice(0, len));
  const clean = {
    summary: String(analysis.summary ?? '').slice(0, 1200),
    root_causes: list(analysis.root_causes, 5, 400),
    files: list(analysis.files, 8, 200),
    fixes: list(analysis.fixes, 6, 400),
    severity: { level: String(analysis.severity?.level ?? 'orta'), reason: String(analysis.severity?.reason ?? '').slice(0, 400) },
    disclaimer: 'AI ön değerlendirmesidir; kesin teşhis değildir. Kodu ve kayıtları doğrulayarak karar verin.',
    model: MODEL,
    requested_by: me.userId,
  };
  const analyzedAt = new Date().toISOString();
  await db.from('app_error_groups').update({ ai_analysis: clean, ai_analyzed_at: analyzedAt }).eq('id', groupId);
  return json(200, { analysis: clean, cached: false, analyzed_at: analyzedAt }, cors);
}));
