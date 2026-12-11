import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { toast, useToast } from '../lib/toast';
import { colors, fonts, radius, space } from '../theme';
import { Icon, T } from './ui';
import { t } from '../i18n';

const ND = Platform.OS !== 'web';

// Tür başına simge ve renk: koyu orman zemin üzerinde küçük renkli disk (başarı altın, hata kiremit, bilgi adaçayı).
const KIND = {
  success: { icon: 'check', disc: colors.accent, fg: colors.forest },
  info: { icon: 'info', disc: 'rgba(247,243,234,0.16)', fg: colors.cream },
  error: { icon: 'triangle-alert', disc: '#C8634E', fg: colors.cream },
};

/**
 * Uygulama içi bildirim (kök layout'ta bir kez çizilir; lib/toast ile tetiklenir).
 * Üstten yumuşakça iner, dokununca ya da yukarı kaydırınca kapanır. Koyu orman kapsül, krem metin.
 */
export default function Toast() {
  const current = useToast((s) => s.current);
  const insets = useSafeAreaInsets();
  const [shown, setShown] = useState(null);
  const a = useRef(new Animated.Value(0)).current;
  const drag = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (current) {
      setShown(current);
      drag.setValue(0);
      a.setValue(0);
      Animated.spring(a, { toValue: 1, damping: 18, stiffness: 220, mass: 0.9, useNativeDriver: ND }).start();
    } else if (shown) {
      Animated.timing(a, { toValue: 0, duration: 180, easing: Easing.in(Easing.cubic), useNativeDriver: ND }).start(() => setShown(null));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- yalnız yeni bildirimde tetiklenir
  }, [current]);

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 6,
      onPanResponderMove: (_, g) => drag.setValue(Math.min(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        if (g.dy < -24 || g.vy < -0.5) toast.hide();
        else Animated.spring(drag, { toValue: 0, useNativeDriver: ND }).start();
      },
    }),
  ).current;

  if (!shown) return null;
  const k = KIND[shown.kind] || KIND.info;
  const translateY = Animated.add(a.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }), drag);

  return (
    <View pointerEvents="box-none" style={[styles.wrap, { top: insets.top + space.xs }]}>
      <Animated.View {...pan.panHandlers} style={[styles.shadow, { opacity: a, transform: [{ translateY }, { scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) }] }]}>
        <Pressable
          onPress={toast.hide}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          accessibilityLabel={[shown.title, shown.body].filter(Boolean).join('. ')}
          accessibilityHint={t('Kapatmak için dokun')}
          style={styles.card}
        >
          <View style={[styles.disc, { backgroundColor: k.disc }]}>
            <Icon name={k.icon} size={16} color={k.fg} strokeWidth={2.4} />
          </View>
          <View style={styles.body}>
            <T v="subhead" style={styles.title} numberOfLines={2}>{shown.title}</T>
            {shown.body ? <T v="footnote" style={styles.text} numberOfLines={3}>{shown.body}</T> : null}
          </View>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: space.md, right: space.md, zIndex: 1000, alignItems: 'center' },
  shadow: { width: '100%', maxWidth: 520, borderRadius: radius.lg, boxShadow: '0px 18px 36px -14px rgba(15,38,23,0.55)' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.surfaceInverse,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(197,164,109,0.28)',
    paddingVertical: space.sm,
    paddingLeft: space.sm,
    paddingRight: space.md,
    minHeight: 60,
  },
  disc: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: 1 },
  title: { fontFamily: fonts.bold, color: colors.cream },
  text: { color: colors.textOnInverseSecondary },
});
