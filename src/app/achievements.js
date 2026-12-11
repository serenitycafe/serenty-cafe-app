import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, fonts, radius, space } from '../theme';
import { useApp } from '../state/AppState';
import { useCatalog } from '../state/catalog';
import { useLoyaltyItem } from '../lib/loyaltyItem';
import { Icon, ProgressBar, Screen, ScreenHeader, SectionHeader, Skeleton, T, Tag, useResponsive } from '../components/ui';
import { isEN, t } from '../i18n';

const NODE = 32;

/* ------------------------------------------------------ seviye yolculuğu */
function TierStep({ tier, state, last }) {
  const past = state === 'past';
  const current = state === 'current';
  const item = useLoyaltyItem();
  const itemN = (n) => (isEN && Number(n) !== 1 ? item.plural : item.name);
  return (
    <View style={styles.step} accessible accessibilityLabel={`${t('{tier} seviyesi, {n} {abl} itibaren.', { tier: tier.name, n: tier.min, abl: isEN ? itemN(tier.min) : item.abl })} ${tier.perk}. ${past ? t('Tamamlandı') : current ? t('Şu anki seviyen') : t('Kilitli')}`}>
      <View style={styles.rail}>
        <View style={[styles.node, past && styles.nodePast, current && styles.nodeCurrent]}>
          <Icon name={past ? 'check' : tier.icon} size={16} strokeWidth={past ? 2.25 : 1.75} color={past ? colors.textOnPrimary : current ? colors.forest : colors.textTertiary} />
        </View>
        {!last ? <View style={[styles.line, past && styles.linePast]} /> : null}
      </View>
      <View style={[styles.stepBody, !last && styles.stepBodyGap]}>
        <View style={styles.stepHead}>
          <T v="headline" style={!past && !current ? styles.muted : null}>{tier.name}</T>
          {current ? <Tag label={t('Şu an')} tone="accent" /> : null}
          <T v="caption" style={styles.stepMin}>{tier.min === 0 ? t('Başlangıç') : `${tier.min}+ ${itemN(tier.min)}`}</T>
        </View>
        <T v="footnote" style={styles.perk}>{tier.perk}</T>
      </View>
    </View>
  );
}

/* ---------------------------------------------------------------- rozet */
function Badge({ a, width }) {
  const done = a.done;
  const pct = Math.round((a.progress || 0) * 100);
  return (
    <View style={[styles.badge, { width }]} accessible accessibilityLabel={`${a.name}. ${a.desc}. ${done ? t('Kazanıldı') : `${t('Kilitli')}${pct ? t(', yüzde {n} tamamlandı', { n: pct }) : ''}`}`}>
      <View style={[styles.medal, done ? styles.medalDone : styles.medalLocked]}>
        <Icon name={a.icon} size={24} color={done ? colors.accentText : colors.textTertiary} />
        {!done ? (
          <View style={styles.lock}>
            <Icon name="lock" size={11} color={colors.textSecondary} strokeWidth={2} />
          </View>
        ) : null}
      </View>
      <T v="subhead" numberOfLines={2} style={[styles.badgeName, !done && styles.muted]}>{a.name}</T>
      <T v="caption" numberOfLines={2} style={styles.badgeDesc}>{a.desc}</T>
      {!done && pct > 0 ? <ProgressBar value={a.progress} height={4} color={colors.textTertiary} style={styles.badgeBar} /> : null}
    </View>
  );
}

function Grid({ items, cols, cellW }) {
  return (
    <View style={styles.grid}>
      {items.map((a) => (
        <Badge key={a.id} a={a} width={cellW} />
      ))}
      {/* son satırı sola hizalı tutmak için boş hücreler */}
      {Array.from({ length: (cols - (items.length % cols)) % cols }).map((_, i) => (
        <View key={`f${i}`} style={{ width: cellW }} />
      ))}
    </View>
  );
}

export default function Achievements() {
  const { tier, nextTier, totalCoffees, metrics, synced } = useApp();
  const { tiers: catalogTiers, achievements } = useCatalog();
  const item = useLoyaltyItem();
  const itemN = (n) => (isEN && Number(n) !== 1 ? item.plural : item.name);
  const { isTablet, contentWidth } = useResponsive();
  // İlk sunucu senkronu gelene kadar (önbellek de yoksa) iskelet gösterilir.
  const loading = !synced && !Object.keys(metrics || {}).length;
  const cols = isTablet ? 4 : 3;
  const gap = space.sm;
  const cellW = Math.floor((contentWidth - gap * (cols - 1)) / cols);

  // Öğrenci seviyesi ürün sayısıyla kazanılmaz: yalnız o seviyedeki (onaylı öğrenci) kullanıcının yolculuğunda görünür.
  const tiers = useMemo(
    () => [...catalogTiers].filter((x) => !x.student || x.id === tier.id).sort((a, b) => a.min - b.min),
    [catalogTiers, tier.id],
  );
  // Rozet ilerlemesi sunucu ölçütlerinden (get_my_state → metrics) hesaplanır.
  const list = useMemo(
    () =>
      achievements.map((a) => {
        const value = Number(metrics?.[a.metric]) || 0;
        const target = Math.max(1, Number(a.target) || 1);
        return { ...a, done: value >= target, progress: Math.min(1, value / target) };
      }),
    [achievements, metrics],
  );
  const ci = tiers.findIndex((x) => x.id === tier.id);
  const progress = nextTier ? (totalCoffees - tier.min) / (nextTier.min - tier.min) : 1;
  const earned = list.filter((a) => a.done);
  const locked = list.filter((a) => !a.done).sort((a, b) => (b.progress || 0) - (a.progress || 0));

  return (
    <Screen title={t('Rozetler & seviyeler')} kicker={t('Yolculuğun')} header={<ScreenHeader title={t('Rozetler & seviyeler')} />}>
      {/* Mevcut seviye özeti */}
      <View style={styles.current}>
        <T v="overline">{t('Seviyen')}</T>
        <View style={styles.currentRow}>
          <View style={styles.currentIcon}>
            <Icon name={tier.icon} size={24} color={colors.accentText} />
          </View>
          <View style={{ flex: 1 }}>
            <T v="title" accessibilityRole="header">{t('{tier} üye', { tier: tier.name })}</T>
            <T v="footnote">{[tier.perk, tier.discount > 0 ? t('%{n} indirim', { n: tier.discount }) : null].filter(Boolean).join(' · ')}</T>
          </View>
        </View>
        <ProgressBar
          value={progress}
          color={colors.accent}
          height={8}
          style={styles.bar}
          label={nextTier ? t('{tier} seviyesine ilerleme', { tier: nextTier.name }) : t('En üst seviye')}
        />
        <View style={styles.barMeta}>
          <T v="footnote" style={styles.barText}>
            {nextTier ? (
              <>
                <T v="footnote" style={styles.strong}>{nextTier.name}</T> {t('seviyesine {n} {item} kaldı', { n: nextTier.min - totalCoffees, item: itemN(nextTier.min - totalCoffees) })}
              </>
            ) : (
              t('En üst seviyedesin')
            )}
          </T>
          <T v="caption">
            {totalCoffees}
            {nextTier ? ` / ${nextTier.min}` : ''}
          </T>
        </View>
      </View>

      {/* Yolculuk */}
      <SectionHeader title={t('Seviye yolculuğu')} style={styles.sectionHeader} />
      <View style={styles.journey}>
        {tiers.map((x, i) => (
          <TierStep key={x.id} tier={x} state={i < ci ? 'past' : i === ci ? 'current' : 'future'} last={i === tiers.length - 1} />
        ))}
      </View>

      {/* Rozetler */}
      <SectionHeader title={t('Rozetler')} eyebrow={t('{n} / {total} açıldı', { n: earned.length, total: list.length })} style={styles.sectionHeader} />
      {loading ? (
        <View style={styles.grid}>
          {Array.from({ length: cols * 2 }).map((_, i) => (
            <View key={i} style={[styles.badge, { width: cellW }]}>
              <Skeleton width={56} height={56} radius={radius.pill} />
              <Skeleton width="70%" height={12} style={{ marginTop: space.sm }} />
            </View>
          ))}
        </View>
      ) : (
        <>
          <Grid items={earned} cols={cols} cellW={cellW} />
          <T v="overline" accessibilityRole="header" style={[styles.subTitle, !earned.length && { marginTop: space.xs }]}>{t('Sıradakiler')}</T>
          <Grid items={locked} cols={cols} cellW={cellW} />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  current: { paddingTop: space.xs },
  currentRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.xs },
  currentIcon: { width: 52, height: 52, borderRadius: radius.pill, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  bar: { marginTop: space.lg },
  barMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.xs, gap: space.sm },
  barText: { flex: 1 },
  strong: { fontFamily: fonts.bold, color: colors.text },
  sectionHeader: { marginTop: space.xxl },
  journey: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, padding: space.md },
  step: { flexDirection: 'row', gap: space.sm },
  rail: { width: NODE, alignItems: 'center' },
  node: { width: NODE, height: NODE, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.hairlineStrong },
  nodePast: { backgroundColor: colors.primary, borderColor: colors.primary },
  nodeCurrent: { backgroundColor: colors.accent, borderColor: colors.accent },
  line: { flex: 1, width: 2, backgroundColor: colors.hairline, marginVertical: space.xxs },
  linePast: { backgroundColor: colors.primary },
  stepBody: { flex: 1, paddingTop: space.xxs },
  stepBodyGap: { paddingBottom: space.lg },
  stepHead: { flexDirection: 'row', alignItems: 'center', gap: space.xs, flexWrap: 'wrap' },
  stepMin: { marginLeft: 'auto' },
  perk: { marginTop: space.xxs },
  muted: { color: colors.textSecondary },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: space.xl },
  subTitle: { marginTop: space.xxl, marginBottom: space.md, marginLeft: space.xxs },
  badge: { alignItems: 'center' },
  medal: { width: 56, height: 56, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  medalDone: { backgroundColor: colors.accentSoft, borderColor: colors.accentSoft },
  medalLocked: { backgroundColor: colors.surfaceMuted, borderColor: colors.hairline },
  lock: { position: 'absolute', right: -space.xxs, bottom: -space.xxs, width: 22, height: 22, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.hairline, alignItems: 'center', justifyContent: 'center' },
  badgeName: { textAlign: 'center', marginTop: space.sm },
  badgeDesc: { textAlign: 'center', marginTop: 0 },
  badgeBar: { width: '60%', marginTop: space.xs },
});
