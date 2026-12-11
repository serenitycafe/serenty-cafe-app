import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import { ErrorNote, isoToTr, maskDate, trToIso } from '../components/AuthParts';
import { Button, Screen, ScreenHeader, T, TextField, haptic } from '../components/ui';
import { errorMessage } from '../lib/api';
import { toast } from '../lib/toast';
import { updateProfile, useApp } from '../state/AppState';
import { colors, space } from '../theme';

const PHONE_RE = /^\+?[0-9 ]{10,16}$/;

/** Profil düzenleme: ad, soyad, telefon (isteğe bağlı), doğum tarihi. E-posta değiştirilemez. */
export default function EditProfile() {
  const { user } = useApp();
  const [first, setFirst] = useState(user.firstName);
  const [last, setLast] = useState(user.lastName);
  const [phone, setPhone] = useState(user.phone);
  const [birth, setBirth] = useState(isoToTr(user.birthDate));
  // Doğum tarihi bir kez girilince değiştirilemez (doğum günü ikramı suistimal koruması; sunucu da kilitler).
  const birthLocked = !!user.birthDate;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const phoneNorm = phone.replace(/[^\d+ ]/g, '').trim();
  const birthIso = trToIso(birth);
  const nameError = first.trim().length < 2 ? 'Adını en az 2 harf olacak şekilde yaz.' : '';
  const phoneError = phoneNorm && !PHONE_RE.test(phoneNorm) ? 'Geçerli bir telefon numarası gir (ör. 0532 123 45 67).' : '';
  const birthError = birth && !birthIso ? 'GG.AA.YYYY biçiminde geçerli bir tarih gir (en az 13 yaş).' : '';

  const submit = async () => {
    if (nameError || phoneError || birthError) {
      haptic('error');
      setError('Lütfen işaretli alanları kontrol et.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await updateProfile({
        first_name: first.trim().slice(0, 40),
        last_name: last.trim().slice(0, 40) || null,
        phone: phoneNorm || null,
        ...(birthLocked ? null : { birth_date: birthIso || null }),
      });
      haptic('success');
      toast.success('Kaydedildi', 'Profil bilgilerin güncellendi.');
      if (router.canGoBack()) router.back();
    } catch (e) {
      haptic('error');
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen keyboard title="Profil bilgileri" kicker="Seni tanıyalım" header={<ScreenHeader title="Profil bilgileri" />} footer={<Button title="Kaydet" onPress={submit} loading={busy} />}>
      <View style={styles.row}>
        <TextField label="Ad" value={first} onChangeText={setFirst} autoComplete="given-name" textContentType="givenName" maxLength={40} error={first ? nameError : ''} style={{ flex: 1 }} />
        <TextField label="Soyad" value={last} onChangeText={setLast} autoComplete="family-name" textContentType="familyName" maxLength={40} style={{ flex: 1 }} />
      </View>
      <TextField label="E-posta" icon="mail" value={user.email} editable={false} helper="E-posta adresin giriş için kullanılır ve buradan değiştirilemez." style={styles.field} inputStyle={{ color: colors.textSecondary }} />
      <TextField
        label="Telefon (isteğe bağlı)"
        icon="phone"
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        maxLength={16}
        placeholder="0532 123 45 67"
        error={phoneError}
        helper="Görüşlerine telefonla dönüş istediğinde kullanılır."
        style={styles.field}
      />
      <TextField
        label="Doğum tarihi (isteğe bağlı)"
        icon="cake"
        value={birth}
        onChangeText={(t) => setBirth(maskDate(t))}
        editable={!birthLocked}
        inputStyle={birthLocked ? { color: colors.textSecondary } : undefined}
        placeholder="GG.AA.YYYY"
        keyboardType="number-pad"
        maxLength={10}
        error={birthError}
        helper={birthLocked ? 'Doğum tarihin kayıtlı; değiştirmek için kasada bize ulaş.' : 'Doğum gününde sana küçük bir sürprizimiz olacak. Kaydettikten sonra değiştirilemez.'}
        style={styles.field}
      />
      <ErrorNote>{error}</ErrorNote>
      <T v="footnote" style={styles.note}>
        Üye numaran: {user.memberCode || '—'}
      </T>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.sm, marginTop: space.sm },
  field: { marginTop: space.md },
  note: { marginTop: space.lg, textAlign: 'center' },
});
