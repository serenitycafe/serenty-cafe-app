import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import { ErrorNote, LegalLink } from '../components/AuthParts';
import { Button, IconButton, Screen, T, TextField, Wordmark, haptic } from '../components/ui';
import { isSupabaseConfigured } from '../lib/supabase';
import { EMAIL_RE, signInWithPassword } from '../services/auth';
import { isAppleAvailable, isGoogleConfigured, signInWithApple, signInWithGoogle } from '../services/socialAuth';
import { colors, space } from '../theme';

const FORM_WIDTH = 440;

/** Giriş: e-posta + şifre, Apple, Google. Başarılı girişte kök layout uygulamaya ya da profil tamamlamaya geçirir. */
export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(null); // password | apple | google
  const [error, setError] = useState('');
  const [apple, setApple] = useState(false);
  const google = Platform.OS !== 'web' && isGoogleConfigured();

  useEffect(() => {
    isAppleAvailable().then(setApple);
  }, []);

  const run = async (kind, fn) => {
    if (loading) return;
    setError('');
    setLoading(kind);
    try {
      await fn();
    } catch (e) {
      haptic('error');
      setError(e?.message || 'Giriş yapılamadı. Tekrar dener misin?');
    } finally {
      setLoading(null);
    }
  };

  const submit = () => {
    if (!EMAIL_RE.test(email.trim()) || !password) {
      haptic('error');
      setError('E-posta adresini ve şifreni gir.');
      return;
    }
    run('password', () => signInWithPassword(email, password));
  };

  const busy = !!loading;

  return (
    <Screen keyboard>
      <View style={styles.wrap}>
        <View style={styles.brandRow}>
          <Wordmark size="md" />
        </View>
        <T v="overline" style={styles.overline}>Huzur Kartı</T>
        <T v="largeTitle" accessibilityRole="header">Tekrar hoş geldin</T>
        <T v="body" style={styles.lead}>Yapraklarını topla, ücretsiz kahveni kaçırma.</T>

        {!isSupabaseConfigured ? (
          <ErrorNote>Sunucu bağlantısı yapılandırılmamış. Uygulama bu derlemede giriş yapamaz.</ErrorNote>
        ) : null}

        <View style={styles.form}>
          <TextField
            label="E-posta"
            icon="mail"
            value={email}
            onChangeText={(t) => {
              setEmail(t);
              if (error) setError('');
            }}
            placeholder="ornek@eposta.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="username"
            returnKeyType="next"
          />
          <TextField
            label="Şifre"
            icon="lock"
            value={password}
            onChangeText={(t) => {
              setPassword(t);
              if (error) setError('');
            }}
            placeholder="Şifren"
            secureTextEntry={!show}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={submit}
            style={{ marginTop: space.md }}
            right={<IconButton name={show ? 'eye-off' : 'eye'} label={show ? 'Şifreyi gizle' : 'Şifreyi göster'} size={40} iconSize={20} color={colors.textSecondary} onPress={() => setShow((v) => !v)} />}
          />
          <View style={styles.forgotRow}>
            <T v="subhead" style={styles.link} accessibilityRole="link" onPress={() => router.push({ pathname: '/forgot-password', params: { email } })}>
              Şifremi unuttum
            </T>
          </View>
          <ErrorNote>{error}</ErrorNote>
          <Button title="Giriş yap" onPress={submit} loading={loading === 'password'} disabled={busy && loading !== 'password'} style={styles.primary} />
        </View>

        {apple || google ? (
          <>
            <View style={styles.or} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <View style={styles.orLine} />
              <T v="caption">veya</T>
              <View style={styles.orLine} />
            </View>
            <View style={styles.socials}>
              {apple ? (
                <Button title="Apple ile devam et" icon="apple" variant="secondary" onPress={() => run('apple', signInWithApple)} loading={loading === 'apple'} disabled={busy && loading !== 'apple'} />
              ) : null}
              {google ? (
                <Button title="Google ile devam et" icon="google" variant="secondary" onPress={() => run('google', signInWithGoogle)} loading={loading === 'google'} disabled={busy && loading !== 'google'} />
              ) : null}
            </View>
          </>
        ) : null}

        <View style={styles.registerRow}>
          <T v="callout">Hesabın yok mu?</T>
          <Button title="Üye ol" variant="tertiary" small onPress={() => router.push('/register')} disabled={busy} />
        </View>

        <T v="caption" style={styles.legal}>
          Apple ya da Google ile devam ettiğinde{' '}
          <LegalLink slug="kullanim-kosullari">Kullanım Koşulları</LegalLink> ve{' '}
          <LegalLink slug="kvkk-aydinlatma-metni">KVKK Aydınlatma Metni</LegalLink> bir sonraki adımda onayına sunulur.
        </T>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', maxWidth: FORM_WIDTH, alignSelf: 'center', paddingTop: space.md },
  brandRow: { marginBottom: space.xxl, paddingTop: space.md },
  overline: { marginBottom: space.xxs },
  lead: { color: colors.textSecondary, marginTop: space.xs },
  form: { marginTop: space.xl },
  forgotRow: { alignItems: 'flex-end', marginTop: space.sm },
  link: { color: colors.primary, paddingVertical: space.xxs },
  primary: { marginTop: space.lg },
  or: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginVertical: space.xl },
  orLine: { flex: 1, height: 1, backgroundColor: colors.hairline },
  socials: { gap: space.sm },
  registerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs, marginTop: space.xl },
  legal: { textAlign: 'center', marginTop: space.lg, paddingHorizontal: space.md },
});
