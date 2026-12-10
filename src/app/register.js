import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Checkbox, ErrorNote, LegalLink, maskDate, trToIso } from '../components/AuthParts';
import { Button, Icon, IconButton, Screen, ScreenHeader, T, TextField, haptic } from '../components/ui';
import { EMAIL_RE, isPasswordValid, passwordProblems, signUpWithPassword } from '../services/auth';
import { colors, space } from '../theme';

const RULES = [
  ['length', 'En az 8 karakter'],
  ['letter', 'En az bir harf'],
  ['digit', 'En az bir rakam'],
];

/** Üye ol: ad, soyad, e-posta, şifre, isteğe bağlı doğum tarihi ve davet kodu, zorunlu sözleşme onayı, isteğe bağlı pazarlama izni. */
export default function Register() {
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [birth, setBirth] = useState('');
  const [invite, setInvite] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [touched, setTouched] = useState(false);

  const birthIso = trToIso(birth);
  const birthError = birth.length > 0 && !birthIso ? 'GG.AA.YYYY biçiminde geçerli bir tarih gir (en az 13 yaş).' : '';
  const emailError = touched && !EMAIL_RE.test(email.trim()) ? 'Geçerli bir e-posta adresi gir.' : '';
  const nameError = touched && first.trim().length < 2 ? 'Adını yaz.' : '';
  const problems = passwordProblems(password);
  const inviteNorm = invite.trim().toUpperCase();
  const inviteError = inviteNorm && !/^SRN-[A-Z0-9]{6}$/.test(inviteNorm) ? 'Davet kodu SRN-XXXXXX biçiminde olmalı.' : '';

  const submit = async () => {
    setTouched(true);
    if (first.trim().length < 2 || !EMAIL_RE.test(email.trim()) || !isPasswordValid(password) || birthError || inviteError) {
      haptic('error');
      setError('Lütfen işaretli alanları kontrol et.');
      return;
    }
    if (!accepted) {
      haptic('error');
      setError('Devam etmek için Kullanım Koşulları’nı onaylaman gerekiyor.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await signUpWithPassword({
        email,
        password,
        firstName: first.trim(),
        lastName: last.trim(),
        birthDate: birthIso,
        marketingConsent: marketing,
        inviteCode: inviteNorm || undefined,
      });
      haptic('success');
      // Oturum açıldı: kök layout uygulamaya geçirir.
    } catch (e) {
      haptic('error');
      setError(e?.message || 'Üyelik oluşturulamadı.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen keyboard header={<ScreenHeader title="Üye ol" />}>
      <View style={styles.wrap}>
        <T v="title" accessibilityRole="header">Huzur Kartını oluştur</T>
        <T v="callout" style={styles.lead}>Her kahvede bir yaprak; kart dolunca kahve bizden.</T>

        <View style={styles.row}>
          <TextField label="Ad" value={first} onChangeText={setFirst} autoComplete="given-name" textContentType="givenName" maxLength={40} error={nameError} style={{ flex: 1 }} />
          <TextField label="Soyad" value={last} onChangeText={setLast} autoComplete="family-name" textContentType="familyName" maxLength={40} style={{ flex: 1 }} />
        </View>
        <TextField
          label="E-posta"
          icon="mail"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
          error={emailError}
          style={styles.field}
        />
        <TextField
          label="Şifre"
          icon="lock"
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!show}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="new-password"
          textContentType="newPassword"
          maxLength={72}
          style={styles.field}
          right={<IconButton name={show ? 'eye-off' : 'eye'} label={show ? 'Şifreyi gizle' : 'Şifreyi göster'} size={40} iconSize={20} color={colors.textSecondary} onPress={() => setShow((v) => !v)} />}
        />
        <View style={styles.rules}>
          {RULES.map(([k, label]) => (
            <View key={k} style={styles.rule}>
              <Icon name={problems[k] ? 'circle-check' : 'circle-x'} size={14} color={problems[k] ? colors.primary : colors.textTertiary} />
              <T v="caption" style={{ color: problems[k] ? colors.primary : colors.textSecondary }}>{label}</T>
            </View>
          ))}
        </View>
        <TextField
          label="Doğum tarihi (isteğe bağlı)"
          icon="cake"
          value={birth}
          onChangeText={(t) => setBirth(maskDate(t))}
          placeholder="GG.AA.YYYY"
          keyboardType="number-pad"
          maxLength={10}
          error={birthError}
          helper="Doğum gününde sana küçük bir sürprizimiz olacak."
          style={styles.field}
        />
        <TextField
          label="Davet kodu (isteğe bağlı)"
          icon="user-plus"
          value={invite}
          onChangeText={(t) => setInvite(t.toUpperCase())}
          placeholder="SRN-XXXXXX"
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={10}
          error={inviteError}
          helper="Arkadaşının kodunu gir; ilk kahvende ikinize de yaprak."
          style={styles.field}
        />

        <View style={styles.checks}>
          <Checkbox value={accepted} onChange={setAccepted} accessibilityLabel="Kullanım Koşulları'nı okudum ve kabul ediyorum, KVKK Aydınlatma Metni'ni okudum. Zorunlu.">
            <T v="footnote" style={{ color: colors.text }}>
              <LegalLink slug="kullanim-kosullari">Kullanım Koşulları</LegalLink>’nı okudum, kabul ediyorum.{' '}
              <LegalLink slug="kvkk-aydinlatma-metni">KVKK Aydınlatma Metni</LegalLink>’ni ve{' '}
              <LegalLink slug="gizlilik-politikasi">Gizlilik Politikası</LegalLink>’nı okudum. (Zorunlu, en az 13 yaşındayım.)
            </T>
          </Checkbox>
          <Checkbox value={marketing} onChange={setMarketing} accessibilityLabel="Kampanya ve fırsat bildirimleri almak istiyorum. İsteğe bağlı.">
            <T v="footnote" style={{ color: colors.text }}>
              Kampanya ve fırsatlardan haberdar olmak için{' '}
              <LegalLink slug="acik-riza-metni">Açık Rıza ve Ticari Elektronik İleti Metni</LegalLink> kapsamında bildirim ve e-posta almak istiyorum. (İsteğe bağlı)
            </T>
          </Checkbox>
        </View>

        <ErrorNote>{error}</ErrorNote>
        <Button title="Üye ol" onPress={submit} loading={busy} style={styles.primary} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', maxWidth: 480, alignSelf: 'center', paddingTop: space.sm },
  lead: { color: colors.textSecondary, marginTop: space.xs, marginBottom: space.lg },
  row: { flexDirection: 'row', gap: space.sm },
  field: { marginTop: space.md },
  rules: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, marginTop: space.xs },
  rule: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  checks: { marginTop: space.lg, gap: space.sm },
  primary: { marginTop: space.lg },
});
