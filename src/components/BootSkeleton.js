/**
 * Açılış iskeleti: oturum açık ama hesap bilgileri henüz gelmediğinde (ilk kurulum / yeni giriş)
 * kök düzen boş bir çark yerine ana sayfanın şeklini gösterir. Veri gelince gerçek ekran aynı yerlere oturur.
 */
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, layout, radius, space } from '../theme';
import { Skeleton, SkeletonGroup } from './ui';
import { LoyaltyCardSkeleton } from './LoyaltyCard';

export default function BootSkeleton() {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.root, { paddingTop: insets.top + space.xs }]}>
      <SkeletonGroup style={styles.inner}>
        <View style={styles.header}>
          <Skeleton width={128} height={40} radius={radius.sm} />
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Skeleton width={44} height={44} radius={22} />
            <Skeleton width={44} height={44} radius={22} />
          </View>
        </View>
        <View style={styles.greet}>
          <Skeleton width="72%" height={34} />
          <Skeleton width="50%" height={14} style={{ marginTop: space.sm }} />
        </View>
        <LoyaltyCardSkeleton />
        <View style={styles.quick}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={styles.quickItem}>
              <Skeleton width={52} height={52} radius={26} />
              <Skeleton width={58} height={12} />
            </View>
          ))}
        </View>
        <View style={styles.menuRow}>
          <Skeleton width={56} height={56} radius={radius.md} />
          <View style={{ flex: 1, gap: 8 }}>
            <Skeleton width="55%" height={16} />
            <Skeleton width="80%" height={12} />
          </View>
        </View>
      </SkeletonGroup>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  inner: { flex: 1, paddingHorizontal: layout.gutter, width: '100%', maxWidth: layout.maxWidth, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: space.xxs },
  greet: { paddingTop: space.lg, paddingBottom: space.lg },
  quick: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space.xl },
  quickItem: { flex: 1, alignItems: 'center', gap: space.xs },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.sm, marginTop: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface },
});
