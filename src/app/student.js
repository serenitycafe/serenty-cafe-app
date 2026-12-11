import { useEffect, useState } from 'react';
import { Image, RefreshControl, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { colors, fonts, radius, space } from '../theme';
import { errorMessage } from '../lib/api';
import { toast } from '../lib/toast';
import { useCatalog } from '../state/catalog';
import { MAX_DOC_BYTES, refreshLevel, uploadStudentDocument, useLevel, withdrawStudentDocument } from '../state/level';
import { Button, Icon, IconBadge, Screen, ScreenHeader, SectionHeader, Skeleton, SkeletonGroup, SkeletonText, T, haptic } from '../components/ui';
import { confirm } from '../lib/confirm';
import { LOCALE, t } from '../i18n';

// Öğrenci doğrulama (Koordinat'tan): kullanıcı öğrenci belgesini (fotoğraf ya da e-Devlet PDF'i)
// yükler, panelde "Öğrenci Doğrulama" sayfasında incelenir. Onayda hesap öğrenci olarak işaretlenir ve
// (tanımlıysa) öğrenci seviyesi + indirimi verilir. Belge her iki kararda da sunucudan kalıcı silinir.

const fmtDate = (iso) => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString(LOCALE, { day: 'numeric', month: 'long', year: 'numeric' }) : '';
};

// Bitişe bu kadar gün kala güncel belgeyle yenileme açılır (sunucu: student-verification RENEW_DAYS).
const RENEW_DAYS = 30;
const daysLeft = (until) => {
  if (!until) return null;
  const end = new Date(`${until}T23:59:59+03:00`).getTime();
  return Number.isFinite(end) ? Math.ceil((end - Date.now()) / 86400000) : null;
};

const STEPS = [
  { title: t('Belgeni yükle'), body: t('Güncel öğrenci belgeni fotoğrafla ya da e-Devlet PDF’ini seç. Adın ve okulun okunur olsun.') },
  { title: t('Ekibimiz incelesin'), body: t('Belgen genellikle 1 iş günü içinde incelenir; sonucu bildirimle haber veririz.') },
  { title: t('Öğrenci ayrıcalığın başlasın'), body: t('Onaylanınca kasada QR okuttuğunda öğrenci indirimin otomatik görünür.') },
];

export default function Student() {
  const level = useLevel();
  const { tiers } = useCatalog();
  const studentTier = tiers.find((tr) => tr.student) || null;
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
  // Sunucudan durum gelene kadar iskelet (ağ yoksa en geç 6 sn sonra form gösterilir).
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const tm = setTimeout(() => setWaited(true), 6000);
    return () => clearTimeout(tm);
  }, []);
  const levelReady = level.loaded || waited;

  const pickImage = async (camera) => {
    try {
      if (camera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          toast.error(t('Kamera izni gerekli'), t('Ayarlar’dan Serenity Cafe için kamerayı açabilirsin.'));
          return;
        }
      }
      const opts = { mediaTypes: ['images'], quality: 0.8, allowsEditing: false, exif: false };
      const r = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
      if (r.canceled || !r.assets?.[0]) return;
      const a = r.assets[0];
      if (a.fileSize && a.fileSize > MAX_DOC_BYTES) {
        toast.error(t('Dosya çok büyük'), t('Belge en fazla 8 MB olabilir.'));
        return;
      }
      setFile({ uri: a.uri, mimeType: a.mimeType || 'image/jpeg', size: a.fileSize, name: a.fileName || 'belge.jpg', isPdf: false });
    } catch (e) {
      toast.error(t('Görsel seçilemedi'), errorMessage(e));
    }
  };

  const pickPdf = async () => {
    try {
      const r = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true, multiple: false });
      if (r.canceled || !r.assets?.[0]) return;
      const a = r.assets[0];
      if (a.size && a.size > MAX_DOC_BYTES) {
        toast.error(t('Dosya çok büyük'), t('Belge en fazla 8 MB olabilir.'));
        return;
      }
      setFile({ uri: a.uri, mimeType: 'application/pdf', size: a.size, name: a.name || 'belge.pdf', isPdf: true });
    } catch (e) {
      toast.error(t('Dosya seçilemedi'), errorMessage(e));
    }
  };

  const send = async () => {
    if (!file || busy) return;
    setBusy(true);
    try {
      await uploadStudentDocument(file);
      haptic('success');
      setFile(null);
      toast.success(t('Belgen gönderildi'), t('İnceleme sonucunu bildirimle haber vereceğiz.'));
    } catch (e) {
      haptic('error');
      toast.error(t('Belge gönderilemedi'), errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const withdraw = async () => {
    const ok = await confirm({
      title: t('Başvuru geri çekilsin mi?'),
      message: t('Belgen sunucumuzdan silinir. Dilediğin zaman yeniden yükleyebilirsin.'),
      confirmText: t('Geri çek'),
      destructive: true,
      icon: 'file-text',
    });
    if (!ok) return;
    setBusy(true);
    try {
      await withdrawStudentDocument();
      toast.success(t('Başvurun geri çekildi'), t('Belgen silindi.'));
    } catch (e) {
      toast.error(t('Geri çekilemedi'), errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await refreshLevel();
    setRefreshing(false);
  };

  const lead = studentTier
    ? studentTier.discount > 0
      ? t('Öğrenci belgeni doğrula; {tier} seviyesi ve her siparişte %{n} indirim hesabına tanımlansın.', { tier: studentTier.name, n: studentTier.discount })
      : t('Öğrenci belgeni doğrula; {tier} seviyesi hesabına tanımlansın.', { tier: studentTier.name })
    : t('Öğrenci belgeni doğrula; öğrenci ayrıcalıkları hesabına tanımlansın.');

  // ---- Durum kartı
  let status;
  if (level.isStudent && pending) {
    status = {
      icon: 'clock',
      tone: 'wait',
      title: t('Yenileme belgen inceleniyor'),
      body: `${t('{date} tarihinde gönderdin.', { date: fmtDate(v.created_at) })} ${level.studentUntil ? t('Mevcut indirimin {date} tarihine kadar sürüyor.', { date: fmtDate(level.studentUntil) }) : ''}`.trim(),
    };
  } else if (level.isStudent) {
    status = {
      icon: 'badge-check',
      tone: 'ok',
      title: t('Öğrenci olarak doğrulandın'),
      body: [
        level.studentVerifiedAt ? t('{date} tarihinde onaylandı.', { date: fmtDate(level.studentVerifiedAt) }) : null,
        level.studentUntil ? t('İndirimin {date} tarihine kadar geçerli.', { date: fmtDate(level.studentUntil) }) : null,
        renew && !pending ? t('Süren dolmak üzere; öğrenciliğin sürüyorsa güncel belgeni yükleyerek uzat.') : null,
        level.discount > 0 ? t('Kasada QR okuttuğunda %{n} indirimin otomatik görünür.', { n: level.discount }) : null,
      ].filter(Boolean).join(' '),
    };
  } else if (pending) {
    status = {
      icon: 'clock',
      tone: 'wait',
      title: t('Belgen inceleniyor'),
      body: t('{date} tarihinde gönderdin. Sonucu bildirimle haber vereceğiz.', { date: fmtDate(v.created_at) }),
    };
  } else if (rejected) {
    status = {
      icon: 'circle-x',
      tone: 'bad',
      title: t('Belgen onaylanmadı'),
      body: `${v.reject_reason ? `${t('Sebep: {reason}.', { reason: v.reject_reason })} ` : ''}${t('Belgen sunucumuzdan silindi; güncel bir belgeyle yeniden başvurabilirsin.')}`,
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
      header={<ScreenHeader title={t('Öğrenci doğrulama')} />}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
    >
      <T v="title" accessibilityRole="header" style={styles.title}>{t('Öğrenci misin?')}</T>
      <T v="callout" style={styles.lead}>
        {lead}
      </T>

      {!levelReady ? (
        <SkeletonGroup style={{ marginTop: space.lg, gap: space.md }}>
          <Skeleton height={84} radius={radius.lg} />
          <Skeleton width="45%" height={18} style={{ marginTop: space.md }} />
          <SkeletonText lines={2} />
          <Skeleton height={54} radius={14} style={{ marginTop: space.sm }} />
        </SkeletonGroup>
      ) : (
      <>

      {status ? (
        <View style={[styles.status, { backgroundColor: tone[status.tone].bg }]} accessible accessibilityLabel={`${status.title}. ${status.body}`}>
          <Icon name={status.icon} size={24} color={tone[status.tone].fg} strokeWidth={2} />
          <View style={{ flex: 1 }}>
            <T v="headline" style={{ color: tone[status.tone].fg }}>{status.title}</T>
            {status.body ? <T v="footnote" style={styles.statusBody}>{status.body}</T> : null}
          </View>
        </View>
      ) : null}

      {pending ? <Button title={t('Başvuruyu geri çek')} variant="danger" icon="trash-2" onPress={withdraw} loading={busy} style={styles.gap} /> : null}

      {rejected ? (
        <Button
          title={t('İşletmeyle iletişime geç')}
          variant="secondary"
          icon="message-circle"
          onPress={() => router.push({ pathname: '/feedback', params: { topic: 'Öğrenci Doğrulama' } })}
          style={styles.gap}
        />
      ) : null}

      {canUpload ? (
        <>
          <SectionHeader title={renew ? t('Güncel belgeni yükle') : rejected ? t('Yeni belge yükle') : t('Belgeni yükle')} style={styles.section} />
          {file ? (
            <View style={styles.preview}>
              {file.isPdf ? (
                <View style={styles.pdf}>
                  <IconBadge name="file-text" size={56} />
                  <T v="callout" numberOfLines={2} style={styles.strong}>{file.name}</T>
                </View>
              ) : (
                <Image source={{ uri: file.uri }} style={styles.image} resizeMode="cover" accessibilityLabel={t('Seçilen belge fotoğrafı')} />
              )}
              <View style={styles.row}>
                <Button title={t('Değiştir')} variant="secondary" small onPress={() => setFile(null)} disabled={busy} style={{ flex: 1 }} />
                <Button title={t('Gönder')} icon="send" small onPress={send} loading={busy} style={{ flex: 1 }} />
              </View>
            </View>
          ) : (
            <View style={styles.pickers}>
              <Button title={t('Fotoğraf çek')} icon="camera" onPress={() => pickImage(true)} />
              <View style={styles.row}>
                <Button title={t('Galeriden seç')} variant="secondary" icon="layout-grid" small onPress={() => pickImage(false)} style={{ flex: 1 }} />
                <Button title={t('PDF seç')} variant="secondary" icon="file-text" small onPress={pickPdf} style={{ flex: 1 }} />
              </View>
            </View>
          )}
          <View style={styles.note}>
            <Icon name="shield-check" size={18} color={colors.textSecondary} />
            <T v="footnote" style={{ flex: 1 }}>
              {t('Belgen yalnız ekibimizin incelemesi için gizli olarak saklanır; onay ya da red kararı verildiği anda sunucumuzdan kalıcı olarak silinir. En fazla 8 MB.')}
            </T>
          </View>
        </>
      ) : null}

      {!level.isStudent ? (
        <>
          <SectionHeader title={t('Nasıl çalışır?')} style={styles.section} />
          <View accessibilityRole="list">
            {STEPS.map((s, i) => (
              <View key={s.title} style={styles.step} accessible accessibilityLabel={`${t('Adım {n}', { n: i + 1 })}: ${s.title}. ${s.body}`}>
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
      </>
      )}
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
