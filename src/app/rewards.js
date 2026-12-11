import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, gradients, radius, space } from '../theme';
import { formatLeft, useApp, useUserReady, useWheel } from '../state/AppState';
import { useCatalogStore } from '../state/catalog';
import { capTr, useLoyaltyItem } from '../lib/loyaltyItem';
import CouponTicket from '../components/CouponTicket';
import { Button, Icon, LaurelSprig, ListGroup, ListRow, Screen, ScreenHeader, SectionHeader, Skeleton, SkeletonGroup, T } from '../components/ui';
import { isEN, t, tp } from '../i18n';

const MONTHS = isEN
  ? ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
  : ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const birthdayText = (iso) => {
  const m = /^\d{4}-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? `${Number(m[2])} ${MONTHS[Number(m[1]) - 1]}` : null;
};

function LeafRow({ stamps, n }) {
  return (
    <View style={styles.leaves} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: n }).map((_, i) => (
        <View key={i} style={[styles.leaf, i < stamps && styles.leafOn]}>
          <Icon name="leaf" size={12} color={i < stamps ? colors.forest : colors.textOnInverseSecondary} strokeWidth={2} />
        </View>
      ))}
    </View>
  );
}

export default function Rewards() {
  const { freeCoffees, stamps, tier, nextTier, totalCoffees, user } = useApp();
  const goal = useCatalogStore((c) => c.stampGoal) || 8;
  const prize = useCatalogStore((c) => c.prize);
  const giftEnabled = useCatalogStore((c) => c.giftEnabled);
  const wheelCfg = useCatalogStore((c) => c.wheel);
  const wheel = useWheel();
  const ready = useUserReady();
  const left = Math.max(0, goal - stamps);
  const canGift = freeCoffees > 0;
  const bday = birthdayText(user.birthDate);
  const item = useLoyaltyItem();
  // İngilizcede sayıya göre tekil/çoğul ürün adı (Türkçede hep yalın)
  const itemN = (n) => (isEN && Number(n) !== 1 ? item.plural : item.name);

  return (
    <View style={styles.root}>
      <Screen keyboard title={t('Ödüllerim')} kicker={t('Huzur Kartın')} header={<ScreenHeader title={t('Ödüllerim')} />}>
        {/* Hero: ekrandaki tek koyu yüzey */}
        <View style={styles.hero} accessible accessibilityLabel={t('{n} ücretsiz {item} hakkın var. Kartında {stamps} / {goal} yaprak; {left} {leftItem} sonra yeni hak.', { n: freeCoffees, item: itemN(freeCoffees), stamps, goal, left, leftItem: itemN(left) })}>
          <LinearGradient pointerEvents="none" colors={gradients.forest} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          <LaurelSprig size={140} color={colors.accent} opacity={0.14} style={styles.sprig} />
          <T v="overline" style={styles.heroOverline}>{t('Ücretsiz {item} hakkın', { item: itemN(2) })}</T>
          <View style={styles.heroNumberRow}>
            {ready ? (
              <>
                <T v="display" style={styles.heroNumber}>{freeCoffees}</T>
                <T v="callout" style={styles.heroUnit}>{itemN(freeCoffees)}</T>
              </>
            ) : (
              <Skeleton tone="inverse" width={120} height={44} style={{ marginVertical: 6 }} />
            )}
            {canGift ? <Button title={t('Kullan')} icon="qr-code" variant="inverse" small onPress={() => router.push({ pathname: '/scan', params: { mode: 'redeem' } })} style={styles.use} accessibilityHint={t("Kamerayı açar; kasadaki QR'ı okutunca ücretsiz {poss2} kullanılır", { poss2: item.poss2 })} /> : null}
          </View>
          <T v="footnote" style={styles.heroText}>
            {canGift ? t('Kasadaki QR\'ı "Ücretsiz kullan" ile okut; dilediğin {item} bizden.', { item: item.name }) : t('Şu an kullanılabilir hakkın yok. Kartın dolunca burada görünecek.')}
          </T>
          <View style={styles.heroDivider} />
          <View style={styles.heroFoot}>
            <LeafRow stamps={stamps} n={goal} />
            <T v="caption" style={styles.heroCaption}>{t('{n} {item} sonra +1', { n: left, item: itemN(left) })}</T>
          </View>
        </View>

        {/* Günün Çarkı kuponları */}
        <SectionHeader title={t('Çark kuponların')} action={wheelCfg.enabled ? (wheel.ready ? t('Çarkı çevir') : t('Çarka git')) : undefined} onAction={() => router.push('/wheel')} style={styles.section} />
        {!ready ? (
          <SkeletonGroup style={{ gap: space.sm, marginTop: space.sm }}>
            <Skeleton height={96} radius={radius.lg} />
          </SkeletonGroup>
        ) : wheel.active.length ? (
          wheel.active.map((c) => <CouponTicket key={c.id} coupon={c} now={wheel.now} style={{ marginTop: space.sm }} />)
        ) : (
          <View style={styles.note}>
            <Icon name="ticket-percent" size={18} color={colors.accentText} />
            <T v="footnote" style={styles.noteText}>
              {wheel.ready
                ? t('Çark hakkın hazır. Çevir, bir indirim kuponu kazan.')
                : t('Aktif kuponun yok. Yeni çark hakkın {left} sonra açılır.', { left: formatLeft(wheel.left) })}
            </T>
          </View>
        )}

        {/* Hediye et */}
        {giftEnabled ? (
          <>
            <SectionHeader title={t('Arkadaşına {item} ısmarla', { item: item.name })} style={styles.section} />
            <T v="footnote" style={styles.sectionLead}>{t('Ücretsiz {poss2_acc} bir arkadaşının üye numarasına gönder. Bir sonraki ziyaretinde kullanabilir.', { poss2_acc: item.poss2_acc })}</T>
            {canGift ? (
              <Button title={t('{item} hediye et', { item: capTr(item.name) })} icon="hand-heart" variant="secondary" onPress={() => router.push('/gift')} style={{ marginTop: space.md }} />
            ) : (
              <View style={styles.note} accessibilityLiveRegion="polite">
                <Icon name="info" size={18} color={colors.textSecondary} />
                <T v="footnote" style={styles.noteText}>{t('Hediye gönderebilmek için en az 1 ücretsiz {item} hakkın olmalı. {left} {leftItem} sonra yeni hakkın tanımlanır.', { item: item.name, left, leftItem: itemN(left) })}</T>
              </View>
            )}
          </>
        ) : null}

        {/* Sıradakiler */}
        <ListGroup tint="gold" title={t('Sıradaki ayrıcalıkların')} style={styles.section}>
          <ListRow icon="leaf" iconColor={colors.accentText} title={t('{left} {leftItem} sonra 1 {item}', { left, leftItem: itemN(left), item: item.name })} subtitle={t('Kartında {stamps}/{goal} yaprak var', { stamps, goal })} />
          {bday ? (
            <ListRow icon="cake-slice" iconColor={colors.accentText} title={t('Doğum günü sürprizi')} subtitle={`${bday} · ${t('o gün sana bir bildirim gelecek')}`} />
          ) : (
            <ListRow icon="cake-slice" iconColor={colors.accentText} title={t('Doğum günü sürprizi')} subtitle={t('Doğum tarihini profiline ekle')} onPress={() => router.push('/edit-profile')} />
          )}
          <ListRow icon={tier.icon} iconColor={colors.accentText} title={t('{tier} üye ayrıcalığı', { tier: tier.name })} subtitle={tier.perk} onPress={() => router.push('/achievements')} />
          {nextTier ? (
            <ListRow icon={nextTier.icon} iconColor={colors.accentText} title={t('{tier} seviyesine {n} {item}', { tier: nextTier.name, n: Math.max(0, nextTier.min - totalCoffees), item: itemN(Math.max(0, nextTier.min - totalCoffees)) })} subtitle={nextTier.perk} />
          ) : null}
          <ListRow icon="trophy" iconColor={colors.accentText} title={t('Oyun birinciliği')} subtitle={prize?.title} onPress={() => router.push('/(tabs)/games')} />
          {wheelCfg.enabled ? (
            <ListRow
              icon="ticket-percent"
              iconColor={colors.accentText}
              title={t('Günün Çarkı')}
              subtitle={wheel.ready ? `${t('Hakkın hazır')} · ${tp(wheelCfg.cooldownHours, 'her {n} saatte bir', 'every {n} hour', 'every {n} hours')}` : t('Yeni hak {left} sonra', { left: formatLeft(wheel.left) })}
              onPress={() => router.push('/wheel')}
            />
          ) : null}
        </ListGroup>
      </Screen>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  hero: { borderRadius: radius.xl, padding: space.xl, overflow: 'hidden', marginTop: space.xs },
  sprig: { position: 'absolute', right: -space.lg, top: -space.lg },
  heroOverline: { color: colors.textOnInverseSecondary },
  heroNumberRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.xs, marginTop: space.xs },
  heroNumber: { color: colors.textOnInverse },
  heroUnit: { color: colors.textOnInverseSecondary },
  heroText: { color: colors.textOnInverseSecondary, marginTop: space.xs },
  heroDivider: { height: 1, backgroundColor: colors.hairlineInverse, marginVertical: space.md },
  heroFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, flexWrap: 'wrap' },
  heroCaption: { color: colors.accentOnInverse },
  leaves: { flexDirection: 'row', gap: space.xxs },
  leaf: { width: 22, height: 22, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.hairlineInverse },
  leafOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  use: { marginLeft: 'auto', alignSelf: 'center' },
  section: { marginTop: space.xxl },
  sectionLead: { marginTop: -space.xxs },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, marginTop: space.sm, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.surfaceMuted },
  noteText: { flex: 1 },
});
