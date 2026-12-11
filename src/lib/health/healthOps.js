// =============================================================================
// healthOps — kritik işlemlerin sonucu (QR, ücretsiz ödül ürünü, kupon, hediye, skor, çark)
// =============================================================================
// Koordinat config/healthOps.js'inden uyarlandı.
// Panel: Uygulama Sağlığı > QR ve Sadakat / Oyunlar.
//
//   const r = await withOp("qr_earn", () => rpc("claim_qr_token", …));
//
// SONUÇLAR:
//   success   işlem tamamlandı (RPC { ok: true })
//   rejected  sunucu kesin "hayır" dedi ({ ok:false, code }) — iş kuralı;
//             hata kaydı AÇILMAZ, yalnız sayılır (kod olduğu gibi gönderilir)
//   failure   işlem yapılamadı (sunucu hatası, beklenmedik yanıt)
//   uncertain ağ koptu / zaman aşımı, işlemin uygulanıp uygulanmadığı BİLİNMİYOR
// failure / uncertain ayrıca hata kaydı açar (op adıyla gruplanır).
//
// op_id yalnız iz + ölçüm ilişkilendirmesi içindir; QR içeriği / üye numarası
// ASLA kaydedilmez.
// -----------------------------------------------------------------------------

import { HEALTH_ENABLED, breadcrumb, captureCrash, enqueueMetric, newId } from './crashLog';

const LABEL = {
  qr_earn: 'QR yaprak',
  qr_redeem_free: 'Ücretsiz ödül ürünü kullanımı',
  qr_coupon: 'Çark kuponu kullanımı',
  gift_send: 'Hediye gönderme',
  gift_lookup: 'Hediye alıcı arama',
  score_submit: 'Skor gönderimi',
  wheel_spin: 'Günün Çarkı',
};

const CATEGORY = {
  qr_earn: 'qr', qr_redeem_free: 'loyalty', qr_coupon: 'loyalty',
  gift_send: 'gift', gift_lookup: 'gift', score_submit: 'game', wheel_spin: 'loyalty',
};

// Değer yazmayan (salt okuma) işlemler: ağ kopması "belirsiz" değildir.
const READ_ONLY = new Set(['gift_lookup']);

/** Bir işlemi başlatır; dönen nesnenin end() çağrısı sonucu kaydeder (bir kez). */
export function startOp(name, meta) {
  const id = newId();
  const t0 = Date.now();
  let done = false;
  if (HEALTH_ENABLED) breadcrumb('op', `${LABEL[name] || name} başladı`);
  return {
    id,
    end(outcome, code, extra) {
      if (done || !HEALTH_ENABLED) return;
      done = true;
      const ms = Date.now() - t0;
      const c = code != null ? String(code).slice(0, 80) : undefined;
      breadcrumb('op', `${LABEL[name] || name}: ${outcome}${c ? ` (${c})` : ''} — ${ms} ms`);
      enqueueMetric({ kind: 'op', name, value_ms: ms, outcome, code: c, data: { op_id: id, ...(meta || {}), ...(extra || {}) } });
      if (outcome === 'failure' || outcome === 'uncertain') {
        captureCrash(`op_${outcome}`, `${LABEL[name] || name} ${outcome === 'uncertain' ? 'sonucu belirsiz' : 'başarısız'}${c ? `: ${c}` : ''}`, {
          category: CATEGORY[name] || 'other',
          severity: outcome === 'uncertain' || name.startsWith('qr') || name.startsWith('gift') ? 'critical' : 'error',
          op: name,
          duration_ms: ms,
          extra: { op_id: id, outcome, code: c, ...(meta || {}) },
          dedupeKey: `op:${name}:${outcome}:${c || ''}`,
        });
      }
    },
  };
}

/**
 * RPC çağrısını ölçerek çalıştırır; sonucu / hatayı aynen döndürür.
 * fn: () => Promise<{ ok, code, … }> (lib/api.js rpc). ApiError kodları:
 * network | timeout → uncertain (salt okumada rejected "network"),
 * not_authenticated | account_disabled → rejected (beklenen), diğerleri failure.
 */
export async function withOp(name, fn, meta) {
  const op = startOp(name, meta);
  try {
    const r = await fn();
    if (r?.ok === true) op.end('success');
    else if (r?.ok === false) op.end('rejected', r.code || 'rejected');
    else op.end('failure', 'unexpected_response');
    return r;
  } catch (e) {
    const code = e?.code;
    if (code === 'network' || code === 'timeout') {
      if (READ_ONLY.has(name)) op.end('rejected', 'network');
      else op.end('uncertain', code);
    } else if (code === 'not_authenticated' || code === 'account_disabled' || code === 'not_configured') {
      op.end('rejected', code);
    } else {
      op.end('failure', code === 'server' ? e?.details?.code || 'rpc_error' : code || 'exception');
    }
    throw e;
  }
}

// -----------------------------------------------------------------------------
// Oyun oturumları
// -----------------------------------------------------------------------------
// Skor gönderiminin son sonucu, oyun ekranı kapanırken oturum ölçümüne eklenir.
const lastScore = new Map();
export function noteScoreOutcome(game, outcome) {
  lastScore.set(game, outcome);
}

/**
 * Bir oyun oturumu ölçümü. Oyun ekranı açılınca begin, WebView yüklenince
 * loaded(ok), ekran kapanınca end(). (Serenity oyunları WebView'de HTML;
 * kare istatistiği yok.)
 */
export function beginGameSession(game) {
  const t0 = Date.now();
  let loadMs = null;
  let loadOk = null;
  let ended = false;
  lastScore.delete(game);
  if (HEALTH_ENABLED) breadcrumb('op', `Oyun açıldı: ${game}`);
  return {
    loaded(ok = true, reason) {
      if (loadOk !== null) return;
      loadOk = !!ok;
      loadMs = Date.now() - t0;
      if (!ok) {
        captureCrash('asset_load', `${game}: oyun yüklenemedi${reason ? ` — ${reason}` : ''}`, {
          category: 'game', severity: 'error', extra: { game }, dedupeKey: `asset:${game}:${reason || ''}`,
        });
      }
    },
    end(frames) {
      if (ended || !HEALTH_ENABLED) return;
      ended = true;
      const duration = Math.round((Date.now() - t0) / 1000);
      if (duration < 2 && loadOk === null) return; // açılıp hemen kapatıldı
      enqueueMetric({
        kind: 'game',
        name: game,
        value_ms: loadMs ?? undefined,
        outcome: loadOk === false ? 'load_failed' : 'ok',
        data: {
          load_ok: loadOk ?? undefined,
          load_ms: loadMs ?? undefined,
          duration_s: duration,
          score: lastScore.get(game) || undefined,
          ...(frames || {}),
        },
      });
    },
  };
}

/** Oyunda tek kare ≥ 1,2 sn sürdü (shell 'freeze' mesajı) — Koordinat ui_freeze karşılığı. */
export function reportGameFreeze(game, ms) {
  captureCrash('ui_freeze', `Oyun karesi dondu: ${game}`, {
    category: 'freeze', severity: 'warning', extra: { game, freeze_ms: ms }, dedupeKey: `freeze:${game}`,
  });
}

/** Oyun kodunda yakalanan JS hatası (shell 'error' mesajı; oyun döngüsü sürer). */
export function reportGameError(game, message) {
  captureCrash('js_error', `${game}: ${String(message || 'oyun hatası').slice(0, 300)}`, {
    category: 'game', severity: 'error', extra: { game }, dedupeKey: `gamejs:${game}:${String(message || '').slice(0, 60)}`,
  });
}

/** Oyun içi kaynak (ses / görsel) hatası — oyunu durdurmayan sorunlar. */
export function reportGameAsset(game, kind, err) {
  captureCrash(kind === 'audio' ? 'audio' : 'asset_load', `${game}: ${kind === 'audio' ? 'ses' : 'görsel'} yüklenemedi — ${err?.message || err}`, {
    category: 'game', severity: 'warning', extra: { game, asset: kind }, dedupeKey: `asset:${game}:${kind}`,
  });
}
