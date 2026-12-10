// =============================================================================
// student-verification — öğrenci belgesi yükle / incele / sil (Koordinat'tan uyarlandı)
// =============================================================================
// Belgeler (PDF ya da fotoğraf) Cloudflare R2'de PRIVATE bucket'ta durur; uygulama ve panel R2'ye
// HİÇ dokunmaz, anahtarlar yalnız bu fonksiyonda (Supabase secrets).
//
// İSTEKLER (hepsi POST, Authorization: Bearer <kullanıcı JWT>)
//   Content-Type: application/pdf | image/jpeg | image/png | image/webp | image/heic, gövde = dosya
//       → upload    (müşteri) dosyayı doğrula, R2'ye yaz, 'pending' kayıt aç
//   Content-Type: application/json
//       { action: "withdraw" }                     (müşteri) bekleyen başvurusunu geri çek — dosya silinir
//       { action: "view", id }                     (panel: students görüntüle) 5 dk geçerli imzalı URL
//       { action: "view_many", ids }               (panel: students görüntüle) bekleyenlerin URL'leri
//       { action: "review", id, approve, reason, valid_until }  (panel: students düzenle) ÖNCE R2'den sil,
//                                                    SONRA kaydı kapat. Onayda valid_until (YYYY-MM-DD) zorunlu.
//       { action: "audit" }                        (panel: students düzenle) bucket'ta bekleyen başvuruya
//                                                    ait olmayan (yetim) belgeleri sil
//
// Neden sil → sonra DB: silme başarısızsa kayıt 'pending' kalır ve tekrar denenebilir (R2 DELETE
// idempotent). Ters sıra "karar verildi ama belge hâlâ sunucuda" durumunu mümkün kılardı.
//
// TEKRAR ÖNLEME
//   • Kullanıcı başına tek bekleyen başvuru (DB unique index + erken kontrol).
//   • Aynı dosya (SHA-256) bu hesapta daha önce REDDEDİLDİYSE kabul edilmez.
//   • Aynı dosya BAŞKA bir hesapta bekliyor/onaylıysa kabul edilmez.
//   • Zaten öğrenci olan hesap yükleyemez. Saatte en fazla 5 yükleme.
//
// SECRETS (supabase secrets set):
//   STUDENT_R2_ACCOUNT_ID, STUDENT_R2_ACCESS_KEY_ID, STUDENT_R2_SECRET_ACCESS_KEY, STUDENT_R2_BUCKET
//   STUDENT_R2_ENDPOINT (ops.) — varsayılan https://<account>.r2.cloudflarestorage.com
//   (STUDENT_ öneki olmayan R2_* adları da yedek olarak okunur.)
//   PANEL_ORIGINS — panelin kökeni (CORS; bkz. _shared/common.ts).
//   SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY otomatik gelir.
// =============================================================================

import { AwsClient } from 'npm:aws4fetch@1.0.20';
import { adminClient, corsHeaders, json, log, userClient } from '../_shared/common.ts';

const MAX_BYTES = 8 * 1024 * 1024;

// Öğrenci indiriminin bitmesine bu kadar gün (ya da daha az) kaldıysa yeni belge yüklenebilir.
const RENEW_DAYS = 30;
function renewable(until: string | null | undefined): boolean {
  if (!until) return false;
  const end = Date.parse(until + 'T23:59:59+03:00');
  return Number.isFinite(end) && end - Date.now() <= RENEW_DAYS * 86400_000;
}
const VIEW_TTL_SEC = 300;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Dosya türü İÇERİKTEN (imza baytları) belirlenir; uzantıya / beyan edilen MIME'a güvenilmez.
type Kind = { mime: string; ext: string };
function sniff(b: Uint8Array): Kind | null {
  const at = (i: number, ...v: number[]) => v.every((x, k) => b[i + k] === x);
  if (at(0, 0x25, 0x50, 0x44, 0x46, 0x2d)) return { mime: 'application/pdf', ext: 'pdf' }; // %PDF-
  if (at(0, 0xff, 0xd8, 0xff)) return { mime: 'image/jpeg', ext: 'jpg' };
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { mime: 'image/png', ext: 'png' };
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return { mime: 'image/webp', ext: 'webp' };
  // ISO BMFF: ....ftypheic / heix / mif1 …
  if (at(4, 0x66, 0x74, 0x79, 0x70)) {
    const brand = new TextDecoder().decode(b.subarray(8, 12));
    if (['heic', 'heix', 'hevc', 'heim', 'heis', 'mif1', 'msf1'].includes(brand)) return { mime: 'image/heic', ext: 'heic' };
  }
  return null;
}
const UPLOAD_TYPES = ['application/pdf', 'image/', 'application/octet-stream'];

type Store = { client: AwsClient; url: (key: string) => string; bucketUrl: string };

function env(name: string): string | undefined {
  return Deno.env.get(`STUDENT_${name}`) || Deno.env.get(name) || undefined;
}

function r2(): Store | null {
  const account = env('R2_ACCOUNT_ID');
  const accessKeyId = env('R2_ACCESS_KEY_ID');
  const secretAccessKey = env('R2_SECRET_ACCESS_KEY');
  const bucket = env('R2_BUCKET');
  if (!account || !accessKeyId || !secretAccessKey || !bucket) return null;
  const endpoint = (env('R2_ENDPOINT') || `https://${account}.r2.cloudflarestorage.com`).replace(/\/+$/, '');
  const client = new AwsClient({ accessKeyId, secretAccessKey, service: 's3', region: 'auto' });
  const bucketUrl = `${endpoint}/${bucket}`;
  return { client, bucketUrl, url: (key) => `${bucketUrl}/${key.split('/').map(encodeURIComponent).join('/')}` };
}

/** Nesneyi siler ve GERÇEKTEN gittiğini doğrular (HEAD → 404). 404 = zaten yok. */
async function deleteAndVerify(store: Store, key: string): Promise<boolean> {
  const del = await store.client.fetch(store.url(key), { method: 'DELETE' });
  if (!del.ok && del.status !== 404) {
    log('sv_r2_delete_failed', { status: del.status });
    return false;
  }
  const head = await store.client.fetch(store.url(key), { method: 'HEAD' });
  if (head.status !== 404) {
    log('sv_r2_head_after_delete', { status: head.status });
    return false;
  }
  return true;
}

/** VIEW_TTL_SEC süreli, yalnız GET için imzalı R2 URL'i. */
async function signView(store: Store, key: string): Promise<string> {
  const u = new URL(store.url(key));
  u.searchParams.set('X-Amz-Expires', String(VIEW_TTL_SEC));
  const signed = await store.client.sign(u.toString(), { method: 'GET', aws: { signQuery: true } });
  return signed.url;
}

async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (req) => {
  const cors = corsHeaders(req);
  const fail = (status: number, code: string, message: string) => json(status, { ok: false, code, message }, cors);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return fail(405, 'method_not_allowed', 'Yalnız POST.');

  const caller = userClient(req);
  const contentType = (req.headers.get('Content-Type') || '').toLowerCase();
  const isUpload = UPLOAD_TYPES.some((t) => contentType.startsWith(t));

  // JSON gövdesi oturum kontrolünden ÖNCE okunur: panel işlemlerinde oturum, yetki ve kayıt
  // PARALEL sorgulansın ("Belgeyi Aç" sıralı üç ağ turunu beklemesin).
  let body: { action?: string; id?: string; ids?: unknown; approve?: unknown; reason?: unknown; valid_until?: unknown } = {};
  if (!isUpload) {
    const len = Number(req.headers.get('content-length') ?? '0');
    if (len > 64_000) return fail(413, 'too_large', 'İstek çok büyük.');
    try {
      body = (await req.json()) || {};
    } catch {
      return fail(400, 'bad_request', 'Geçersiz istek.');
    }
  }
  const panelAction = !isUpload && body.action !== 'withdraw';
  const admin = adminClient();
  const id = typeof body.id === 'string' && UUID.test(body.id) ? body.id : null;

  const [userRes, permRes, rowRes] = await Promise.all([
    caller.auth.getUser(),
    // Panel yetkisi: belge görmek "görüntüle", karar ve denetim "düzenle" ister.
    panelAction
      ? caller.rpc('has_panel_perm', { p_module: 'students', p_edit: !['view', 'view_many'].includes(String(body.action)) })
      : Promise.resolve(null),
    panelAction && id
      ? admin.from('student_verifications').select('id, status, object_key').eq('id', id).maybeSingle()
      : Promise.resolve(null),
  ]);
  const user = userRes.data?.user;
  if (userRes.error || !user) return fail(401, 'not_authenticated', 'Oturum geçersiz.');

  const store = r2();
  if (!store) {
    log('sv_not_configured');
    return fail(500, 'not_configured', 'Öğrenci belgesi depolaması yapılandırılmamış (R2 anahtarları eksik).');
  }

  try {
    // ------------------------------------------------------------ UPLOAD
    if (isUpload) {
      const declared = Number(req.headers.get('Content-Length') || 0);
      if (declared > MAX_BYTES) return fail(413, 'too_large', 'Dosya en fazla 8 MB olabilir.');
      const buf = await req.arrayBuffer();
      if (buf.byteLength === 0) return fail(400, 'empty', 'Dosya boş.');
      if (buf.byteLength > MAX_BYTES) return fail(413, 'too_large', 'Dosya en fazla 8 MB olabilir.');
      const kind = sniff(new Uint8Array(buf, 0, Math.min(16, buf.byteLength)));
      if (!kind) return fail(415, 'bad_type', 'Yalnızca PDF ya da fotoğraf (JPEG, PNG, WebP, HEIC) yüklenebilir.');

      const [{ data: profile }, { data: pending }, { count: recent }] = await Promise.all([
        admin.from('profiles').select('is_student, is_active, student_until').eq('id', user.id).maybeSingle(),
        admin.from('student_verifications').select('id').eq('user_id', user.id).eq('status', 'pending').limit(1),
        admin.from('student_verifications').select('id', { count: 'exact', head: true })
          .eq('user_id', user.id).gte('created_at', new Date(Date.now() - 3600_000).toISOString()),
      ]);
      if (!profile?.is_active) return fail(403, 'account_disabled', 'Hesabın pasif durumda.');
      // Öğrencilik süresi bitmek üzereyse (RENEW_DAYS) güncel belgeyle yenileme yapılabilir.
      if (profile.is_student && !renewable(profile.student_until)) {
        return fail(409, 'already_student', 'Hesabın zaten öğrenci olarak doğrulandı.');
      }
      if (pending?.length) return fail(409, 'pending_exists', 'İncelenmeyi bekleyen bir belgen zaten var.');
      if ((recent ?? 0) >= 5) return fail(429, 'rate_limited', 'Çok sık deneme yapıldı, biraz sonra tekrar dene.');

      const hash = await sha256Hex(buf);
      const { data: same } = await admin.from('student_verifications').select('user_id, status').eq('file_sha256', hash);
      if (same?.some((r) => r.user_id === user.id && r.status === 'rejected')) {
        return fail(409, 'rejected_before', 'Bu belge daha önce incelendi ve onaylanmadı. Lütfen güncel bir belge yükle.');
      }
      if (same?.some((r) => r.user_id !== user.id && r.status !== 'rejected')) {
        return fail(409, 'used_elsewhere', 'Bu belge başka bir hesapta kullanılıyor.');
      }

      const key = `pending/${user.id}/${crypto.randomUUID()}.${kind.ext}`;
      const put = await store.client.fetch(store.url(key), { method: 'PUT', body: buf, headers: { 'Content-Type': kind.mime } });
      if (!put.ok) {
        // Depolama ayrıntısı yalnız sunucu günlüğünde; kullanıcıya altyapı bilgisi verilmez.
        log('sv_r2_put_failed', { status: put.status });
        return fail(502, 'storage', 'Belge kaydedilemedi, lütfen tekrar dene.');
      }

      const { data: row, error: insErr } = await admin
        .from('student_verifications')
        .insert({ user_id: user.id, object_key: key, file_sha256: hash, file_size: buf.byteLength, file_type: kind.mime })
        .select('id, status, file_type, created_at')
        .single();
      if (insErr) {
        // Eşzamanlı ikinci yükleme (unique index) vb. → yüklenen nesneyi geri al.
        await store.client.fetch(store.url(key), { method: 'DELETE' }).catch(() => {});
        if (insErr.code === '23505') return fail(409, 'pending_exists', 'İncelenmeyi bekleyen bir belgen zaten var.');
        log('sv_insert_failed', { code: insErr.code });
        return fail(500, 'server', 'Başvuru oluşturulamadı.');
      }
      log('sv_upload', { type: kind.mime, size: buf.byteLength });
      return json(200, { ok: true, verification: row }, cors);
    }

    // ------------------------------------------------------------ WITHDRAW (müşteri)
    if (body.action === 'withdraw') {
      const { data: rows } = await admin
        .from('student_verifications').select('id, object_key').eq('user_id', user.id).eq('status', 'pending');
      for (const r of rows || []) {
        if (r.object_key && !(await deleteAndVerify(store, r.object_key))) {
          return fail(502, 'storage', 'Belge silinemedi, tekrar dene.');
        }
        // Geri çekme = kullanıcının kendi vazgeçmesi; aynı dosyayı tekrar yükleyebilsin diye kayıt silinir.
        await admin.from('student_verifications').delete().eq('id', r.id);
      }
      return json(200, { ok: true }, cors);
    }

    // Buradan sonrası yalnız panel (students).
    if (permRes?.data !== true) return fail(403, 'forbidden', 'Bu işlem için Öğrenci Doğrulama yetkisi gerekir.');

    // ------------------------------------------------------- VIEW_MANY
    // Panel bekleyen listeyi açınca tüm belgelerin imzalı URL'lerini TEK istekte önceden alır.
    // İmzalama yerel kripto işlemidir, R2'ye istek atmaz.
    if (body.action === 'view_many') {
      const ids = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === 'string' && UUID.test(x)).slice(0, 200) : [];
      if (!ids.length) return json(200, { ok: true, urls: {}, expires_in: VIEW_TTL_SEC }, cors);
      const { data: rows } = await admin
        .from('student_verifications').select('id, object_key')
        .in('id', ids).eq('status', 'pending').not('object_key', 'is', null);
      const urls: Record<string, string> = {};
      await Promise.all((rows || []).map(async (r) => {
        urls[r.id] = await signView(store, r.object_key);
      }));
      return json(200, { ok: true, urls, expires_in: VIEW_TTL_SEC }, cors);
    }

    // ---------------------------------------------------------- AUDIT
    // Güvenlik ağı: bucket'taki HER nesne bekleyen bir başvuruya ait olmalı; ait olmayan silinir.
    if (body.action === 'audit') {
      const { data: pendingRows } = await admin.from('student_verifications').select('object_key').eq('status', 'pending');
      const expected = new Set((pendingRows || []).map((r) => r.object_key));
      const keys: string[] = [];
      let token = '';
      for (let page = 0; page < 20; page++) {
        const u = new URL(store.bucketUrl);
        u.searchParams.set('list-type', '2');
        if (token) u.searchParams.set('continuation-token', token);
        const res = await store.client.fetch(u.toString());
        if (!res.ok) return fail(502, 'storage', 'R2 listelenemedi.');
        const xml = await res.text();
        for (const m of xml.matchAll(/<Key>([^<]+)<\/Key>/g)) keys.push(m[1]);
        const next = xml.match(/<NextContinuationToken>([^<]+)<\/NextContinuationToken>/);
        if (!next) break;
        token = next[1];
      }
      const orphans = keys.filter((k) => !expected.has(k));
      let removed = 0;
      for (const k of orphans) if (await deleteAndVerify(store, k)) removed++;
      log('sv_audit', { objects: keys.length, orphans: orphans.length, removed });
      return json(200, { ok: true, objects: keys.length, pending: expected.size, orphans: orphans.length, removed }, cors);
    }

    if (!id) return fail(400, 'invalid', 'Başvuru belirtilmedi.');
    const v = rowRes?.data;
    if (!v) return fail(404, 'not_found', 'Başvuru bulunamadı.');
    if (v.status !== 'pending' || !v.object_key) {
      return fail(409, 'already_reviewed', 'Başvuru zaten sonuçlandırılmış; belge silinmiş durumda.');
    }

    if (body.action === 'view') {
      const url = await signView(store, v.object_key);
      return json(200, { ok: true, url, expires_in: VIEW_TTL_SEC }, cors);
    }

    if (body.action === 'review') {
      if (typeof body.approve !== 'boolean') return fail(400, 'invalid', 'Karar belirtilmedi.');
      const reason = body.approve ? null : String(body.reason ?? '').trim().slice(0, 300);
      if (!body.approve && !reason) return fail(400, 'reason_required', 'Red sebebi yaz.');
      const validUntil = body.approve ? String(body.valid_until ?? '') : '';
      if (body.approve && !/^\d{4}-\d{2}-\d{2}$/.test(validUntil)) {
        return fail(400, 'valid_until_required', 'İndirimin bitiş tarihini gir.');
      }
      if (!(await deleteAndVerify(store, v.object_key))) {
        return fail(502, 'storage', "Belge R2'den silinemedi; karar kaydedilmedi. Tekrar dene.");
      }
      const { data: res, error } = await admin.rpc('finalize_student_verification', {
        p_id: v.id,
        p_approve: body.approve,
        p_reviewer: user.id,
        p_reason: reason,
        p_valid_until: validUntil || null,
      });
      if (error || res?.ok === false) {
        log('sv_finalize_failed', { code: error?.code ?? res?.code });
        return fail(500, res?.code || 'server', res?.message || 'Karar kaydedilemedi.');
      }
      log('sv_review', { approve: body.approve });
      // file_deleted: panel "belge silindi" derken bu doğrulamaya dayanır (HEAD 404 görüldü).
      return json(200, { ok: true, file_deleted: true, tier: res?.tier ?? null, valid_until: res?.valid_until ?? null }, cors);
    }

    return fail(400, 'unknown_action', 'Bilinmeyen işlem.');
  } catch (e) {
    log('sv_error', { message: e instanceof Error ? e.message.slice(0, 200) : 'unknown' });
    return fail(500, 'server', 'Beklenmeyen bir hata oluştu.');
  }
});
