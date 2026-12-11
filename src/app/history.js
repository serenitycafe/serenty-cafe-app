import { useMemo, useState } from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { colors, fonts, radius, space } from '../theme';
import { syncUser, useSession } from '../lib/session';
import { capTr, fillItem, getLoyaltyItem, useLoyaltyItem } from '../lib/loyaltyItem';
import { useApp } from '../state/AppState';
import { EmptyState, Icon, Screen, ScreenHeader, SegmentedControl, Skeleton, T } from '../components/ui';

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const ABBR = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];

const clean = (s = '') => s.replace(/[\p{Extended_Pictographic}️‍]/gu, '').trim();

// Satır tipine göre ikon / renk / varsayılan etiket (sunucu: loyalty_events.kind → AppState history type)
const VALUE = {
  earn: { label: 'Yaprak', icon: 'leaf', color: colors.accentText },
  invite: { label: 'Davet', icon: 'user-plus', color: colors.accentText },
  welcome: { label: 'Hoş geldin', icon: 'sprout', color: colors.accentText },
  redeem: { label: 'Ücretsiz', icon: 'coffee', color: colors.primary },
  full: { label: '+1 {urun}', icon: 'gift', color: colors.primary },
  gift: { label: 'Hediye', icon: 'hand-heart', color: colors.primary },
  giftIn: { label: 'Hediye', icon: 'gift', color: colors.primary },
  game: { label: 'Ödül', icon: 'trophy', color: colors.primary },
  wheel: { label: 'Kupon', icon: 'ticket-percent', color: colors.accentText },
  coupon: { label: 'İndirim', icon: 'ticket-percent', color: colors.primary },
  admin: { label: 'Düzeltme', icon: 'pen-line', color: colors.textSecondary },
};
const EARNED = ['earn', 'invite', 'welcome', 'full', 'giftIn', 'game', 'wheel'];
const USED = ['redeem', 'gift', 'coupon'];

function valueLabel(item, v, product = getLoyaltyItem()) {
  if (item.stamps) return `${item.stamps > 0 ? '+' : ''}${item.stamps} yaprak`;
  if (item.rewards) return item.rewards > 0 ? `+${item.rewards} ${product.name}` : item.type === 'redeem' ? 'Ücretsiz' : `${item.rewards} ${product.name}`;
  return fillItem(v.label, product);
}

function Row({ item, last }) {
  const v = VALUE[item.type] || VALUE.admin;
  const product = useLoyaltyItem();
  const day = item.date.getDate();
  const mon = ABBR[item.date.getMonth()];
  const time = item.date.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  const sub = [fillItem(item.sub, product), time].filter(Boolean).join(' · ');
  const title = clean(fillItem(item.title, product));
  const label = valueLabel(item, v, product);
  return (
    <View>
      <View style={styles.row} accessible accessibilityLabel={`${day} ${MONTHS[item.date.getMonth()]}. ${title}. ${sub}. ${label}`}>
        <View style={styles.date}>
          <T v="headline" style={styles.day}>{day}</T>
          <T v="caption" style={styles.mon}>{mon}</T>
        </View>
        <View style={styles.body}>
          <T v="callout" numberOfLines={1} style={styles.title}>{title}</T>
          <T v="footnote" numberOfLines={1}>{sub}</T>
        </View>
        <View style={styles.value}>
          <Icon name={v.icon} size={14} color={v.color} strokeWidth={2} />
          <T v="subhead" style={{ color: v.color }}>{label}</T>
        </View>
      </View>
      {!last ? <View style={styles.sep} /> : null}
    </View>
  );
}

function Loading() {
  return (
    <View style={[styles.list, { marginTop: space.xl }]}>
      {[0, 1, 2, 3, 4].map((i) => (
        <View key={i} style={styles.row}>
          <Skeleton width={40} height={40} radius={radius.sm} />
          <View style={{ flex: 1, gap: space.xs }}>
            <Skeleton width="55%" height={14} />
            <Skeleton width="35%" height={12} />
          </View>
          <Skeleton width={64} height={14} />
        </View>
      ))}
    </View>
  );
}

export default function History() {
  const { history, totalCoffees, rewardsRedeemed, synced } = useApp();
  const product = useLoyaltyItem();
  const syncing = useSession((x) => x.syncing);
  const loading = !synced && syncing && history.length === 0;
  const [filter, setFilter] = useState('all');
  const [refreshing, setRefreshing] = useState(false);

  const items = useMemo(
    () =>
      history
        .map((h) => ({ ...h, date: new Date(h.at) }))
        .filter((h) => !Number.isNaN(h.date.getTime()))
        .sort((a, b) => b.date - a.date),
    [history],
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await syncUser({ force: true, quiet: true });
    setRefreshing(false);
  };

  const now = new Date();
  const thisMonth = items.filter((i) => i.date.getMonth() === now.getMonth() && i.date.getFullYear() === now.getFullYear());
  const monthLeaves = thisMonth.reduce((n, i) => n + Math.max(0, i.stamps || 0), 0);
  const used = rewardsRedeemed;

  const shown = items.filter((i) => (filter === 'all' ? true : filter === 'earned' ? EARNED.includes(i.type) : USED.includes(i.type)));
  const sections = [];
  shown.forEach((i) => {
    const key = `${MONTHS[i.date.getMonth()]} ${i.date.getFullYear()}`;
    const s = sections[sections.length - 1];
    if (s && s.key === key) s.items.push(i);
    else sections.push({ key, items: [i] });
  });

  return (
    <Screen title={`${capTr(product.name)} geçmişi`} kicker="Ziyaretlerin" header={<ScreenHeader title={`${capTr(product.name)} geçmişi`} />} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}>
      {loading ? (
        <>
          <Skeleton width="80%" height={16} style={{ marginTop: space.xs }} />
          <Loading />
        </>
      ) : items.length === 0 ? (
        <EmptyState
          icon="coffee"
          title={`Henüz ${product.name} geçmişin yok`}
          body={`İlk siparişinde kasadaki QR'ı okut; her ${product.name} burada bir satır olarak görünecek.`}
          action="Menüye göz at"
          onAction={() => router.push('/(tabs)/menu')}
          style={{ marginTop: space.huge }}
        />
      ) : (
        <>
          <T v="callout" style={styles.summary} accessibilityRole="summary">
            Toplam <T v="callout" style={styles.strong}>{totalCoffees} {product.name}</T> · bu ay <T v="callout" style={styles.strong}>{monthLeaves} yaprak</T> · <T v="callout" style={styles.strong}>{used} ücretsiz</T> kullanıldı
          </T>

          <SegmentedControl
            value={filter}
            onChange={setFilter}
            style={styles.seg}
            options={[
              { value: 'all', label: 'Tümü' },
              { value: 'earned', label: 'Kazanılan' },
              { value: 'used', label: 'Kullanılan' },
            ]}
          />

          {sections.length === 0 ? (
            <EmptyState icon="inbox" title="Bu filtrede kayıt yok" body="Diğer sekmelere göz atabilirsin." style={{ marginTop: space.xl }} />
          ) : (
            sections.map((s) => (
              <View key={s.key} style={styles.section}>
                <T v="overline" accessibilityRole="header" style={styles.sectionTitle}>{s.key}</T>
                <View style={styles.list}>
                  {s.items.map((i, idx) => (
                    <Row key={i.id} item={i} last={idx === s.items.length - 1} />
                  ))}
                </View>
              </View>
            ))
          )}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  summary: { color: colors.textSecondary, marginTop: space.xs },
  strong: { fontFamily: fonts.bold, color: colors.text },
  seg: { marginTop: space.lg },
  section: { marginTop: space.xl },
  sectionTitle: { marginBottom: space.xs, marginLeft: space.xxs },
  list: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm, minHeight: 64 },
  date: { width: 40, minHeight: 40, borderRadius: radius.sm, backgroundColor: colors.surfaceMuted, alignItems: 'center', justifyContent: 'center', paddingVertical: space.xxs },
  day: { lineHeight: 20, color: colors.textStrong },
  mon: { lineHeight: 14, textTransform: 'uppercase', letterSpacing: 0.4 },
  body: { flex: 1 },
  title: { fontFamily: fonts.semibold },
  value: { flexDirection: 'row', alignItems: 'center', gap: space.xxs },
  sep: { height: StyleSheet.hairlineWidth * 2, backgroundColor: colors.hairline, marginLeft: space.md + 40 + space.sm },
});
