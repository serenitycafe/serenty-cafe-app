import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { toast, useToast } from '../lib/toast';
import { colors, radius, space } from '../theme';
import { Icon, T } from './ui';

const ICON = { success: 'circle-check', info: 'bell', error: 'triangle-alert' };

/** Kök layout'ta bir kez çizilir; lib/toast ile tetiklenir. */
export default function Toast() {
  const current = useToast((s) => s.current);
  const insets = useSafeAreaInsets();
  if (!current) return null;
  const tone = current.kind === 'error' ? colors.danger : colors.primary;
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { top: insets.top + space.sm }]}>
      <Pressable
        onPress={toast.hide}
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        accessibilityLabel={[current.title, current.body].filter(Boolean).join('. ')}
        style={styles.card}
      >
        <Icon name={ICON[current.kind] || 'bell'} size={20} color={tone} />
        <View style={styles.body}>
          <T v="callout" style={styles.title}>{current.title}</T>
          {current.body ? <T v="footnote">{current.body}</T> : null}
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: space.md, right: space.md, zIndex: 1000, alignItems: 'center' },
  card: {
    width: '100%',
    maxWidth: 520,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairlineStrong,
    paddingVertical: space.sm + 2,
    paddingHorizontal: space.md,
    shadowColor: '#193B24',
    shadowOpacity: 0.14,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  body: { flex: 1 },
  title: { fontWeight: '700', color: colors.textStrong },
});
