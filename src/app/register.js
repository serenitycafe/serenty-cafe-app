// Üye ol: giriş ekranıyla aynı dil. Başlık çubuğu yok; geri düğmesi, serif başlık ve yalnızca gereken alanlar.
// Doğum tarihi isteğe bağlı, davet kodu yalnızca istenirse açılır. Zorunlu sözleşme onayı ve isteğe bağlı
// pazarlama izni (KVKK) en altta, birincil düğmenin hemen üstünde.
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Checkbox, ErrorNote, LegalLink, maskDate, trToIso } from '../components/AuthParts';
import { Button, IconButton, T, TextField, haptic } from '../components/ui';
import { EMAIL_RE, isPasswordValid, passwordProblems, signUpWithPassword } from '../services/auth';
import { toast } from '../lib/toast';
import { colors, fonts, layout, radius, space } from '../theme';
import { useLoyaltyItem } from '../lib/loyaltyItem';

const FORM_WIDTH = 440;

const RULES = [
  ['length', '8+ karakter'],
  ['letter', 'Harf'],
  ['digit', 'Rakam'],
];

const goLogin = () => (router.canGoBack() ? router.back() : router.replace('/login'));

export default function Register() {
  const insets = useSafeAreaInsets();
  const item = useLoyaltyItem();
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [birth, setBirth] = useState('');
  const [invite, setInvite] = useState('');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [touched, setTouched] = useState(false);
  const lastRef = useRef(null);
  const emailRef = useRef(null);
  const passwordRef = useRef(null);

  const birthIso = trToIso(birth);
  const birthError = birth.length === 10 && !birthIso ? 'Geçerli bir tarih gir (en az 13 yaş).' : touched && birth.length > 0 && !birthIso ? 'GG.AA.YYYY biçiminde gir.' : '';
  const emailError = touched && !EMAIL_RE.test(email.trim()) ? 'Geçerli bir e-posta adresi gir.' : '';
  const nameError = touched && first.trim().length < 2 ? 'Adını yaz.' : '';
  const problems = passwordProblems(password);
  const passwordError = touched && !isPasswordValid(password) ? 'Şifre kurallarını tamamla.' : '';
  const inviteNorm = invite.trim().toUpperCase();
  const inviteError = inviteNorm && !/^SRN-[A-Z0-9]{6}$/.test(inviteNorm) ? 'Davet kodu SRN-XXXXXX biçiminde olmalı.' : '';

  const submit = async () => {
    setTouched(true);
    if (first.trim().length < 2 || !EMAIL_RE.test(email.trim()) || !isPasswordValid(password) || (birth && !birthIso) || inviteError) {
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
      toast.success(`Hoş geldin, ${first.trim()}!`, 'Huzur Kartın hazır. Kasada QR okutarak yaprak toplamaya başla.');
      // Oturum açıldı: kök layout uygulamaya geçirir.
    } catch (e) {
      haptic('error');
      setError(e?.message || 'Üyelik oluşturulamadı.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.root}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.scroll, { paddingTop: insets.top + space.xxs, paddingBottom: insets.bottom + space.xl }]}
        >
          <IconButton name="chevron-left" label="Geri" onPress={goLogin} iconSize={26} color={colors.textStrong} style={styles.back} />

          <T v="largeTitle" accessibilityRole="header" style={styles.title}>Hesabını oluştur</T>
          <T v="body" style={styles.lead}>Bir dakikada Huzur Kartın hazır.</T>

          <View style={styles.row}>
            <TextField
              label="Ad"
              value={first}
              onChangeText={setFirst}
              autoComplete="given-name"
              textContentType="givenName"
              maxLength={40}
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => lastRef.current?.focus()}
              error={nameError}
              style={styles.flex}
            />
            <TextField
              ref={lastRef}
              label="Soyad"
              value={last}
              onChangeText={setLast}
              autoComplete="family-name"
              textContentType="familyName"
              maxLength={40}
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => emailRef.current?.focus()}
              style={styles.flex}
            />
          </View>
          <TextField
            ref={emailRef}
            label="E-posta"
            value={email}
            onChangeText={setEmail}
            placeholder="ornek@eposta.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="emailAddress"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => passwordRef.current?.focus()}
            error={emailError}
            style={styles.field}
          />
          <TextField
            ref={passwordRef}
            label="Şifre"
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!show}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="new-password"
            textContentType="newPassword"
            maxLength={72}
            error={passwordError}
            style={styles.field}
            right={<IconButton name={show ? 'eye-off' : 'eye'} label={show ? 'Şifreyi gizle' : 'Şifreyi göster'} size={40} iconSize={20} color={colors.textSecondary} onPress={() => setShow((v) => !v)} />}
          />
          <View style={styles.rules} accessible accessibilityLabel={`Şifre kuralları: ${RULES.map(([k, l]) => `${l} ${problems[k] ? 'tamam' : 'eksik'}`).join(', ')}`}>
            {RULES.map(([k, label]) => (
              <View key={k} style={[styles.rule, problems[k] && styles.ruleOn]}>
                <View style={[styles.ruleDot, problems[k] && styles.ruleDotOn]} />
                <T v="caption" style={{ color: problems[k] ? colors.primary : colors.textSecondary }}>{label}</T>
              </View>
            ))}
          </View>

          <TextField
            label="Doğum tarihi (isteğe bağlı)"
            value={birth}
            onChangeText={(t) => setBirth(maskDate(t))}
            placeholder="GG.AA.YYYY"
            keyboardType="number-pad"
            maxLength={10}
            error={birthError}
            helper="Doğum gününde küçük bir sürprizimiz var."
            style={styles.fieldLg}
          />

          {inviteOpen ? (
            <TextField
              label="Davet kodu"
              value={invite}
              onChangeText={(t) => setInvite(t.toUpperCase())}
              placeholder="SRN-XXXXXX"
              autoCapitalize="characters"
              autoCorrect={false}
              autoFocus
              maxLength={10}
              error={inviteError}
              helper={`İlk ${item.loc} ikinize de yaprak.`}
              style={styles.field}
            />
          ) : (
            <T v="subhead" style={styles.inviteLink} accessibilityRole="button" onPress={() => setInviteOpen(true)}>
              Davet kodun var mı?
            </T>
          )}

          <View style={styles.checks}>
            <Checkbox value={accepted} onChange={setAccepted} accessibilityLabel="Kullanım Koşulları'nı kabul ediyorum, KVKK Aydınlatma Metni'ni ve Gizlilik Politikası'nı okudum. Zorunlu.">
              <T v="footnote" style={styles.checkText}>
                <LegalLink slug="kullanim-kosullari">Kullanım Koşulları</LegalLink>’nı kabul ediyorum;{' '}
                <LegalLink slug="kvkk-aydinlatma-metni">KVKK Aydınlatma Metni</LegalLink> ve{' '}
                <LegalLink slug="gizlilik-politikasi">Gizlilik Politikası</LegalLink>’nı okudum. 13 yaşından büyüğüm.
              </T>
            </Checkbox>
            <Checkbox value={marketing} onChange={setMarketing} accessibilityLabel="Kampanya ve fırsat bildirimleri almak istiyorum. İsteğe bağlı.">
              <T v="footnote" style={styles.checkText}>
                Kampanya ve fırsatlardan haberdar olmak istiyorum (<LegalLink slug="acik-riza-metni">Açık Rıza Metni</LegalLink>, isteğe bağlı).
              </T>
            </Checkbox>
          </View>

          <ErrorNote>{error}</ErrorNote>
          <Button title="Hesap oluştur" onPress={submit} loading={busy} style={styles.primary} />

          <View style={styles.switchRow}>
            <T v="callout" style={{ color: colors.textSecondary }}>Zaten üye misin?</T>
            <T v="callout" style={styles.switchLink} accessibilityRole="link" onPress={busy ? undefined : goLogin}>
              Giriş yap
            </T>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  scroll: { flexGrow: 1, width: '100%', maxWidth: FORM_WIDTH + layout.gutter * 2, alignSelf: 'center', paddingHorizontal: layout.gutter },
  back: { marginLeft: -space.sm, marginBottom: space.sm },
  title: { marginTop: space.xs },
  lead: { color: colors.textSecondary, marginTop: space.xs, marginBottom: space.xl },
  row: { flexDirection: 'row', gap: space.sm },
  flex: { flex: 1 },
  field: { marginTop: space.md },
  fieldLg: { marginTop: space.lg },
  rules: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: space.sm },
  rule: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 26, paddingHorizontal: 10, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted },
  ruleOn: { backgroundColor: colors.primarySoft },
  ruleDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.textTertiary },
  ruleDotOn: { backgroundColor: colors.primary },
  inviteLink: { color: colors.primary, alignSelf: 'flex-start', marginTop: space.md, paddingVertical: space.xs },
  checks: { marginTop: space.xl, gap: space.md },
  checkText: { color: colors.text },
  primary: { marginTop: space.lg },
  switchRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: space.xxs, marginTop: space.lg },
  switchLink: { color: colors.primary, fontFamily: fonts.bold, paddingVertical: space.xxs },
});
