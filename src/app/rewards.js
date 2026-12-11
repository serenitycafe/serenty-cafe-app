import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, elevation, gradients, radius, space } from '../theme';
import { formatLeft, useApp, useWheel } from '../state/AppState';
import { useCatalogStore } from '../state/catalog';
import { capTr, useLoyaltyItem } from '../lib/loyaltyItem';
import CouponTicket from '../components/CouponTicket';
import { Button, Icon, LaurelSprig, ListGroup, ListRow, Screen, ScreenHeader, SectionHeader, T } from '../components/ui';

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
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
  const left = Math.max(0, goal - stamps);
  const canGift = freeCoffees > 0;
  const bday = birthdayText(user.birthDate);
  const item = useLoyaltyItem();

  return (
    <View style={styles.root}>
      <Screen keyboard title="Ödüllerim" kicker="Huzur Kartın" header={<ScreenHeader title="Ödüllerim" />}>
        {/* Hero: ekrandaki tek koyu yüzey */}
        <LinearGradient colors={gradients.forest} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.hero, elevation.soft]} accessible accessibilityLabel={`${freeCoffees} ücretsiz ${item.name} hakkın var. Kartında ${stamps} / ${goal} yaprak; ${left} ${item.name} sonra yeni hak.`}>
          <LaurelSprig size={140} color={colors.accent} opacity={0.14} style={styles.sprig} />
          <T v="overline" style={styles.heroOverline}>{`Ücretsiz ${item.name} hakkın`}</T>
          <View style={styles.heroNumberRow}>
            <T v="display" style={styles.heroNumber}>{freeCoffees}</T>
            <T v="callout" style={styles.heroUnit}>{item.name}</T>
            {canGift ? <Button title="Kullan" icon="qr-code" variant="inverse" small onPress={() => router.push({ pathname: '/scan', params: { mode: 'redeem' } })} style={styles.use} accessibilityHint={`Kamerayı açar; kasadaki QR'ı okutunca ücretsiz ${item.poss2} kullanılır`} /> : null}
          </View>
          <T v="footnote" style={styles.heroText}>
            {canGift ? `Kasadaki QR'ı "Ücretsiz kullan" ile okut; dilediğin ${item.name} bizden.` : 'Şu an kullanılabilir hakkın yok. Kartın dolunca burada görünecek.'}
          </T>
          <View style={styles.heroDivider} />
          <View style={styles.heroFoot}>
            <LeafRow stamps={stamps} n={goal} />
            <T v="caption" style={styles.heroCaption}>{left} {item.name} sonra +1</T>
          </View>
        </LinearGradient>

        {/* Günün Çarkı kuponları */}
        <SectionHeader title="Çark kuponların" action={wheelCfg.enabled ? (wheel.ready ? 'Çarkı çevir' : 'Çarka git') : undefined} onAction={() => router.push('/wheel')} style={styles.section} />
        {wheel.active.length ? (
          wheel.active.map((c) => <CouponTicket key={c.id} coupon={c} now={wheel.now} style={{ marginTop: space.sm }} />)
        ) : (
          <View style={styles.note}>
            <Icon name="ticket-percent" size={18} color={colors.accentText} />
            <T v="footnote" style={styles.noteText}>
              {wheel.ready
                ? 'Çark hakkın hazır. Çevir, bir indirim kuponu kazan.'
                : `Aktif kuponun yok. Yeni çark hakkın ${formatLeft(wheel.left)} sonra açılır.`}
            </T>
          </View>
        )}

        {/* Hediye et */}
        {giftEnabled ? (
          <>
            <SectionHeader title={`Arkadaşına ${item.name} ısmarla`} style={styles.section} />
            <T v="footnote" style={styles.sectionLead}>Ücretsiz {item.poss2_acc} bir arkadaşının üye numarasına gönder. Bir sonraki ziyaretinde kullanabilir.</T>
            {canGift ? (
              <Button title={`${capTr(item.name)} hediye et`} icon="hand-heart" variant="secondary" onPress={() => router.push('/gift')} style={{ marginTop: space.md }} />
            ) : (
              <View style={styles.note} accessibilityLiveRegion="polite">
                <Icon name="info" size={18} color={colors.textSecondary} />
                <T v="footnote" style={styles.noteText}>Hediye gönderebilmek için en az 1 ücretsiz {item.name} hakkın olmalı. {left} {item.name} sonra yeni hakkın tanımlanır.</T>
              </View>
            )}
          </>
        ) : null}

        {/* Sıradakiler */}
        <ListGroup tint="gold" title="Sıradaki ayrıcalıkların" style={styles.section}>
          <ListRow icon="leaf" iconColor={colors.accentText} title={`${left} ${item.name} sonra 1 ${item.name}`} subtitle={`Kartında ${stamps}/${goal} yaprak var`} />
          {bday ? (
            <ListRow icon="cake-slice" iconColor={colors.accentText} title="Doğum günü sürprizi" subtitle={`${bday} · o gün sana bir bildirim gelecek`} />
          ) : (
            <ListRow icon="cake-slice" iconColor={colors.accentText} title="Doğum günü sürprizi" subtitle="Doğum tarihini profiline ekle" onPress={() => router.push('/edit-profile')} />
          )}
          <ListRow icon={tier.icon} iconColor={colors.accentText} title={`${tier.name} üye ayrıcalığı`} subtitle={tier.perk} onPress={() => router.push('/achievements')} />
          {nextTier ? (
            <ListRow icon={nextTier.icon} iconColor={colors.accentText} title={`${nextTier.name} seviyesine ${Math.max(0, nextTier.min - totalCoffees)} ${item.name}`} subtitle={nextTier.perk} />
          ) : null}
          <ListRow icon="trophy" iconColor={colors.accentText} title="Oyun birinciliği" subtitle={prize?.title} onPress={() => router.push('/(tabs)/games')} />
          {wheelCfg.enabled ? (
            <ListRow
              icon="ticket-percent"
              iconColor={colors.accentText}
              title="Günün Çarkı"
              subtitle={wheel.ready ? `Hakkın hazır · her ${wheelCfg.cooldownHours} saatte bir` : `Yeni hak ${formatLeft(wheel.left)} sonra`}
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
