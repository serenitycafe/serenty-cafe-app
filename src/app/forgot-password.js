import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { ErrorNote } from '../components/AuthParts';
import { Button, IconButton, Screen, ScreenHeader, T, TextField, haptic } from '../components/ui';
import { toast } from '../lib/toast';
import { cancelPasswordReset, completePasswordReset, isPasswordValid, requestPasswordReset, verifyResetCode } from '../services/auth';
import { colors, space } from '../theme';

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
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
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
      setError(e?.message || 'İşlem yapılamadı.');
    } finally {
      setBusy(false);
    }
  };

  const send = () =>
    act(async () => {
      await requestPasswordReset(email);
      toast.success('Kod gönderildi', `${email.trim()} adresine 6 haneli bir kod gönderdik. Gelen kutunu ve spam klasörünü kontrol et.`);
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
      if (!isPasswordValid(password)) throw new Error('Şifren en az 8 karakter olmalı ve harf ile rakam içermeli.');
      await completePasswordReset(password);
      haptic('success');
      toast.success('Şifren güncellendi', 'Hoş geldin!');
      router.replace('/');
    });

  return (
    <Screen keyboard header={<ScreenHeader title="Şifremi unuttum" />}>
      <View style={styles.wrap}>
        {step === 'email' ? (
          <>
            <T v="title" accessibilityRole="header">E-posta adresin</T>
            <T v="callout" style={styles.lead}>Hesabına kayıtlı e-postaya 6 haneli bir kod göndereceğiz.</T>
            <TextField label="E-posta" icon="mail" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" onSubmitEditing={send} />
            <ErrorNote>{error}</ErrorNote>
            <Button title="Kod gönder" onPress={send} loading={busy} style={styles.primary} />
          </>
        ) : step === 'code' ? (
          <>
            <T v="title" accessibilityRole="header">Kodu gir</T>
            <T v="callout" style={styles.lead}>{email} adresine bir kod gönderdik. Gelen kutunu ve gereksiz klasörünü kontrol et.</T>
            <TextField
              label="Doğrulama kodu"
              icon="key-round"
              value={code}
              onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 8))}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="one-time-code"
              maxLength={8}
              onSubmitEditing={verify}
            />
            <ErrorNote>{error}</ErrorNote>
            <Button title="Doğrula" onPress={verify} loading={busy} style={styles.primary} />
            <Button title={left > 0 ? `Kodu tekrar gönder (${left})` : 'Kodu tekrar gönder'} variant="tertiary" disabled={left > 0 || busy} onPress={send} style={{ marginTop: space.sm }} />
          </>
        ) : (
          <>
            <T v="title" accessibilityRole="header">Yeni şifre</T>
            <T v="callout" style={styles.lead}>En az 8 karakter; harf ve rakam içersin.</T>
            <TextField
              label="Yeni şifre"
              icon="lock"
              value={password}
              onChangeText={setPassword}
              secureTextEntry={!show}
              autoCapitalize="none"
              autoComplete="new-password"
              textContentType="newPassword"
              maxLength={72}
              onSubmitEditing={save}
              right={<IconButton name={show ? 'eye-off' : 'eye'} label={show ? 'Şifreyi gizle' : 'Şifreyi göster'} size={40} iconSize={20} color={colors.textSecondary} onPress={() => setShow((v) => !v)} />}
            />
            <ErrorNote>{error}</ErrorNote>
            <Button title="Kaydet ve giriş yap" onPress={save} loading={busy} style={styles.primary} />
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
