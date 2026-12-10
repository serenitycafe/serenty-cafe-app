// Tanıtım: işletmeyi anlatan üç sayfa. Üstte tam genişlik fotoğraf (sayfalar arasında yumuşak geçiş ve hafif
// yakınlaşma), altta fotoğrafın üzerine binen krem panel: üst etiket, serif başlık, kısa tanıtım metni.
// İkon kullanılmaz; ilerleme uzayan noktalarla, eylem tek birincil düğmeyle verilir.
import { useRef, useState } from 'react';
import { Animated, FlatList, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, PageDots, Scrim, Wordmark, haptic } from '../components/ui';
import { STAMP_GOAL } from '../data/catalog';
import { HOME_PHOTOS } from '../data/photos';
import { useAppStore } from '../state/AppState';
import { colors, fonts, layout, radius, space, type } from '../theme';

const PAGES = [
  {
    key: 'place',
    photo: HOME_PHOTOS.s3,
    overline: 'Harbiye · Hatay',
    title: 'Acele etmeyenler\niçin bir köşe',
    body: 'Şelalelerin ve defne ağaçlarının gölgesinde; taze kahve, ev yapımı lezzetler ve seni bekleyen sakin bir masa.',
  },
  {
    key: 'craft',
    photo: HOME_PHOTOS.s1,
    overline: 'Barista’dan',
    title: 'Her fincan\nözenle',
    body: 'Çekirdeklerimizi taze öğütüyor, her fincanı elde hazırlıyoruz. Serenity Latte’den defne-ıhlamura bütün menü cebinde.',
  },
  {
    key: 'card',
    photo: HOME_PHOTOS.s4,
    overline: 'Huzur Kartı',
    title: 'Her kahve\nbir yaprak',
    body: `Kasada kartını okut, yaprakları topla. ${STAMP_GOAL} yaprakta bir kahve bizden; çark ve oyunlarla çok daha fazlası.`,
  },
];

const MAX_W = 520;
const AnimatedFlatList = Animated.createAnimatedComponent(FlatList);

export default function Onboarding() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(0);
  const listRef = useRef(null);
  const x = useRef(new Animated.Value(0)).current;
  const last = index === PAGES.length - 1;

  // Küçük ekranlarda fotoğraf alanı kısalır; metin her zaman düğmenin üstünde kalır.
  const photoH = Math.round(height * (height < 720 ? 0.47 : 0.55));
  const sheetTop = photoH - radius.xl;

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
    <View style={styles.root}>
      <StatusBar style="light" />

      {/* Fotoğraflar: sıradaki fotoğraf kaydırdıkça üstte belirir ve hafifçe yerine oturur */}
      <View style={[styles.photos, { height: photoH }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {PAGES.map((p, i) => {
          const opacity = i === 0 ? 1 : x.interpolate({ inputRange: [(i - 1) * width, i * width], outputRange: [0, 1], extrapolate: 'clamp' });
          const scale = x.interpolate({ inputRange: [(i - 1) * width, i * width, (i + 1) * width], outputRange: [1.12, 1, 1.04], extrapolate: 'clamp' });
          return <Animated.Image key={p.key} source={p.photo} resizeMode="cover" style={[StyleSheet.absoluteFill, { opacity, transform: [{ scale }] }]} />;
        })}
        <Scrim position="top" style={{ height: insets.top + 96 }} />
      </View>

      {/* Krem panel */}
      <View style={[styles.sheet, { top: sheetTop }]} />

      {/* Kaydırılan içerik: fotoğraf alanı da kaydırılabilir, metin panelin üstünde */}
      <AnimatedFlatList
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
        renderItem={({ item, index: i }) => <Page p={item} i={i} width={width} top={sheetTop} x={x} />}
        style={StyleSheet.absoluteFill}
      />

      {/* Üst çubuk: fotoğraf üzerinde marka ve atla */}
      <View style={[styles.topBar, { paddingTop: insets.top + space.xs }]} pointerEvents="box-none">
        <Wordmark size="sm" tone="light" />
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

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space.md) + space.sm }]} pointerEvents="box-none">
        <View style={styles.footerInner}>
        <View accessible accessibilityRole="text" accessibilityLabel={`Sayfa ${index + 1} / ${PAGES.length}`}>
          <PageDots count={PAGES.length} x={x} step={width} />
        </View>
        <Button
          title={last ? 'Başlayalım' : 'Devam'}
          onPress={next}
          accessibilityHint={last ? 'Giriş ekranına geçer' : `Sayfa ${index + 2} / ${PAGES.length}`}
        />
        </View>
      </View>
    </View>
  );
}

function Page({ p, i, width, top, x }) {
  const range = [(i - 1) * width, i * width, (i + 1) * width];
  const opacity = x.interpolate({ inputRange: [(i - 0.6) * width, i * width, (i + 0.6) * width], outputRange: [0, 1, 0], extrapolate: 'clamp' });
  const shift = x.interpolate({ inputRange: range, outputRange: [width * 0.18, 0, -width * 0.18], extrapolate: 'clamp' });
  return (
    <View style={{ width, paddingTop: top + space.xxl }}>
      <Animated.View style={[styles.text, { opacity, transform: [{ translateX: shift }] }]}>
        <Text maxFontSizeMultiplier={1.3} style={styles.overline}>{p.overline.toLocaleUpperCase('tr-TR')}</Text>
        <Text maxFontSizeMultiplier={1.2} accessibilityRole="header" style={styles.title}>{p.title}</Text>
        <Text maxFontSizeMultiplier={1.3} style={styles.body}>{p.body}</Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  photos: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden', backgroundColor: colors.surfaceOat },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: colors.bg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl },

  topBar: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: layout.gutter, paddingRight: space.xs },
  skip: { minWidth: layout.hit, minHeight: layout.hit, paddingHorizontal: space.sm, alignItems: 'center', justifyContent: 'center' },
  skipText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.textOnPhoto },

  text: { width: '100%', maxWidth: MAX_W, alignSelf: 'center', paddingHorizontal: layout.gutter + space.xxs },
  overline: { ...type.overline, textTransform: 'none', color: colors.accentText },
  title: { fontFamily: fonts.serif, fontSize: 32, lineHeight: 38, letterSpacing: -0.4, color: colors.textStrong, marginTop: space.sm },
  body: { ...type.body, lineHeight: 25, color: colors.textSecondary, marginTop: space.sm },

  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
  footerInner: { width: '100%', maxWidth: MAX_W, paddingHorizontal: layout.gutter + space.xxs, gap: space.lg },
});
