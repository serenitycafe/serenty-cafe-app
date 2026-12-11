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
import { isEN, t } from '../i18n';

const FORM_WIDTH = 440;

const RULES = [
  ['length', t('8+ karakter')],
  ['letter', t('Harf')],
  ['digit', t('Rakam')],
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
  const birthError = birth.length === 10 && !birthIso ? t('Geçerli bir tarih gir (en az 13 yaş).') : touched && birth.length > 0 && !birthIso ? t('GG.AA.YYYY biçiminde gir.') : '';
  const emailError = touched && !EMAIL_RE.test(email.trim()) ? t('Geçerli bir e-posta adresi gir.') : '';
  const nameError = touched && first.trim().length < 2 ? t('Adını yaz.') : '';
  const problems = passwordProblems(password);
  const passwordError = touched && !isPasswordValid(password) ? t('Şifre kurallarını tamamla.') : '';
  const inviteNorm = invite.trim().toUpperCase();
  const inviteError = inviteNorm && !/^SRN-[A-Z0-9]{6}$/.test(inviteNorm) ? t('Davet kodu SRN-XXXXXX biçiminde olmalı.') : '';

  const submit = async () => {
    setTouched(true);
    if (first.trim().length < 2 || !EMAIL_RE.test(email.trim()) || !isPasswordValid(password) || (birth && !birthIso) || inviteError) {
      haptic('error');
      setError(t('Lütfen işaretli alanları kontrol et.'));
      return;
    }
    if (!accepted) {
      haptic('error');
      setError(t('Devam etmek için Kullanım Koşulları’nı onaylaman gerekiyor.'));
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
      toast.success(t('Hoş geldin, {name}!', { name: first.trim() }), t('Huzur Kartın hazır. Kasada QR okutarak yaprak toplamaya başla.'));
      // Oturum açıldı: kök layout uygulamaya geçirir.
    } catch (e) {
      haptic('error');
      setError(e?.message || t('Üyelik oluşturulamadı.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.root}>
      <StatusBar style={colors.statusBar} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.scroll, { paddingTop: insets.top + space.xxs, paddingBottom: insets.bottom + space.xl }]}
        >
          {/* Başlık geri düğmesinin yanında (diğer geri düğmeli ekranlarla aynı) */}
          <View style={styles.topBar}>
            <IconButton name="chevron-left" label={t('Geri')} onPress={goLogin} iconSize={26} color={colors.textStrong} style={styles.back} />
            <T v="headline" accessibilityRole="header" numberOfLines={1} style={styles.title}>{t('Hesabını oluştur')}</T>
          </View>
          <T v="body" style={styles.lead}>{t('Bir dakikada Huzur Kartın hazır.')}</T>

          <View style={styles.row}>
            <TextField
              label={t('Ad')}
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
              label={t('Soyad')}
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
            label={t('E-posta')}
            value={email}
            onChangeText={setEmail}
            placeholder={t('ornek@eposta.com')}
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
            label={t('Şifre')}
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
            right={<IconButton name={show ? 'eye-off' : 'eye'} label={show ? t('Şifreyi gizle') : t('Şifreyi göster')} size={40} iconSize={20} color={colors.textSecondary} onPress={() => setShow((v) => !v)} />}
          />
          <View style={styles.rules} accessible accessibilityLabel={t('Şifre kuralları: {list}', { list: RULES.map(([k, l]) => `${l} ${problems[k] ? t('tamam') : t('eksik')}`).join(', ') })}>
            {RULES.map(([k, label]) => (
              <View key={k} style={[styles.rule, problems[k] && styles.ruleOn]}>
                <View style={[styles.ruleDot, problems[k] && styles.ruleDotOn]} />
                <T v="caption" style={{ color: problems[k] ? colors.primary : colors.textSecondary }}>{label}</T>
              </View>
            ))}
          </View>

          <TextField
            label={t('Doğum tarihi (isteğe bağlı)')}
            value={birth}
            onChangeText={(v) => setBirth(maskDate(v))}
            placeholder={t('GG.AA.YYYY')}
            keyboardType="number-pad"
            maxLength={10}
            error={birthError}
            helper={t('Doğum gününde küçük bir sürprizimiz var.')}
            style={styles.fieldLg}
          />

          {inviteOpen ? (
            <TextField
              label={t('Davet kodu')}
              value={invite}
              onChangeText={(v) => setInvite(v.toUpperCase())}
              placeholder="SRN-XXXXXX"
              autoCapitalize="characters"
              autoCorrect={false}
              autoFocus
              maxLength={10}
              error={inviteError}
              helper={t('İlk {loc} ikinize de yaprak.', { loc: item.loc })}
              style={styles.field}
            />
          ) : (
            <T v="subhead" style={styles.inviteLink} accessibilityRole="button" onPress={() => setInviteOpen(true)}>
              {t('Davet kodun var mı?')}
            </T>
          )}

          <View style={styles.checks}>
            <Checkbox value={accepted} onChange={setAccepted} accessibilityLabel={t("Kullanım Koşulları'nı kabul ediyorum, KVKK Aydınlatma Metni'ni ve Gizlilik Politikası'nı okudum. Zorunlu.")}>
              <T v="footnote" style={styles.checkText}>
                {isEN ? 'I accept the ' : null}
                <LegalLink slug="kullanim-kosullari">{t('Kullanım Koşulları')}</LegalLink>{t('’nı kabul ediyorum;')}{' '}
                <LegalLink slug="kvkk-aydinlatma-metni">{t('KVKK Aydınlatma Metni')}</LegalLink> {t('ve')}{' '}
                <LegalLink slug="gizlilik-politikasi">{t('Gizlilik Politikası')}</LegalLink>{t('’nı okudum. 13 yaşından büyüğüm.')}
              </T>
            </Checkbox>
            <Checkbox value={marketing} onChange={setMarketing} accessibilityLabel={t('Kampanya ve fırsat bildirimleri almak istiyorum. İsteğe bağlı.')}>
              <T v="footnote" style={styles.checkText}>
                {t('Kampanya ve fırsatlardan haberdar olmak istiyorum (')}<LegalLink slug="acik-riza-metni">{t('Açık Rıza Metni')}</LegalLink>{t(', isteğe bağlı).')}
              </T>
            </Checkbox>
          </View>

          <ErrorNote>{error}</ErrorNote>
          <Button title={t('Hesap oluştur')} onPress={submit} loading={busy} style={styles.primary} />

          <View style={styles.switchRow}>
            <T v="callout" style={{ color: colors.textSecondary }}>{t('Zaten üye misin?')}</T>
            <T v="callout" style={styles.switchLink} accessibilityRole="link" onPress={busy ? undefined : goLogin}>
              {t('Giriş yap')}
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
  topBar: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginBottom: space.sm },
  back: { marginLeft: -space.sm },
  title: { flex: 1 },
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
