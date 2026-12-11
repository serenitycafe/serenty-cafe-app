import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { ErrorNote } from '../components/AuthParts';
import { Button, IconButton, Screen, ScreenHeader, T, TextField, haptic } from '../components/ui';
import { toast } from '../lib/toast';
import { cancelPasswordReset, completePasswordReset, isPasswordValid, requestPasswordReset, verifyResetCode } from '../services/auth';
import { colors, space } from '../theme';
import { t } from '../i18n';

/** Şifre sıfırlama: e-posta → 6 haneli kod → yeni şifre. */
export default function ForgotPassword() {
  const params = useLocalSearchParams();
  const [step, setStep] = useState('email'); // email | code | password
  const [email, setEmail] = useState(typeof params.email === 'string' ? params.email : '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [left, setLeft] = useState(0);

  useEffect(() => {
    if (left <= 0) return undefined;
    const id = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [left]);

  // Ekrandan şifre kaydedilmeden çıkılırsa geçici oturum kapatılır.
  useEffect(() => () => void cancelPasswordReset(), []);

  const act = async (fn) => {
    setError('');
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      haptic('error');
      setError(e?.message || t('İşlem yapılamadı.'));
    } finally {
      setBusy(false);
    }
  };

  const send = () =>
    act(async () => {
      await requestPasswordReset(email);
      toast.success(t('Kod gönderildi'), t('{email} adresine 6 haneli bir kod gönderdik. Gelen kutunu ve spam klasörünü kontrol et.', { email: email.trim() }));
      setStep('code');
      setLeft(60);
    });

  const verify = () =>
    act(async () => {
      await verifyResetCode(email, code);
      setStep('password');
    });

  const save = () =>
    act(async () => {
      if (!isPasswordValid(password)) throw new Error(t('Şifren en az {n} karakter olmalı ve harf ile rakam içermeli.', { n: 8 }));
      await completePasswordReset(password);
      haptic('success');
      toast.success(t('Şifren güncellendi'), t('Hoş geldin!'));
      router.replace('/');
    });

  return (
    <Screen keyboard header={<ScreenHeader title={t('Şifremi unuttum')} />}>
      <View style={styles.wrap}>
        {step === 'email' ? (
          <>
            <T v="title" accessibilityRole="header">{t('E-posta adresin')}</T>
            <T v="callout" style={styles.lead}>{t('Hesabına kayıtlı e-postaya 6 haneli bir kod göndereceğiz.')}</T>
            <TextField label={t('E-posta')} icon="mail" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" onSubmitEditing={send} />
            <ErrorNote>{error}</ErrorNote>
            <Button title={t('Kod gönder')} onPress={send} loading={busy} style={styles.primary} />
          </>
        ) : step === 'code' ? (
          <>
            <T v="title" accessibilityRole="header">{t('Kodu gir')}</T>
            <T v="callout" style={styles.lead}>{t('{email} adresine bir kod gönderdik. Gelen kutunu ve gereksiz klasörünü kontrol et.', { email })}</T>
            <TextField
              label={t('Doğrulama kodu')}
              icon="key-round"
              value={code}
              onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 8))}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="one-time-code"
              maxLength={8}
              onSubmitEditing={verify}
            />
            <ErrorNote>{error}</ErrorNote>
            <Button title={t('Doğrula')} onPress={verify} loading={busy} style={styles.primary} />
            <Button title={left > 0 ? t('Kodu tekrar gönder ({n})', { n: left }) : t('Kodu tekrar gönder')} variant="tertiary" disabled={left > 0 || busy} onPress={send} style={{ marginTop: space.sm }} />
          </>
        ) : (
          <>
            <T v="title" accessibilityRole="header">{t('Yeni şifre')}</T>
            <T v="callout" style={styles.lead}>{t('En az 8 karakter; harf ve rakam içersin.')}</T>
            <TextField
              label={t('Yeni şifre')}
              icon="lock"
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!show}
              autoCapitalize="none"
              autoComplete="new-password"
              textContentType="newPassword"
              maxLength={72}
              onSubmitEditing={save}
              right={<IconButton name={show ? 'eye-off' : 'eye'} label={show ? t('Şifreyi gizle') : t('Şifreyi göster')} size={40} iconSize={20} color={colors.textSecondary} onPress={() => setShow((v) => !v)} />}
            />
            <ErrorNote>{error}</ErrorNote>
            <Button title={t('Kaydet ve giriş yap')} onPress={save} loading={busy} style={styles.primary} />
          </>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', maxWidth: 440, alignSelf: 'center', paddingTop: space.sm },
  lead: { color: colors.textSecondary, marginTop: space.xs, marginBottom: space.lg },
  primary: { marginTop: space.lg },
});
