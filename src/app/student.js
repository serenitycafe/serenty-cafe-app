import { useEffect, useState } from 'react';
import { Alert, Image, RefreshControl, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { colors, fonts, radius, space } from '../theme';
import { errorMessage } from '../lib/api';
import { toast } from '../lib/toast';
import { useCatalog } from '../state/catalog';
import { MAX_DOC_BYTES, refreshLevel, uploadStudentDocument, useLevel, withdrawStudentDocument } from '../state/level';
import { Button, Icon, IconBadge, Screen, ScreenHeader, SectionHeader, T, haptic } from '../components/ui';

// Öğrenci doğrulama (Koordinat'tan): kullanıcı öğrenci belgesini (fotoğraf ya da e-Devlet PDF'i)
// yükler, panelde "Öğrenci Doğrulama" sayfasında incelenir. Onayda hesap öğrenci olarak işaretlenir ve
// (tanımlıysa) öğrenci seviyesi + indirimi verilir. Belge her iki kararda da sunucudan kalıcı silinir.

const fmtDate = (iso) => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
};

// Bitişe bu kadar gün kala güncel belgeyle yenileme açılır (sunucu: student-verification RENEW_DAYS).
const RENEW_DAYS = 30;
const daysLeft = (until) => {
  if (!until) return null;
  const end = new Date(`${until}T23:59:59+03:00`).getTime();
  return Number.isFinite(end) ? Math.ceil((end - Date.now()) / 86400000) : null;
};

const STEPS = [
  { title: 'Belgeni yükle', body: 'Güncel öğrenci belgeni fotoğrafla ya da e-Devlet PDF’ini seç. Adın ve okulun okunur olsun.' },
  { title: 'Ekibimiz incelesin', body: 'Belgen genellikle 1 iş günü içinde incelenir; sonucu bildirimle haber veririz.' },
  { title: 'Öğrenci ayrıcalığın başlasın', body: 'Onaylanınca kasada QR okuttuğunda öğrenci indirimin otomatik görünür.' },
];

export default function Student() {
  const level = useLevel();
  const { tiers } = useCatalog();
  const studentTier = tiers.find((t) => t.student) || null;
  const v = level.verification;
  const pending = v?.status === 'pending';
  const rejected = !level.isStudent && v?.status === 'rejected';
  const left = level.isStudent ? daysLeft(level.studentUntil) : null;
  const renew = left != null && left <= RENEW_DAYS;
  const [file, setFile] = useState(null); // { uri, mimeType, size, name, isPdf }
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    refreshLevel();
  }, []);

  const pickImage = async (camera) => {
    try {
      if (camera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          toast.error('Kamera izni gerekli', 'Ayarlar’dan Serenity Cafe için kamerayı açabilirsin.');
          return;
        }
      }
      const opts = { mediaTypes: ['images'], quality: 0.8, allowsEditing: false, exif: false };
      const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
      if (r.canceled || !r.assets?.[0]) return;
      const a = r.assets[0];
      if (a.fileSize && a.fileSize > MAX_DOC_BYTES) {
        toast.error('Dosya çok büyük', 'Belge en fazla 8 MB olabilir.');
        return;
      }
      setFile({ uri: a.uri, mimeType: a.mimeType || 'image/jpeg', size: a.fileSize, name: a.fileName || 'belge.jpg', isPdf: false });
    } catch (e) {
      toast.error('Görsel seçilemedi', errorMessage(e));
    }
  };

  const pickPdf = async () => {
    try {
      const r = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true, multiple: false });
      if (r.canceled || !r.assets?.[0]) return;
      const a = r.assets[0];
      if (a.size && a.size > MAX_DOC_BYTES) {
        toast.error('Dosya çok büyük', 'Belge en fazla 8 MB olabilir.');
        return;
      }
      setFile({ uri: a.uri, mimeType: 'application/pdf', size: a.size, name: a.name || 'belge.pdf', isPdf: true });
    } catch (e) {
      toast.error('Dosya seçilemedi', errorMessage(e));
    }
  };

  const send = async () => {
    if (!file || busy) return;
    setBusy(true);
    try {
      await uploadStudentDocument(file);
      haptic('success');
      setFile(null);
      toast.success('Belgen gönderildi', 'İnceleme sonucunu bildirimle haber vereceğiz.');
    } catch (e) {
      haptic('error');
      toast.error('Belge gönderilemedi', errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const withdraw = () => {
    Alert.alert('Başvuru geri çekilsin mi?', 'Belgen sunucumuzdan silinir. Dilediğin zaman yeniden yükleyebilirsin.', [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Geri çek',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            await withdrawStudentDocument();
            toast.success('Başvurun geri çekildi', 'Belgen silindi.');
          } catch (e) {
            toast.error('Geri çekilemedi', errorMessage(e));
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await refreshLevel();
    setRefreshing(false);
  };

  const perk = studentTier
    ? `${studentTier.name} seviyesi${studentTier.discount > 0 ? ` ve her siparişte %${studentTier.discount} indirim` : ''}`
    : 'öğrenci ayrıcalıkları';

  // ---- Durum kartı
  let status;
  if (level.isStudent && pending) {
    status = {
      icon: 'clock',
      tone: 'wait',
      title: 'Yenileme belgen inceleniyor',
      body: `${fmtDate(v.created_at)} tarihinde gönderdin. ${level.studentUntil ? `Mevcut indirimin ${fmtDate(level.studentUntil)} tarihine kadar sürüyor.` : ''}`.trim(),
    };
  } else if (level.isStudent) {
    status = {
      icon: 'badge-check',
      tone: 'ok',
      title: 'Öğrenci olarak doğrulandın',
      body: [
        level.studentVerifiedAt ? `${fmtDate(level.studentVerifiedAt)} tarihinde onaylandı.` : null,
        level.studentUntil ? `İndirimin ${fmtDate(level.studentUntil)} tarihine kadar geçerli.` : null,
        renew && !pending ? 'Süren dolmak üzere; öğrenciliğin sürüyorsa güncel belgeni yükleyerek uzat.' : null,
        level.discount > 0 ? `Kasada QR okuttuğunda %${level.discount} indirimin otomatik görünür.` : null,
      ].filter(Boolean).join(' '),
    };
  } else if (pending) {
    status = {
      icon: 'clock',
      tone: 'wait',
      title: 'Belgen inceleniyor',
      body: `${fmtDate(v.created_at)} tarihinde gönderdin. Sonucu bildirimle haber vereceğiz.`,
    };
  } else if (rejected) {
    status = {
      icon: 'circle-x',
      tone: 'bad',
      title: 'Belgen onaylanmadı',
      body: `${v.reject_reason ? `Sebep: ${v.reject_reason}. ` : ''}Belgen sunucumuzdan silindi; güncel bir belgeyle yeniden başvurabilirsin.`,
    };
  }

  const tone = {
    ok: { bg: colors.primarySoft, fg: colors.primary },
    wait: { bg: colors.accentSoft, fg: colors.accentText },
    bad: { bg: colors.dangerSoft, fg: colors.danger },
  };

  const canUpload = (!level.isStudent || renew) && !pending;

  return (
    <Screen
      header={<ScreenHeader title="Öğrenci doğrulama" />}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
    >
      <T v="title" accessibilityRole="header" style={styles.title}>Öğrenci misin?</T>
      <T v="callout" style={styles.lead}>
        Öğrenci belgeni doğrula; {perk} hesabına tanımlansın.
      </T>

      {status ? (
        <View style={[styles.status, { backgroundColor: tone[status.tone].bg }]} accessible accessibilityLabel={`${status.title}. ${status.body}`}>
          <Icon name={status.icon} size={24} color={tone[status.tone].fg} strokeWidth={2} />
          <View style={{ flex: 1 }}>
            <T v="headline" style={{ color: tone[status.tone].fg }}>{status.title}</T>
            {status.body ? <T v="footnote" style={styles.statusBody}>{status.body}</T> : null}
          </View>
        </View>
      ) : null}

      {pending ? <Button title="Başvuruyu geri çek" variant="danger" icon="trash-2" onPress={withdraw} loading={busy} style={styles.gap} /> : null}

      {rejected ? (
        <Button
          title="İşletmeyle iletişime geç"
          variant="secondary"
          icon="message-circle"
          onPress={() => router.push({ pathname: '/feedback', params: { topic: 'Öğrenci Doğrulama' } })}
          style={styles.gap}
        />
      ) : null}

      {canUpload ? (
        <>
          <SectionHeader title={renew ? 'Güncel belgeni yükle' : rejected ? 'Yeni belge yükle' : 'Belgeni yükle'} style={styles.section} />
          {file ? (
            <View style={styles.preview}>
              {file.isPdf ? (
                <View style={styles.pdf}>
                  <IconBadge name="file-text" size={56} />
                  <T v="callout" numberOfLines={2} style={styles.strong}>{file.name}</T>
                </View>
              ) : (
                <Image source={{ uri: file.uri }} style={styles.image} resizeMode="cover" accessibilityLabel="Seçilen belge fotoğrafı" />
              )}
              <View style={styles.row}>
                <Button title="Değiştir" variant="secondary" small onPress={() => setFile(null)} disabled={busy} style={{ flex: 1 }} />
                <Button title="Gönder" icon="send" small onPress={send} loading={busy} style={{ flex: 1 }} />
              </View>
            </View>
          ) : (
            <View style={styles.pickers}>
              <Button title="Fotoğraf çek" icon="camera" onPress={() => pickImage(true)} />
              <View style={styles.row}>
                <Button title="Galeriden seç" variant="secondary" icon="layout-grid" small onPress={() => pickImage(false)} style={{ flex: 1 }} />
                <Button title="PDF seç" variant="secondary" icon="file-text" small onPress={pickPdf} style={{ flex: 1 }} />
              </View>
            </View>
          )}
          <View style={styles.note}>
            <Icon name="shield-check" size={18} color={colors.textSecondary} />
            <T v="footnote" style={{ flex: 1 }}>
              Belgen yalnız ekibimizin incelemesi için gizli olarak saklanır; onay ya da red kararı verildiği anda
              sunucumuzdan kalıcı olarak silinir. En fazla 8 MB.
            </T>
          </View>
        </>
      ) : null}

      {!level.isStudent ? (
        <>
          <SectionHeader title="Nasıl çalışır?" style={styles.section} />
          <View accessibilityRole="list">
            {STEPS.map((s, i) => (
              <View key={s.title} style={styles.step} accessible accessibilityLabel={`Adım ${i + 1}: ${s.title}. ${s.body}`}>
                <View style={styles.rail}>
                  <View style={styles.num}>
                    <T v="subhead" style={{ color: colors.primary }}>{i + 1}</T>
                  </View>
                  {i < STEPS.length - 1 ? <View style={styles.connector} /> : null}
                </View>
                <View style={[styles.stepBody, i < STEPS.length - 1 && { paddingBottom: space.lg }]}>
                  <T v="callout" style={styles.strong}>{s.title}</T>
                  <T v="footnote">{s.body}</T>
                </View>
              </View>
            ))}
          </View>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { marginTop: space.xs },
  lead: { color: colors.textSecondary, marginTop: space.xs },
  status: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, marginTop: space.xl, padding: space.md, borderRadius: radius.lg },
  statusBody: { marginTop: space.xxs, color: colors.text },
  gap: { marginTop: space.md },
  section: { marginTop: space.xxl },
  pickers: { gap: space.sm },
  row: { flexDirection: 'row', gap: space.sm },
  preview: { gap: space.sm },
  image: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.lg, backgroundColor: colors.surfaceMuted },
  pdf: { alignItems: 'center', gap: space.sm, padding: space.xl, borderRadius: radius.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.hairlineStrong, backgroundColor: colors.surface },
  note: { flexDirection: 'row', gap: space.xs, marginTop: space.md, alignItems: 'flex-start' },
  strong: { fontFamily: fonts.semibold, color: colors.textStrong },
  step: { flexDirection: 'row', gap: space.sm },
  rail: { alignItems: 'center', width: 32 },
  num: { width: 32, height: 32, borderRadius: radius.pill, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  connector: { flex: 1, width: 1, backgroundColor: colors.hairlineStrong, marginVertical: space.xxs },
  stepBody: { flex: 1, paddingTop: space.xxs },
});
