// Şu an mekânda: son N dakikada kasada QR okutan müşteriler (Koordinat'taki "aktif" listesinin uyarlaması).
// Gizlilik: adlar SUNUCUDA maskelenir ("Ayşe Yılmaz" → A*** Y*****), istemciye ad/soyad hiç gelmez;
// konum kullanılmaz. Kendi satırın "SEN" rozetiyle işaretli.
// Hata ≠ boş: liste alınamazsa "kimse yok" yazılmaz, tekrar dene gösterilir; başarısız yenilemede eldeki liste korunur.
import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius, space } from '../theme';
import { fetchPresenceList, refreshPresence, usePresence } from '../lib/presence';
import { useLoyaltyItem } from '../lib/loyaltyItem';
import { EmptyState, Icon, PressableScale, Screen, ScreenHeader, Skeleton, T } from '../components/ui';
import { LOCALE, t } from '../i18n';

const POLL_MS = 60_000;

function sinceLabel(iso, itemName) {
  if (!iso) return '';
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return t('az önce {item} aldı', { item: itemName });
  if (mins < 60) return t('{m} dk önce {item} aldı', { m: mins, item: itemName });
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? t('{h} sa {m} dk önce {item} aldı', { h, m, item: itemName }) : t('{h} sa önce {item} aldı', { h, item: itemName });
}

function PersonRow({ row, itemName }) {
  const label = row.is_me ? t('Sen') : row.initials || t('Bir müdavim');
  const letter = String(row.initials || '').charAt(0).toLocaleUpperCase(LOCALE) || '·';
  return (
    <View style={[styles.row, row.is_me && styles.rowMe]} accessible accessibilityLabel={`${label}, ${sinceLabel(row.last_seen_at, itemName)}`}>
      <View style={[styles.avatar, row.is_me && styles.avatarMe]}>
        {row.is_me ? <Icon name="user" size={20} color={colors.textOnPrimary} /> : <Text maxFontSizeMultiplier={1} style={styles.avatarText}>{letter}</Text>}
      </View>
      <View style={{ flex: 1, marginLeft: space.sm }}>
        <Text maxFontSizeMultiplier={1.3} style={styles.name}>{label}</Text>
        <Text maxFontSizeMultiplier={1.3} style={styles.since}>{sinceLabel(row.last_seen_at, itemName)}</Text>
      </View>
      {row.is_me ? (
        <View style={styles.me}>
          <Text maxFontSizeMultiplier={1.2} style={styles.meText}>{t('SEN')}</Text>
        </View>
      ) : null}
    </View>
  );
}

export default function Presence() {
  const item = useLoyaltyItem();
  const { people, active, expiresAt, windowMinutes } = usePresence();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    () =>
      fetchPresenceList()
        .then((r) => {
          setRows(r);
          setError(false);
        })
        .catch(() => setError(true)),
    [],
  );

  useEffect(() => {
    load();
    const id = setInterval(load, POLL_MS);
    return () => clearInterval(id);
  }, [load]);

  const onRefresh = () => {
    setRefreshing(true);
    Promise.all([load(), refreshPresence()]).finally(() => setRefreshing(false));
  };
  const retry = () => {
    setRows((prev) => (prev && prev.length ? prev : null));
    setError(false);
    load();
  };

  const count = rows ? rows.length : people;
  const until = active && expiresAt ? new Date(expiresAt).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' }) : null;
  const hours = windowMinutes ? (windowMinutes % 60 === 0 ? t('{n} saat', { n: windowMinutes / 60 }) : t('{n} dakika', { n: windowMinutes })) : t('2 saat');

  return (
    <Screen header={<ScreenHeader title={t('Şu an mekânda')} close />} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}>
      {until ? (
        <View style={styles.banner}>
          <View style={styles.dot} />
          <T v="footnote" style={{ flex: 1, color: colors.textStrong }}>
            {t("Mekândasın · listede {time}'e kadar görünürsün", { time: until })}
          </T>
        </View>
      ) : null}

      {error && !(rows && rows.length) ? (
        <View style={styles.errorBox}>
          <T v="footnote" style={{ flex: 1 }}>{t('Liste şu an yüklenemedi.')}</T>
          <PressableScale onPress={retry} accessibilityLabel={t('Tekrar dene')} hitSlop={8}>
            <Text style={styles.retry}>{t('Tekrar dene')}</Text>
          </PressableScale>
        </View>
      ) : rows === null ? (
        <View accessibilityLabel={t('Liste yükleniyor')} style={{ marginTop: space.md }}>
          <Skeleton width={120} height={12} style={{ marginBottom: space.sm }} />
          {[0, 1, 2].map((i) => (
            <View key={i} style={styles.row}>
              <Skeleton width={46} height={46} radius={23} />
              <View style={{ flex: 1, marginLeft: space.sm }}>
                <Skeleton width={i === 1 ? '40%' : '55%'} height={14} />
                <Skeleton width="30%" height={11} style={{ marginTop: 7 }} />
              </View>
            </View>
          ))}
        </View>
      ) : rows.length === 0 ? (
        <EmptyState icon="users" title={t('Şu an mekânda kimse yok')} body={t("{item} alıp kasada QR'ı okuttuğunda burada görünürsün.", { item: item.name })} />
      ) : (
        <View style={{ marginTop: space.md }}>
          <Text maxFontSizeMultiplier={1.3} style={styles.count}>{t('ŞU AN MEKÂNDA · {n} KİŞİ', { n: count })}</Text>
          {error ? (
            <View style={[styles.errorBox, { marginBottom: space.sm }]}>
              <T v="footnote" style={{ flex: 1 }}>{t('Liste şu an yenilenemedi.')}</T>
              <PressableScale onPress={retry} accessibilityLabel={t('Tekrar dene')} hitSlop={8}>
                <Text style={styles.retry}>{t('Tekrar dene')}</Text>
              </PressableScale>
            </View>
          ) : null}
          {rows.map((r, i) => (
            <PersonRow key={`${r.initials || 'anon'}-${i}`} row={r} itemName={item.name} />
          ))}
        </View>
      )}

      <T v="caption" style={styles.note}>
        {t('Son {window} içinde kasada QR okutanlar görünür. İsimler maskelenir; konum bilgisi kullanılmaz.', { window: hours })}
      </T>
    </Screen>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.md, paddingVertical: space.sm, paddingHorizontal: space.md, borderRadius: radius.lg, backgroundColor: colors.primarySoft },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#22C55E' },
  count: { fontFamily: fonts.extrabold, fontSize: 12, letterSpacing: 0.4, color: colors.textSecondary, marginBottom: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, paddingHorizontal: 12, borderRadius: radius.lg, marginBottom: space.xs, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.hairline },
  rowMe: { backgroundColor: colors.primarySoft, borderColor: colors.primary, borderWidth: 1.5 },
  avatar: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.tintGoldBg },
  avatarMe: { backgroundColor: colors.primary },
  avatarText: { fontFamily: fonts.bold, fontSize: 18, color: colors.textStrong },
  name: { fontFamily: fonts.extrabold, fontSize: 15, color: colors.textStrong },
  since: { fontFamily: fonts.regular, fontSize: 12, color: colors.textSecondary, marginTop: 1 },
  me: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: colors.primary },
  meText: { fontFamily: fonts.extrabold, fontSize: 10.5, color: colors.textOnPrimary },
  errorBox: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.md, paddingVertical: 10, paddingHorizontal: 12, borderRadius: radius.lg, backgroundColor: colors.tintGoldBg },
  retry: { fontFamily: fonts.extrabold, fontSize: 13, color: colors.primary },
  note: { textAlign: 'center', marginTop: space.lg },
});
