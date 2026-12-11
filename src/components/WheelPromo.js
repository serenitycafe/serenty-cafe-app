// Ana sayfadaki "Günün Çarkı" kartı: koyu yüzey, sağda kenardan taşan mini çark.
// Hak varsa çark yavaşça döner ve "Çevir" der; yoksa geri sayım ve aktif kupon sayısı görünür.
import { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { colors, elevation, fonts, radius, space } from '../theme';
import { formatLeft, useWheel } from '../state/AppState';
import { useCatalogStore } from '../state/catalog';
import { useReduceMotion } from './CardSheet';
import { WheelDisc } from './Wheel';
import { Icon, PressableScale } from './ui';
import { t, tp } from '../i18n';

const ND = Platform.OS !== 'web';
const DISC = 168;

export default function WheelPromo({ style }) {
  const { ready: hasSpin, left, active } = useWheel();
  const enabled = useCatalogStore((s) => s.wheel.enabled && s.wheelPrizes.length > 0);
  const prizes = useCatalogStore((s) => s.wheelPrizes);
  const labels = prizes.map((p) => p.label).filter(Boolean);
  const ready = hasSpin && enabled;
  const reduce = useReduceMotion();
  const spin = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!ready || reduce) return undefined;
    spin.setValue(0);
    const loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 24000, easing: Easing.linear, useNativeDriver: ND }));
    loop.start();
    return () => loop.stop();
  }, [ready, reduce, spin]);

  const title = ready ? t('Çarkı çevir, indirim kazan') : active.length ? tp(active.length, '{n} kuponun hazır', '{n} coupon ready', '{n} coupons ready') : enabled ? t('Yarın yine çevir') : t('Çark şu an kapalı');
  const sub = ready ? [...new Set(labels)].slice(0, 5).join(', ') : enabled ? t('Yeni hakkın {time} sonra', { time: formatLeft(left) }) : t('Yakında yeniden açılacak');
  if (!enabled && !active.length) return null;
  return (
    <PressableScale
      onPress={() => router.push('/wheel')}
      scaleTo={0.985}
      accessibilityLabel={`${t('Günün Çarkı')}. ${title}. ${sub}.`}
      accessibilityHint={t('Çark ekranını açar')}
      style={[styles.card, elevation.soft, style]}
    >
      <View style={styles.text}>
        <View style={styles.overRow}>
          <View style={[styles.dot, { backgroundColor: ready ? colors.accent : colors.textOnInverseSecondary }]} />
          <Text maxFontSizeMultiplier={1.3} style={styles.over}>{ready ? t('GÜNÜN ÇARKI · HAKKIN HAZIR') : t('GÜNÜN ÇARKI')}</Text>
        </View>
        <Text maxFontSizeMultiplier={1.3} style={styles.title}>{title}</Text>
        <Text maxFontSizeMultiplier={1.3} numberOfLines={2} style={[styles.sub, !ready && { fontVariant: ['tabular-nums'] }]}>{sub}</Text>
        <View style={[styles.cta, !ready && styles.ctaGhost]}>
          <Text maxFontSizeMultiplier={1.3} style={[styles.ctaText, !ready && { color: colors.accentOnInverse }]}>{ready ? t('Çevir') : active.length ? t('Kuponlarım') : t('Çarka bak')}</Text>
          <Icon name={ready ? 'rotate-cw' : 'arrow-right'} size={15} color={ready ? colors.forest : colors.accentOnInverse} strokeWidth={2.2} />
        </View>
      </View>
      <View style={styles.discWrap} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Animated.View style={{ width: DISC, height: DISC, transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }}>
          <WheelDisc size={DISC} labels={false} />
        </Animated.View>
        <View style={styles.hub}>
          <Icon name={ready ? 'sparkles' : 'lock'} size={18} color={colors.accentOnInverse} strokeWidth={1.9} />
        </View>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', backgroundColor: colors.surfaceInverse, borderRadius: radius.xl, overflow: 'hidden', minHeight: 150 },
  text: { flex: 1, padding: space.lg, paddingRight: 0, justifyContent: 'center', zIndex: 2 },
  overRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  over: { fontFamily: fonts.bold, fontSize: 10.5, letterSpacing: 1.2, color: colors.accentOnInverse },
  title: { fontFamily: fonts.serif, fontSize: 21, lineHeight: 26, color: colors.cream, marginTop: space.xs },
  sub: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: colors.textOnInverseSecondary, marginTop: 4 },
  cta: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, marginTop: space.md, height: 36, paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: colors.accent },
  ctaGhost: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.hairlineInverse },
  ctaText: { fontFamily: fonts.bold, fontSize: 14, color: colors.forest },
  discWrap: { width: DISC * 0.56, alignSelf: 'center', height: DISC, justifyContent: 'center' },
  hub: { position: 'absolute', left: DISC / 2 - 22, top: DISC / 2 - 22, width: 44, height: 44, borderRadius: 22, backgroundColor: colors.forest, borderWidth: 2, borderColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
});
