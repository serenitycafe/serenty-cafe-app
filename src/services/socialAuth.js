/**
 * Apple ve Google ile giriş — yerel (native) kimlik jetonu → supabase.auth.signInWithIdToken.
 *
 * Apple (yalnız iOS): expo-apple-authentication. Nonce: Apple'a SHA-256 özeti, Supabase'e ham değer gider
 * (jetonun yeniden kullanılmasını engeller). Ad bilgisi Apple'dan YALNIZCA ilk girişte gelir; profil
 * tamamlama ekranına önden doldurulmak üzere döndürülür.
 *
 * Google (iOS + Android): @react-native-google-signin/google-signin. Gerekli herkese açık değerler:
 *   EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID  (Supabase Google sağlayıcısındaki web istemci kimliği)
 *   EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID  (iOS) + derleme anında GOOGLE_IOS_URL_SCHEME (app.config.js)
 * Tanımlı değilse Google düğmesi gösterilmez (geliştirmede tasarım için görünür, dokununca açıklama verir).
 *
 * Bu değerlerin hiçbiri gizli değildir; istemci gizli anahtarı (client secret) uygulamaya girmez.
 */
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';

import { track } from '../lib/analytics';
import { MESSAGES } from '../lib/api';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { AuthError } from './auth';
import { t } from '../i18n';

const GOOGLE_WEB_CLIENT_ID = (process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '').trim();
const GOOGLE_IOS_CLIENT_ID = (process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? '').trim();

/** Google girişi bu derlemede yapılandırılmış mı? */
export const isGoogleConfigured = () => Boolean(GOOGLE_WEB_CLIENT_ID) && (Platform.OS !== 'ios' || Boolean(GOOGLE_IOS_CLIENT_ID));

/** Apple ile giriş bu cihazda kullanılabilir mi? (yalnız iOS 13+) */
export async function isAppleAvailable() {
  if (Platform.OS !== 'ios') return false;
  try {
    return await AppleAuthentication.isAvailableAsync();
  } catch {
    return false;
  }
}

function mapSupabaseError(error) {
  const msg = String(error?.message ?? '');
  if (/network|fetch|timed out/i.test(msg) && !error?.status) return new AuthError('network', MESSAGES.network);
  if (/banned|disabled/i.test(msg)) return new AuthError('account_disabled', MESSAGES.account_disabled);
  if (/provider.*(not enabled|disabled)|unsupported provider/i.test(msg)) {
    return new AuthError('provider_disabled', t('Bu giriş yöntemi şu an kullanılamıyor. E-posta ile devam edebilirsin.'));
  }
  return new AuthError('server', t('Giriş tamamlanamadı. Birazdan tekrar dener misin?'));
}

const ensure = () => {
  if (!isSupabaseConfigured) throw new AuthError('not_configured', MESSAGES.not_configured);
};

const cleanName = (v) => (typeof v === 'string' ? v.trim().slice(0, 40) : '');

// Sağlayıcıdan gelen ad (Apple yalnız ilk girişte verir) — profil tamamlama ekranını önden doldurmak için,
// yalnız bellekte tutulur.
let lastProviderName = null;
/** Son sosyal girişte gelen adı bir kez döndürür. */
export function takeProviderName() {
  const v = lastProviderName;
  lastProviderName = null;
  return v;
}

/**
 * @returns {Promise<null | { provider: 'apple', givenName: string, familyName: string }>} iptalde null
 */
export async function signInWithApple() {
  ensure();
  const rawNonce = `${Crypto.randomUUID()}${Crypto.randomUUID()}`.replace(/-/g, '');
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
  let credential;
  try {
    credential = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      nonce: hashedNonce,
    });
  } catch (e) {
    if (e?.code === 'ERR_REQUEST_CANCELED') return null;
    throw new AuthError('apple_failed', t('Apple ile giriş başlatılamadı. Tekrar dener misin?'));
  }
  if (!credential?.identityToken) throw new AuthError('apple_failed', t('Apple ile giriş tamamlanamadı. Tekrar dener misin?'));

  const { error } = await supabase.auth.signInWithIdToken({ provider: 'apple', token: credential.identityToken, nonce: rawNonce });
  if (error) throw mapSupabaseError(error);
  track('social_login', { provider: 'apple' });
  const res = { provider: 'apple', givenName: cleanName(credential.fullName?.givenName), familyName: cleanName(credential.fullName?.familyName) };
  lastProviderName = res;
  return res;
}

let googleConfigured = false;
function googleModule() {
  // Yerel modül yalnızca geliştirme derlemesinde/mağaza derlemesinde vardır (Expo Go'da yok): tembel yükleme.
  const mod = require('@react-native-google-signin/google-signin');
  if (!googleConfigured) {
    mod.GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID, iosClientId: GOOGLE_IOS_CLIENT_ID || undefined, scopes: ['email', 'profile'] });
    googleConfigured = true;
  }
  return mod;
}

/**
 * @returns {Promise<null | { provider: 'google', givenName: string, familyName: string }>} iptalde null
 */
export async function signInWithGoogle() {
  ensure();
  if (!isGoogleConfigured()) {
    throw new AuthError('not_configured', t('Google ile giriş henüz etkinleştirilmedi. Şimdilik e-posta ile devam edebilirsin.'));
  }
  let mod;
  try {
    mod = googleModule();
  } catch {
    throw new AuthError('not_configured', t('Google ile giriş bu sürümde kullanılamıyor.'));
  }
  const { GoogleSignin, isSuccessResponse, isErrorWithCode, statusCodes } = mod;
  let response;
  try {
    if (Platform.OS === 'android') await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    response = await GoogleSignin.signIn();
  } catch (e) {
    if (isErrorWithCode(e)) {
      if (e.code === statusCodes.IN_PROGRESS) return null;
      if (e.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        throw new AuthError('play_services', t('Google Play Hizmetleri bu cihazda kullanılamıyor. E-posta ile devam edebilirsin.'));
      }
    }
    throw new AuthError('google_failed', t('Google ile giriş başlatılamadı. Tekrar dener misin?'));
  }
  if (!isSuccessResponse(response)) return null; // kullanıcı vazgeçti
  const token = response.data?.idToken;
  if (!token) throw new AuthError('google_failed', t('Google ile giriş tamamlanamadı. Tekrar dener misin?'));

  const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token });
  if (error) {
    GoogleSignin.signOut().catch(() => {});
    throw mapSupabaseError(error);
  }
  track('social_login', { provider: 'google' });
  const res = { provider: 'google', givenName: cleanName(response.data.user?.givenName), familyName: cleanName(response.data.user?.familyName) };
  lastProviderName = res;
  return res;
}

/** Çıkışta Google oturumunu da kapat (bir sonraki girişte hesap seçici açılsın). */
export async function signOutGoogle() {
  if (!googleConfigured) return;
  try {
    await require('@react-native-google-signin/google-signin').GoogleSignin.signOut();
  } catch {
    // yok say
  }
}

/** Profil tamamlama / sözleşme onayı (sunucu: complete_profile). */
export async function completeProfile({ firstName, lastName, birthDate, termsVersion, marketing, inviteCode }) {
  ensure();
  const { data, error } = await supabase.rpc('complete_profile', {
    p_first_name: firstName,
    p_last_name: lastName || null,
    p_birth_date: birthDate || null,
    p_terms_version: termsVersion,
    p_marketing: !!marketing,
    p_invite_code: inviteCode?.trim() || null,
  });
  if (error) throw mapSupabaseError(error);
  if (!data?.ok) {
    const code = data?.code ?? 'server';
    const messages = {
      invalid_name: t('Adını en az 2 harf olacak şekilde yaz.'),
      invalid_birth_date: t('Doğum tarihini kontrol eder misin?'),
      terms_outdated: t('Sözleşme metni güncellendi. Lütfen güncel metni onayla.'),
    };
    const err = new AuthError(code, messages[code] ?? t('Kaydedilemedi. Birazdan tekrar dener misin?'));
    err.termsVersion = data?.terms_version;
    throw err;
  }
  track('profile_completed');
  return data.profile;
}
