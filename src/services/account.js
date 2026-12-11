/**
 * Hesap silme: `delete-account` edge function (kullanıcı JWT'siyle). Başarılıysa cihazdaki tüm veri silinir.
 */
import { track } from '../lib/analytics';
import { MESSAGES } from '../lib/api';
import { signOut } from '../lib/session';
import { functionUrl, SUPABASE_ANON_KEY, supabase } from '../lib/supabase';
import { t } from '../i18n';

export class AccountError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export async function deleteAccount() {
  const url = functionUrl('delete-account');
  if (!url) throw new AccountError('not_configured', MESSAGES.not_configured);
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new AccountError('not_authenticated', MESSAGES.not_authenticated);
  track('account_delete_requested');
  let res;
  let json = null;
  try {
    res = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: '{}' });
    json = await res.json().catch(() => null);
  } catch {
    throw new AccountError('network', MESSAGES.network);
  }
  if (json?.code === 'admin_account') throw new AccountError('admin_account', t('Yönetici hesapları uygulamadan silinemez. Lütfen panel yöneticisiyle iletişime geçin.'));
  if (!res.ok || !json?.ok) throw new AccountError(json?.code ?? 'server', t('Hesabın şu an silinemedi. Birazdan tekrar dener misin?'));
  // Sunucuda kullanıcı silindi; yalnızca yerel oturum ve veriler temizlenir.
  await signOut({ remote: false });
  return true;
}
