/**
 * Giriş / kayıt: e-posta + şifre (ayrıca Apple / Google: services/socialAuth.js).
 * E-posta kodu ya da doğrulama bağlantısı kullanılmaz; kayıt olan hemen oturum açar.
 * Kayıt bilgileri (ad, soyad, doğum tarihi, sözleşme sürümü, pazarlama izni) kullanıcı meta verisiyle gider;
 * sunucu (handle_new_user) profili oluşturur.
 */
import { track } from '../lib/analytics';
import { MESSAGES } from '../lib/api';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { getTermsVersion } from '../state/catalog';
import { t } from '../i18n';

export class AuthError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Sunucudaki kuralla aynı: en az 8 karakter, en az bir harf ve bir rakam. */
export const PASSWORD_MIN = 8;
export function passwordProblems(pw) {
  const p = String(pw ?? '');
  return {
    length: p.length >= PASSWORD_MIN,
    letter: /[A-Za-zÇĞİÖŞÜçğıöşü]/.test(p),
    digit: /\d/.test(p),
  };
}
export const isPasswordValid = (pw) => Object.values(passwordProblems(pw)).every(Boolean) && String(pw).length <= 72;

function mapError(error) {
  const msg = String(error?.message ?? '');
  const status = error?.status;
  const code = error?.code;
  if (/network|fetch|timed out/i.test(msg) && !status) return new AuthError('network', MESSAGES.network);
  if (status === 429 || code === 'over_request_rate_limit' || /rate limit|too many|security purposes/i.test(msg)) {
    return new AuthError('rate_limited', t('Çok fazla deneme yapıldı. Lütfen birkaç dakika sonra tekrar dene.'));
  }
  if (code === 'invalid_credentials' || /invalid login credentials/i.test(msg)) return new AuthError('invalid_credentials', t('E-posta ya da şifre hatalı.'));
  if (code === 'user_already_exists' || code === 'email_exists' || /already registered|already been registered|already exists/i.test(msg)) {
    return new AuthError('email_exists', t('Bu e-postayla zaten bir hesap var. Giriş yapabilirsin.'));
  }
  if (code === 'weak_password' || /password/i.test(msg)) return new AuthError('weak_password', t('Şifren en az {n} karakter olmalı ve harf ile rakam içermeli.', { n: PASSWORD_MIN }));
  if (/banned|disabled/i.test(msg) || code === 'user_banned') return new AuthError('account_disabled', MESSAGES.account_disabled);
  if (/email.*invalid|invalid.*email/i.test(msg) || code === 'email_address_invalid') return new AuthError('invalid_email', t('Geçerli bir e-posta adresi gir.'));
  if (code === 'signup_disabled' || /signups not allowed/i.test(msg)) return new AuthError('signup_disabled', t('Yeni üyelik şu an kapalı. Daha sonra tekrar dene.'));
  return new AuthError('server', t('Şu an işlem yapılamadı. Birazdan tekrar dener misin?'));
}

const ensure = () => {
  if (!isSupabaseConfigured) throw new AuthError('not_configured', MESSAGES.not_configured);
};

const normEmail = (email) => String(email ?? '').trim().toLowerCase();

export async function signInWithPassword(email, password) {
  ensure();
  const e = normEmail(email);
  if (!EMAIL_RE.test(e) || !password) throw new AuthError('invalid_credentials', t('E-posta ve şifreni gir.'));
  const { data, error } = await supabase.auth.signInWithPassword({ email: e, password });
  if (error) throw mapError(error);
  track('password_login');
  return data?.session ?? null;
}

/**
 * Yeni üyelik. Başarılıysa oturum hemen açılır (lib/session onAuthStateChange devralır).
 * @param {{ email: string, password: string, firstName: string, lastName?: string, birthDate?: string|null, marketingConsent: boolean, inviteCode?: string }} p
 */
export async function signUpWithPassword({ email, password, firstName, lastName, birthDate, marketingConsent, inviteCode }) {
  ensure();
  const e = normEmail(email);
  if (!EMAIL_RE.test(e)) throw new AuthError('invalid_email', t('Geçerli bir e-posta adresi gir.'));
  if (!isPasswordValid(password)) throw new AuthError('weak_password', t('Şifren en az {n} karakter olmalı ve harf ile rakam içermeli.', { n: PASSWORD_MIN }));
  const { data, error } = await supabase.auth.signUp({
    email: e,
    password,
    options: {
      data: {
        first_name: String(firstName ?? '').trim(),
        last_name: lastName?.trim() || null,
        birth_date: birthDate || null,
        terms_version: getTermsVersion(),
        invite_code: inviteCode?.trim() || null,
        marketing_consent: marketingConsent ? 'true' : 'false',
      },
    },
  });
  if (error) throw mapError(error);
  // E-posta zaten kayıtlıysa Supabase hata yerine kimliksiz (identities: []) bir kullanıcı döndürebilir.
  if (!data?.session && Array.isArray(data?.user?.identities) && data.user.identities.length === 0) {
    throw new AuthError('email_exists', t('Bu e-postayla zaten bir hesap var. Giriş yapabilirsin.'));
  }
  if (!data?.session) throw new AuthError('server', t('Hesabın oluşturuldu ama oturum açılamadı. Giriş yapmayı dener misin?'));
  track('signup');
  return data.session;
}

/* ---------------- Şifre sıfırlama ----------------
 * 1) requestPasswordReset: e-postaya 6 haneli kod (kayıtlı olmayan adres için de aynı yanıt: hesap var/yok sızdırılmaz).
 * 2) verifyResetCode: kod doğrulanınca geçici bir oturum açılır. Bu sırada kök layout'un ana sayfaya geçmemesi için
 *    useSession.recovering = true tutulur; yeni şifre kaydedilince (completePasswordReset) bırakılır.
 * 3) completePasswordReset: yeni şifre kaydedilir, kullanıcı uygulamaya girer.
 *    Vazgeçilirse (cancelPasswordReset) geçici oturum kapatılır.
 */
export async function requestPasswordReset(email) {
  ensure();
  const e = normEmail(email);
  if (!EMAIL_RE.test(e)) throw new AuthError('invalid_email', t('Geçerli bir e-posta adresi gir.'));
  const { error } = await supabase.auth.resetPasswordForEmail(e);
  if (error) {
    if (error.code === 'email_address_not_authorized' || /not authorized|error sending/i.test(String(error.message))) {
      throw new AuthError('email_unavailable', t('Şifre sıfırlama e-postası şu an gönderilemiyor. Lütfen daha sonra tekrar dene ya da bize yaz.'));
    }
    throw mapError(error);
  }
  track('password_reset_requested');
  return e;
}

export async function verifyResetCode(email, code) {
  ensure();
  const token = String(code ?? '').replace(/\D/g, '');
  if (token.length < 6 || token.length > 8) throw new AuthError('invalid_code', t('Kod 6 haneli olmalı.'));
  const { useSession } = require('../lib/session');
  useSession.setState({ recovering: true });
  const { error } = await supabase.auth.verifyOtp({ email: normEmail(email), token, type: 'recovery' });
  if (error) {
    useSession.setState({ recovering: false });
    if (error.code === 'otp_expired' || /expired|invalid/i.test(String(error.message))) {
      throw new AuthError('invalid_code', t('Kod hatalı ya da süresi dolmuş. Yeni kod isteyebilirsin.'));
    }
    throw mapError(error);
  }
}

export async function completePasswordReset(password) {
  ensure();
  if (!isPasswordValid(password)) throw new AuthError('weak_password', t('Şifren en az {n} karakter olmalı ve harf ile rakam içermeli.', { n: PASSWORD_MIN }));
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    if (error.code === 'same_password' || /different from the old/i.test(String(error.message))) {
      throw new AuthError('same_password', t('Yeni şifren eskisinden farklı olmalı.'));
    }
    throw mapError(error);
  }
  track('password_reset_completed');
  require('../lib/session').useSession.setState({ recovering: false });
}

export async function cancelPasswordReset() {
  const { signOut, useSession } = require('../lib/session');
  if (useSession.getState().recovering) {
    useSession.setState({ recovering: false });
    await signOut({ remote: false });
  }
}
