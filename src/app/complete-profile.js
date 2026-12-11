import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Checkbox, ErrorNote, LegalLink, isoToTr, maskDate, trToIso } from '../components/AuthParts';
import { Button, Screen, T, TextField, Wordmark, haptic } from '../components/ui';
import { signOut } from '../lib/session';
import { completeProfile, takeProviderName } from '../services/socialAuth';
import { toast } from '../lib/toast';
import { useAppStore } from '../state/AppState';
import { useCatalogStore } from '../state/catalog';
import { colors, space } from '../theme';
import { confirm } from '../lib/confirm';
import { isEN, t } from '../i18n';

/**
 * Apple/Google ile ilk girişte ya da sözleşme sürümü değiştiğinde açılır: ad, isteğe bağlı doğum tarihi
 * ve davet kodu, zorunlu Kullanım Koşulları onayı, isteğe bağlı pazarlama izni.
 * Onay verilmeden uygulama açılmaz; vazgeçilirse oturum kapatılır.
 */
export default function CompleteProfile() {
  const profile = useAppStore((s) => s.profile) || {};
  const catalogTerms = useCatalogStore((s) => s.termsVersion);
  const [provider] = useState(() => takeProviderName());
  const returning = !!profile.terms_accepted_at && !!profile.first_name; // yalnız sözleşme güncellendi
  const [first, setFirst] = useState(() => profile.first_name || provider?.givenName || '');
  const [last, setLast] = useState(() => profile.last_name || provider?.familyName || '');
  const [birth, setBirth] = useState(() => isoToTr(profile.birth_date));
  const [invite, setInvite] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [marketing, setMarketing] = useState(!!profile.marketing_consent_at);
  const [termsVersion, setTermsVersion] = useState(catalogTerms);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const birthIso = trToIso(birth);
  const birthError = birth.length > 0 && !birthIso ? t('GG.AA.YYYY biçiminde geçerli bir tarih gir (en az 13 yaş).') : '';
  const inviteNorm = invite.trim().toUpperCase();
  const inviteError = inviteNorm && !/^SRN-[A-Z0-9]{6}$/.test(inviteNorm) ? t('Davet kodu SRN-XXXXXX biçiminde olmalı.') : '';
  const valid = first.trim().length >= 2 && !birthError && !inviteError && accepted;

  const submit = async () => {
    if (busy) return;
    if (!valid) {
      haptic('error');
      setError(!accepted ? t('Devam etmek için Kullanım Koşulları’nı onaylaman gerekiyor.') : t('Lütfen alanları kontrol et.'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const p = await completeProfile({ firstName: first.trim(), lastName: last.trim(), birthDate: birthIso, termsVersion, marketing, inviteCode: inviteNorm || undefined });
      haptic('success');
      toast.success(t('Hoş geldin, {name}!', { name: first.trim() }), t('Huzur Kartın hazır. Kasada QR okutarak yaprak toplamaya başla.'));
      // Profil güncellenince kök layout uygulamaya geçirir.
      useAppStore.getState().patch((s) => ({ profile: { ...s.profile, ...(p || {}) } }));
      require('../lib/session').syncUser({ force: true, quiet: true });
    } catch (e) {
      haptic('error');
      if (e.code === 'terms_outdated' && e.termsVersion) {
        setTermsVersion(e.termsVersion);
        setAccepted(false);
        useCatalogStore.getState().refresh({ force: true });
      }
      setError(e?.message || t('Kaydedilemedi.'));
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    const ok = await confirm({
      title: t('Vazgeçilsin mi?'),
      message: t('Sözleşmeyi onaylamadan devam edemezsin. Oturumun kapatılacak.'),
      confirmText: t('Çıkış yap'),
      cancelText: t('Kal'),
      icon: 'log-out',
    });
    if (ok) signOut();
  };

  return (
    <Screen keyboard>
      <View style={styles.wrap}>
        <View style={styles.brandRow}>
          <Wordmark size="sm" />
        </View>
        <T v="overline">{returning ? t('Güncelleme') : t('Son bir adım')}</T>
        <T v="largeTitle" accessibilityRole="header">
          {returning ? t('Koşullarımız güncellendi') : first.trim() ? t('Hoş geldin, {name}', { name: first.trim().split(' ')[0] }) : t('Hoş geldin')}
        </T>
        <T v="callout" style={styles.lead}>
          {returning ? t('Devam etmeden önce güncel metinleri gözden geçirip onaylaman gerekiyor.') : t('Huzur Kartını oluşturmak için birkaç bilgi yeterli.')}
        </T>

        {!returning ? (
          <>
            <View style={styles.row}>
              <TextField label={t('Ad')} value={first} onChangeText={setFirst} autoComplete="given-name" maxLength={40} style={{ flex: 1 }} />
              <TextField label={t('Soyad')} value={last} onChangeText={setLast} autoComplete="family-name" maxLength={40} style={{ flex: 1 }} />
            </View>
            <TextField
              label={t('Doğum tarihi (isteğe bağlı)')}
              icon="cake"
              value={birth}
              onChangeText={(v) => setBirth(maskDate(v))}
              placeholder={t('GG.AA.YYYY')}
              keyboardType="number-pad"
              maxLength={10}
              error={birthError}
              style={styles.field}
            />
            <TextField
              label={t('Davet kodu (isteğe bağlı)')}
              icon="user-plus"
              value={invite}
              onChangeText={(v) => setInvite(v.toUpperCase())}
              placeholder="SRN-XXXXXX"
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={10}
              error={inviteError}
              style={styles.field}
            />
          </>
        ) : null}

        <View style={styles.checks}>
          <Checkbox value={accepted} onChange={setAccepted} accessibilityLabel={t("Kullanım Koşulları'nı kabul ediyorum, KVKK Aydınlatma Metni'ni okudum. Zorunlu.")}>
            <T v="footnote" style={{ color: colors.text }}>
              {isEN ? 'I have read and accept the ' : null}
              <LegalLink slug="kullanim-kosullari">{t('Kullanım Koşulları')}</LegalLink>{t('’nı okudum, kabul ediyorum.')}{' '}
              <LegalLink slug="kvkk-aydinlatma-metni">{t('KVKK Aydınlatma Metni')}</LegalLink>{t('’ni ve')}{' '}
              <LegalLink slug="gizlilik-politikasi">{t('Gizlilik Politikası')}</LegalLink>{t('’nı okudum. (Zorunlu, en az 13 yaşındayım.)')}
            </T>
          </Checkbox>
          <Checkbox value={marketing} onChange={setMarketing} accessibilityLabel={t('Kampanya bildirimleri almak istiyorum. İsteğe bağlı.')}>
            <T v="footnote" style={{ color: colors.text }}>
              {isEN ? 'I’d like to receive campaign and offer notifications under the ' : null}
              <LegalLink slug="acik-riza-metni">{t('Açık Rıza Metni')}</LegalLink>{t(' kapsamında kampanya ve fırsat bildirimleri almak istiyorum. (İsteğe bağlı)')}
            </T>
          </Checkbox>
        </View>

        <ErrorNote>{error}</ErrorNote>
        <Button title={t('Devam et')} onPress={submit} loading={busy} style={styles.primary} />
        <Button title={t('Vazgeç ve çıkış yap')} variant="tertiary" onPress={cancel} disabled={busy} style={{ marginTop: space.sm }} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', maxWidth: 480, alignSelf: 'center', paddingTop: space.md },
  brandRow: { marginBottom: space.xl, paddingTop: space.md },
  lead: { color: colors.textSecondary, marginTop: space.xs, marginBottom: space.lg },
  row: { flexDirection: 'row', gap: space.sm },
  field: { marginTop: space.md },
  checks: { marginTop: space.lg, gap: space.sm },
  primary: { marginTop: space.lg },
});
