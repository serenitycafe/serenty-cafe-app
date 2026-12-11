/**
 * Seviye, indirim, müşteri rolü ve öğrenci doğrulama durumu (Koordinat'tan).
 *
 * - Kaynak: RPC my_level() (supabase/migrations/20261212100500_students_roles_discounts.sql).
 *   Efektif seviye sunucuda hesaplanır: kahve seviyesi, rolün seviyesi, kişiye özel seviye ve
 *   (onaylı öğrenciyse) öğrenci seviyesinden sırası en yüksek olanı. İndirim o seviyenin indirimidir;
 *   kasada QR okutulunca da aynı değer kasaya yazılır.
 * - get_my_state senkronundan sonra (profil / hesap değişince) kendiliğinden tazelenir.
 * - Öğrenci belgesi (fotoğraf ya da PDF) edge function `student-verification`'a yüklenir; belge R2'de
 *   özel bir alanda durur ve karar verilince kalıcı olarak silinir.
 */
import { create } from 'zustand';

import { ApiError, rpc } from '../lib/api';
import { functionUrl, SUPABASE_ANON_KEY, supabase } from '../lib/supabase';
import { useAppStore } from './AppState';
import { t } from '../i18n';

const EMPTY = {
  loaded: false,
  tier: null, // efektif seviye id
  coffeeTier: null,
  discount: 0,
  forcedTier: null,
  role: null, // { name, color, tier }
  isStudent: false,
  studentVerifiedAt: null,
  studentUntil: null, // 'YYYY-MM-DD' — öğrenci indiriminin son geçerli günü (null = süresiz)
  studentTier: null,
  verification: null, // { id, status: pending|approved|rejected, reject_reason, file_type, created_at, reviewed_at }
};

export const useLevelStore = create(() => ({ ...EMPTY }));

const fromServer = (r) => ({
  loaded: true,
  tier: r?.tier ?? null,
  coffeeTier: r?.coffee_tier ?? null,
  discount: Number(r?.discount) || 0,
  forcedTier: r?.forced_tier ?? null,
  role: r?.role ?? null,
  isStudent: !!r?.is_student,
  studentVerifiedAt: r?.student_verified_at ?? null,
  studentUntil: r?.student_until ?? null,
  studentTier: r?.student_tier ?? null,
  verification: r?.verification ?? null,
});

let inflight = null;
/** Sunucudan yeniden okur. Hata sessizdir (son bilinen değer kalır). */
export function refreshLevel() {
  if (!useAppStore.getState().userId) {
    useLevelStore.setState({ ...EMPTY });
    return Promise.resolve(null);
  }
  if (!inflight) {
    inflight = rpc('my_level')
      .then((r) => {
        if (r && useAppStore.getState().userId) useLevelStore.setState(fromServer(r));
        return r;
      })
      .catch(() => null)
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

// Oturum / senkron değişince tazele (get_my_state profili ve hesabı yeniler).
let timer = null;
useAppStore.subscribe((s, prev) => {
  if (s.userId !== prev.userId && !s.userId) {
    clearTimeout(timer);
    useLevelStore.setState({ ...EMPTY });
    return;
  }
  if (s.userId !== prev.userId || s.profile !== prev.profile || s.account?.total_coffee !== prev.account?.total_coffee) {
    clearTimeout(timer);
    timer = setTimeout(refreshLevel, 400);
  }
});

/** Ekranlar: const { discount, role, isStudent, verification } = useLevel(); */
export const useLevel = () => useLevelStore();

// ---------------------------------------------------------------------------
// Öğrenci belgesi
// ---------------------------------------------------------------------------
export const MAX_DOC_BYTES = 8 * 1024 * 1024;

const UPLOAD_ERR = {
  too_large: t('Dosya en fazla 8 MB olabilir.'),
  bad_type: t('Yalnızca fotoğraf ya da PDF yüklenebilir.'),
  already_student: t('Hesabın zaten öğrenci olarak doğrulandı.'),
  pending_exists: t('İncelenmeyi bekleyen bir belgen zaten var.'),
  rejected_before: t('Bu belge daha önce incelendi ve onaylanmadı. Lütfen güncel bir belge yükle.'),
  used_elsewhere: t('Bu belge başka bir hesapta kullanılıyor.'),
  rate_limited: t('Çok sık deneme yaptın, biraz sonra tekrar dene.'),
  not_configured: t('Öğrenci doğrulama şu an kullanılamıyor. Daha sonra tekrar dene.'),
};

async function callFunction(body, contentType) {
  const url = functionUrl('student-verification');
  if (!url) throw new ApiError('not_configured');
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new ApiError('not_authenticated');
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY || '', 'Content-Type': contentType },
      body,
    });
  } catch {
    throw new ApiError('network');
  }
  let json = null;
  try {
    json = await res.json();
  } catch {
    // gövde JSON değil
  }
  if (!res.ok || json?.ok === false) {
    const code = json?.code || (res.status === 401 ? 'not_authenticated' : 'server');
    throw new ApiError(code, UPLOAD_ERR[code] || json?.message || undefined);
  }
  return json;
}

/**
 * Seçilen belgeyi yükler. file: { uri, mimeType?, size? } (expo-image-picker / expo-document-picker).
 * Tür sunucuda dosya imzasından doğrulanır; burada yalnız boyut ön kontrolü yapılır.
 */
export async function uploadStudentDocument(file) {
  if (!file?.uri) throw new ApiError('bad_type', UPLOAD_ERR.bad_type);
  if (file.size && file.size > MAX_DOC_BYTES) throw new ApiError('too_large', UPLOAD_ERR.too_large);
  let blob;
  try {
    blob = await (await fetch(file.uri)).blob();
  } catch {
    throw new ApiError('bad_type', t('Dosya okunamadı. Başka bir dosya dene.'));
  }
  if (blob.size > MAX_DOC_BYTES) throw new ApiError('too_large', UPLOAD_ERR.too_large);
  const mime = /pdf/i.test(file.mimeType || '') ? 'application/pdf' : file.mimeType?.startsWith('image/') ? file.mimeType : 'image/jpeg';
  const r = await callFunction(blob, mime);
  await refreshLevel();
  return r;
}

/** Bekleyen başvuruyu geri çeker (belge sunucudan silinir). */
export async function withdrawStudentDocument() {
  const r = await callFunction(JSON.stringify({ action: 'withdraw' }), 'application/json');
  await refreshLevel();
  return r;
}
