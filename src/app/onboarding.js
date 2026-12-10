// Tanıtım: üç sade sayfa. Krem zemin, ortada tek bir ikon (ince halkalar içinde), altında serif başlık
// ve tek cümle. Kaydırırken ikon hafifçe büyüyüp solar; ilerleme uzayan nokta ile gösterilir.
// Altta tek, tam genişlikte birincil düğme.
import { useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, layout, radius, space, type } from '../theme';
import { STAMP_GOAL } from '../data/catalog';
import { useAppStore } from '../state/AppState';
import { Icon, Wordmark, haptic } from '../components/ui';

const PAGES = [
  {
    key: 'welcome',
    icon: 'coffee',
    overline: 'Harbiye · Defne',
    title: 'Keyfin en\nhuzurlu hali',
    body: 'Kahven, kartın ve ödüllerin tek bir yerde.',
  },
  {
    key: 'scan',
    icon: 'scan-line',
    overline: 'Huzur Kartı',
    title: 'Okut,\nyaprak topla',
    body: `Kasadaki QR'ı okut, her kahvede bir yaprak kazan. ${STAMP_GOAL} yaprakta bir kahve bizden.`,
  },
  {
    key: 'games',
    icon: 'trophy',
    overline: 'Oyunlar',
    title: 'Oyna,\nkahveni kazan',
    body: 'Her ay her oyunun birincisine bir kahve bizden.',
  },
];

const MAX_W = 480;

function Page({ p, i, width, height, x }) {
  const range = [(i - 1) * width, i * width, (i + 1) * width];
  const opacity = x.interpolate({ inputRange: [(i - 0.7) * width, i * width, (i + 0.7) * width], outputRange: [0, 1, 0], extrapolate: 'clamp' });
  const scale = x.interpolate({ inputRange: range, outputRange: [0.86, 1, 0.86], extrapolate: 'clamp' });
  const rise = x.interpolate({ inputRange: range, outputRange: [12, 0, 12], extrapolate: 'clamp' });
  return (
    <View style={[styles.page, { width, height: height || undefined }]}>
      <View style={styles.pageInner}>
        <Animated.View style={[styles.art, { opacity, transform: [{ scale }] }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <View style={styles.ringOuter} />
          <View style={styles.ringInner} />
          <View style={styles.disc}>
            <Icon name={p.icon} size={44} color={colors.cream} strokeWidth={1.6} />
          </View>
        </Animated.View>
        <Animated.View style={{ opacity, transform: [{ translateY: rise }] }}>
          <Text maxFontSizeMultiplier={1.3} style={styles.overline}>{p.overline}</Text>
          <Text maxFontSizeMultiplier={1.25} accessibilityRole="header" style={styles.title}>{p.title}</Text>
          <Text maxFontSizeMultiplier={1.4} style={styles.body}>{p.body}</Text>
        </Animated.View>
      </View>
    </View>
  );
}

export default function Onboarding() {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(0);
  const [listH, setListH] = useState(0);
  const listRef = useRef(null);
  const x = useRef(new Animated.Value(0)).current;
  const last = index === PAGES.length - 1;

  const finish = () => {
    useAppStore.getState().setPrefs({ onboarded: true });
    router.replace('/login');
  };
  const next = () => {
    haptic('select');
    if (last) return finish();
    const i = index + 1;
    listRef.current?.scrollToOffset({ offset: i * width, animated: true });
    setIndex(i);
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Wordmark size="sm" />
        <Pressable
          onPress={finish}
          disabled={last}
          accessibilityRole="button"
          accessibilityLabel="Tanıtımı atla"
          accessibilityElementsHidden={last}
          hitSlop={8}
          style={[styles.skip, last && { opacity: 0 }]}
        >
          <Text maxFontSizeMultiplier={1.3} style={styles.skipText}>Atla</Text>
        </Pressable>
      </View>

      <Animated.FlatList
        ref={listRef}
        data={PAGES}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        keyExtractor={(p) => p.key}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x } } }], {
          useNativeDriver: false,
          listener: (e) => {
            const i = Math.round(e.nativeEvent.contentOffset.x / width);
            if (i !== index && i >= 0 && i < PAGES.length) setIndex(i);
          },
        })}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        renderItem={({ item, index: i }) => <Page p={item} i={i} width={width} height={listH} x={x} />}
        onLayout={(e) => setListH(e.nativeEvent.layout.height)}
        style={{ flex: 1 }}
      />

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space.md) + space.sm }]}>
        <View style={styles.dots} accessible accessibilityRole="text" accessibilityLabel={`Sayfa ${index + 1} / ${PAGES.length}`}>
          {PAGES.map((p, i) => {
            const range = [(i - 1) * width, i * width, (i + 1) * width];
            const w = x.interpolate({ inputRange: range, outputRange: [6, 24, 6], extrapolate: 'clamp' });
            const bg = x.interpolate({ inputRange: range, outputRange: [colors.hairlineStrong, colors.primary, colors.hairlineStrong], extrapolate: 'clamp' });
            return <Animated.View key={p.key} style={[styles.dot, { width: w, backgroundColor: bg }]} />;
          })}
        </View>
        <Pressable
          onPress={next}
          accessibilityRole="button"
          accessibilityLabel={last ? 'Başlayalım' : 'Devam'}
          accessibilityHint={last ? 'Giriş ekranına geçer' : `Sayfa ${index + 2} / ${PAGES.length}`}
          style={({ pressed }) => [styles.cta, pressed && { opacity: 0.9, transform: [{ scale: 0.98 }] }]}
        >
          <Text maxFontSizeMultiplier={1.3} style={styles.ctaText}>{last ? 'Başlayalım' : 'Devam'}</Text>
          <Icon name="arrow-right" size={20} color={colors.cream} strokeWidth={2} />
        </Pressable>
      </View>
    </View>
  );
}

const ART = 220;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: layout.gutter, paddingRight: space.xs, paddingTop: space.xs },
  skip: { minWidth: layout.hit, minHeight: layout.hit, paddingHorizontal: space.sm, alignItems: 'center', justifyContent: 'center' },
  skipText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.textSecondary },

  page: { justifyContent: 'center' },
  pageInner: { width: '100%', maxWidth: MAX_W, alignSelf: 'center', paddingHorizontal: layout.gutter + space.sm },
  art: { width: ART, height: ART, alignItems: 'center', justifyContent: 'center', marginBottom: space.xxl, marginLeft: -space.lg },
  ringOuter: { position: 'absolute', width: ART, height: ART, borderRadius: ART / 2, borderWidth: 1, borderColor: colors.hairline },
  ringInner: { position: 'absolute', width: ART * 0.72, height: ART * 0.72, borderRadius: ART, backgroundColor: colors.primarySoft },
  disc: { width: ART * 0.42, height: ART * 0.42, borderRadius: ART, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },

  overline: { ...type.overline, color: colors.accentText },
  title: { fontFamily: fonts.serif, fontSize: 38, lineHeight: 44, letterSpacing: -0.6, color: colors.textStrong, marginTop: space.sm },
  body: { ...type.body, fontSize: 17, lineHeight: 26, color: colors.textSecondary, marginTop: space.md, maxWidth: 340 },

  footer: { width: '100%', maxWidth: MAX_W, alignSelf: 'center', paddingHorizontal: layout.gutter + space.sm, paddingTop: space.md, gap: space.lg },
  dots: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  dot: { height: 6, borderRadius: 3 },
  cta: { height: 56, borderRadius: radius.pill, backgroundColor: colors.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs },
  ctaText: { fontFamily: fonts.bold, fontSize: 16, color: colors.cream },
});
