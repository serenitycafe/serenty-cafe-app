// Liderlik bileşenleri (açık zemin): sade kürsü ve sıralama satırı.
// Altın vurgu yalnızca birinci için; kullanıcının satırı primarySoft ile.
import { StyleSheet, View } from 'react-native';
import { colors, fonts, radius, space } from '../theme';
import { Avatar, Icon, T } from './ui';
import { LOCALE, t } from '../i18n';

const fmt = (n) => n.toLocaleString(LOCALE);
const label = (r) => (r.me ? t('Sen') : r.name);

// 2 – 1 – 3 kürsü
export default function Podium({ rows }) {
  const order = [rows[1], rows[0], rows[2]].filter(Boolean);
  const STEP = { 1: space.huge, 2: space.xxxl, 3: space.xxl };
  return (
    <View style={styles.wrap} accessibilityRole="list" accessibilityLabel={t('İlk üç')}>
      {order.map((r) => {
        const first = r.rank === 1;
        return (
          <View key={r.rank} style={styles.col} accessible accessibilityLabel={t('{rank}. sıra, {name}, {score} puan', { rank: r.rank, name: r.me ? t('sen') : r.name, score: fmt(r.score) })}>
            <View style={styles.crownSlot}>{first ? <Icon name="crown" size={20} color={colors.accent} strokeWidth={2} /> : null}</View>
            <View style={[styles.ring, first && styles.ringFirst, r.me && styles.ringMe]}>
              <Avatar name={r.name} size={first ? 60 : 48} tone={r.me ? 'dark' : 'soft'} />
            </View>
            <T v="subhead" numberOfLines={1} style={[styles.name, r.me && { color: colors.primary }]}>
              {label(r)}
            </T>
            <T v="caption" style={styles.score}>
              {fmt(r.score)}
            </T>
            <View style={[styles.step, { height: STEP[r.rank] }, first && styles.stepFirst]}>
              <T v="headline" style={[styles.stepRank, first && { color: colors.accentText }]}>
                {r.rank}
              </T>
            </View>
          </View>
        );
      })}
    </View>
  );
}

// Sıralama satırı (ListGroup içinde kullanılır)
export function RankRow({ r }) {
  const first = r.rank === 1;
  return (
    <View
      style={[styles.row, r.me && styles.rowMe]}
      accessible
      accessibilityLabel={t('{rank}. sıra, {name}, {score} puan', { rank: r.rank, name: r.me ? t('sen') : r.name, score: fmt(r.score) })}
    >
      <View style={[styles.rank, first && styles.rankFirst]}>
        <T v="subhead" style={[styles.rankText, first && { color: colors.forest }, r.me && { color: colors.primary }]}>
          {r.rank}
        </T>
      </View>
      <Avatar name={r.name} size={36} tone={r.me ? 'dark' : 'soft'} />
      <View style={{ flex: 1 }}>
        <T v="callout" numberOfLines={1} style={[styles.rowName, r.me && { color: colors.primary }]}>
          {label(r)}
        </T>
        {r.me ? <T v="caption">{r.name}</T> : null}
      </View>
      <T v="subhead" style={styles.rowScore}>
        {fmt(r.score)}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: space.sm },
  col: { flex: 1, maxWidth: 140, alignItems: 'center' },
  crownSlot: { height: 24, justifyContent: 'flex-end', marginBottom: space.xxs },
  ring: { padding: 3, borderRadius: radius.pill, borderWidth: 2, borderColor: 'transparent' },
  ringFirst: { borderColor: colors.accent },
  ringMe: { borderColor: colors.primary },
  name: { marginTop: space.xs, color: colors.textStrong, maxWidth: '100%' },
  score: { fontVariant: ['tabular-nums'], marginBottom: space.xs },
  step: { alignSelf: 'stretch', borderTopLeftRadius: radius.md, borderTopRightRadius: radius.md, backgroundColor: colors.surfaceMuted, alignItems: 'center', paddingTop: space.xs },
  stepFirst: { backgroundColor: colors.accentSoft },
  stepRank: { color: colors.textSecondary },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 56, paddingHorizontal: space.md, paddingVertical: space.xs },
  rowMe: { backgroundColor: colors.primarySoft },
  rank: { width: 28, height: 28, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  rankFirst: { backgroundColor: colors.accent },
  rankText: { color: colors.textSecondary, fontVariant: ['tabular-nums'] },
  rowName: { fontFamily: fonts.semibold, color: colors.textStrong },
  rowScore: { color: colors.textStrong, fontVariant: ['tabular-nums'] },
});
