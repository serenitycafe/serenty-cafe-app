// Giriş: üstte marka ve kısa karşılama, altta başparmak bölgesinde tek bir aksiyon kartı.
//  iOS     → Apple ve Google ile devam et; e-posta ile giriş kartın altında ikincil bağlantı.
//  Android → Google ile devam et ve E-posta ile devam et (iki eşit seçenek).
// E-posta seçilince kartın içeriği e-posta + şifre formuna dönüşür (geri ile seçeneklere dönülür).
import { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ErrorNote, LegalLink, OrDivider, SocialButton } from '../components/AuthParts';
import { Button, IconButton, T, TextField, Wordmark, haptic } from '../components/ui';
import { isSupabaseConfigured } from '../lib/supabase';
import { EMAIL_RE, signInWithPassword } from '../services/auth';
import { toast } from '../lib/toast';
import { isAppleAvailable, isGoogleConfigured, signInWithApple, signInWithGoogle } from '../services/socialAuth';
import { colors, fonts, layout, motion, radius, space } from '../theme';
import { normalizeOnboarding, usePublicSetting } from '../lib/appConfig';
import { useItemText } from '../lib/loyaltyItem';
import { t } from '../i18n';

const FORM_WIDTH = 440;
const IOS = Platform.OS === 'ios';

/** Başarılı girişte kök layout uygulamaya ya da profil tamamlamaya geçirir. */
export default function Login() {
  const insets = useSafeAreaInsets();
  // Panel: Ayarlar → Açılış & Karşılama → "Giriş ekranı başlığı".
  const tx = useItemText();
  const authTitle = tx(normalizeOnboarding(usePublicSetting('onboarding.config'))?.authTitle);
  const [apple, setApple] = useState(IOS);
  // Yapılandırılmamış derlemede (geliştirme) tasarım için görünür; dokununca açıklama verir.
  const google = Platform.OS !== 'web' && (isGoogleConfigured() || __DEV__);
  const hasSocial = apple || google;

  const [emailMode, setEmailMode] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(null); // password | apple | google
  const [error, setError] = useState('');
  const [keyboard, setKeyboard] = useState(false);
  const passwordRef = useRef(null);

  const showForm = emailMode || !hasSocial;
  const busy = !!loading;

  useEffect(() => {
    isAppleAvailable().then(setApple);
  }, []);

  useEffect(() => {
    const s = Keyboard.addListener(IOS ? 'keyboardWillShow' : 'keyboardDidShow', () => setKeyboard(true));
    const h = Keyboard.addListener(IOS ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeyboard(false));
    return () => {
      s.remove();
      h.remove();
    };
  }, []);

  // Android geri tuşu: formdan seçeneklere döner
  useEffect(() => {
    if (!emailMode) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      closeEmail();
      return true;
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [emailMode]);

  const openEmail = () => {
    setError('');
    setEmailMode(true);
  };
  const closeEmail = () => {
    if (busy) return;
    Keyboard.dismiss();
    setError('');
    setEmailMode(false);
  };

  const run = async (kind, fn) => {
    if (loading) return;
    setError('');
    setLoading(kind);
    try {
      // null = kullanıcı Apple/Google penceresini kapattı: bildirim yok.
      const session = await fn();
      if (session) {
        haptic('success');
        toast.success(t('Giriş yapıldı'), t('Tekrar hoş geldin!'));
      }
    } catch (e) {
      haptic('error');
      setError(e?.message || t('Giriş yapılamadı. Tekrar dener misin?'));
    } finally {
      setLoading(null);
    }
  };

  const submit = () => {
    if (!EMAIL_RE.test(email.trim()) || !password) {
      haptic('error');
      setError(t('E-posta adresini ve şifreni gir.'));
      return;
    }
    Keyboard.dismiss();
    run('password', () => signInWithPassword(email, password));
  };

  const clearError = () => error && setError('');
  const compact = keyboard && showForm;

  const options = (
    <View style={styles.stack}>
      {apple ? <SocialButton provider="apple" onPress={() => run('apple', signInWithApple)} loading={loading === 'apple'} disabled={busy} /> : null}
      {google ? <SocialButton provider="google" onPress={() => run('google', signInWithGoogle)} loading={loading === 'google'} disabled={busy} /> : null}
      {IOS ? (
        <>
          <OrDivider style={styles.divider} />
          <Button title={t('E-posta ile giriş yap')} variant="tertiary" small onPress={openEmail} disabled={busy} />
        </>
      ) : (
        <Button title={t('E-posta ile devam et')} variant="soft" onPress={openEmail} disabled={busy} />
      )}
      <ErrorNote>{error}</ErrorNote>
    </View>
  );

  const form = (
    <View>
      <View style={styles.formHead}>
        {hasSocial ? (
          <IconButton name="chevron-left" label={t('Diğer giriş yöntemlerine dön')} onPress={closeEmail} size={40} iconSize={24} color={colors.textStrong} style={styles.back} />
        ) : null}
        <T v="headline" accessibilityRole="header">{t('E-posta ile giriş')}</T>
      </View>

      <TextField
        label={t('E-posta')}
        value={email}
        onChangeText={(v) => {
          setEmail(v);
          clearError();
        }}
        placeholder={t('ornek@eposta.com')}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="username"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordRef.current?.focus()}
        editable={!busy}
      />
      <TextField
        ref={passwordRef}
        label={t('Şifre')}
        value={password}
        onChangeText={(v) => {
          setPassword(v);
          clearError();
        }}
        placeholder={t('Şifren')}
        secureTextEntry={!show}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={submit}
        editable={!busy}
        style={styles.field}
        right={<IconButton name={show ? 'eye-off' : 'eye'} label={show ? t('Şifreyi gizle') : t('Şifreyi göster')} size={40} iconSize={20} color={colors.textSecondary} onPress={() => setShow((v) => !v)} />}
      />
      <View style={styles.forgotRow}>
        <T v="subhead" style={styles.link} accessibilityRole="link" onPress={() => router.push({ pathname: '/forgot-password', params: { email } })}>
          {t('Şifremi unuttum')}
        </T>
      </View>

      <ErrorNote>{error}</ErrorNote>
      <Button title={t('Giriş yap')} onPress={submit} loading={loading === 'password'} style={styles.primary} />

      <View style={styles.switchRow}>
        <T v="callout" style={{ color: colors.textSecondary }}>{t('Hesabın yok mu?')}</T>
        <T v="callout" style={styles.switchLink} accessibilityRole="link" onPress={busy ? undefined : () => router.push('/register')}>
          {t('Üye ol')}
        </T>
      </View>
    </View>
  );

  return (
    <View style={styles.root}>
      <StatusBar style={colors.statusBar} />
      {/* Android'de de "padding": kenardan kenara pencerede sistem yeniden boyutlandırmaz */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.scroll, { paddingTop: insets.top + space.md, paddingBottom: insets.bottom + space.lg }]}
        >
          <View style={[styles.hero, compact && styles.heroCompact]}>
            <Wordmark size={compact ? 'sm' : 'lg'} align="center" />
            {!compact ? (
              <>
                <T v="largeTitle" accessibilityRole="header" style={styles.title}>{authTitle || t('Huzur Kartına\nhoş geldin')}</T>
                <T v="body" style={styles.lead}>{tx(t('Yapraklarını topla, {urun.poss2} bizden.'))}</T>
              </>
            ) : null}
          </View>

          {!isSupabaseConfigured ? <ErrorNote>{t('Sunucu bağlantısı yapılandırılmamış. Uygulama bu derlemede giriş yapamaz.')}</ErrorNote> : null}

          <View style={styles.card}>
            <FadeSwap k={showForm ? 'form' : 'options'}>{showForm ? form : options}</FadeSwap>
          </View>

          {!showForm ? (
            <T v="caption" style={styles.legal}>
              {t('Devam ettiğinde')} <LegalLink slug="kullanim-kosullari">{t('Kullanım Koşulları')}</LegalLink> {t('ve')}{' '}
              <LegalLink slug="kvkk-aydinlatma-metni">{t('KVKK Aydınlatma Metni')}</LegalLink> {t('bir sonraki adımda onayına sunulur.')}
            </T>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

/** İçerik değişiminde kısa belirme (anahtar değişince yeniden kurulur). */
function FadeSwap({ k, children }) {
  return <FadeIn key={k}>{children}</FadeIn>;
}

function FadeIn({ children }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: motion.base, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [v]);
  const translateY = v.interpolate({ inputRange: [0, 1], outputRange: [8, 0] });
  return <Animated.View style={{ opacity: v, transform: [{ translateY }] }}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  scroll: { flexGrow: 1, width: '100%', maxWidth: FORM_WIDTH + layout.gutter * 2, alignSelf: 'center', paddingHorizontal: layout.gutter },

  hero: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: space.xxl },
  heroCompact: { flexGrow: 0, paddingVertical: space.sm },
  title: { textAlign: 'center', marginTop: space.xxl },
  lead: { textAlign: 'center', color: colors.textSecondary, marginTop: space.xs },

  card: { backgroundColor: colors.surface, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.hairline, padding: space.lg, marginTop: space.md },
  stack: { gap: space.sm },
  divider: { marginTop: space.xs },

  formHead: { flexDirection: 'row', alignItems: 'center', gap: space.xxs, marginBottom: space.lg, marginLeft: -space.xs, minHeight: 40 },
  back: { marginVertical: -space.xxs },
  field: { marginTop: space.md },
  forgotRow: { alignItems: 'flex-end', marginTop: space.sm },
  link: { color: colors.primary, paddingVertical: space.xxs },
  primary: { marginTop: space.md },
  switchRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: space.xxs, marginTop: space.lg },
  switchLink: { color: colors.primary, fontFamily: fonts.bold, paddingVertical: space.xxs },

  legal: { textAlign: 'center', marginTop: space.lg, paddingHorizontal: space.md, color: colors.textSecondary },
});
