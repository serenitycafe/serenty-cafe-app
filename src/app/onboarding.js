// Tanıtım: işletmeyi anlatan sayfalar. Üstte tam genişlik fotoğraf (sayfalar arasında yumuşak geçiş ve hafif
// yakınlaşma), altta fotoğrafın üzerine binen krem panel: üst etiket, serif başlık, kısa tanıtım metni.
// İkon kullanılmaz; ilerleme uzayan noktalarla, eylem tek birincil düğmeyle verilir.
//
// İçerik panelden yönetilir (Ayarlar → Açılış & Karşılama → Karşılama Ekranları, app_settings
// onboarding.config): sayfa sayısı (2–8), görsel + odak noktası, isteğe bağlı sessiz video, başlık
// (**vurgu**), açıklama, buton metinleri, "Atla" ve özelliğin tamamen kapatılması. Kayıt yoksa
// aşağıdaki gömülü sayfalar gösterilir; görseli yüklenmemiş sayfada gömülü fotoğraf kullanılır.
import { useEffect, useRef, useState } from 'react';
import { Animated, FlatList, Image, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { VideoView, useVideoPlayer } from 'expo-video';

import { Button, PageDots, Scrim, Wordmark, haptic } from '../components/ui';
import { STAMP_GOAL } from '../data/catalog';
import { HOME_PHOTOS } from '../data/photos';
import { normalizeOnboarding, parseEmphasis, usePublicSetting } from '../lib/appConfig';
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
// Panel sayfasında görsel yoksa sıradaki gömülü fotoğraf.
const FALLBACK_PHOTOS = [HOME_PHOTOS.s3, HOME_PHOTOS.s1, HOME_PHOTOS.s4, HOME_PHOTOS.s2, HOME_PHOTOS.s5];

const MAX_W = 520;
const AnimatedFlatList = Animated.createAnimatedComponent(FlatList);

function pagesFrom(cfg) {
  if (!cfg?.slides?.length) return PAGES;
  return cfg.slides.map((s, i) => ({
    key: `p${i}`,
    photo: s.imageUrl ? { uri: s.imageUrl } : FALLBACK_PHOTOS[i % FALLBACK_PHOTOS.length],
    remote: !!s.imageUrl,
    focus: s.focus,
    videoUrl: s.videoUrl,
    alt: s.alt,
    overline: '',
    title: s.title,
    body: s.text,
  }));
}

export default function Onboarding() {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const cfg = normalizeOnboarding(usePublicSetting('onboarding.config'));
  const pages = pagesFrom(cfg);
  const [index, setIndex] = useState(0);
  const listRef = useRef(null);
  const x = useRef(new Animated.Value(0)).current;
  const last = index === pages.length - 1;
  const showSkip = cfg ? cfg.showSkip : true;
  const labels = { continue: cfg?.labels.continue || 'Devam', finish: cfg?.labels.finish || 'Başlayalım', skip: cfg?.labels.skip || 'Atla' };

  // Küçük ekranlarda fotoğraf alanı kısalır; metin her zaman düğmenin üstünde kalır.
  const photoH = Math.round(height * (height < 720 ? 0.47 : 0.55));
  const sheetTop = photoH - radius.xl;

  const finish = () => {
    useAppStore.getState().setPrefs({ onboarded: true });
    router.replace('/login');
  };

  // Panelden kapatıldıysa yeni kullanıcı doğrudan giriş ekranına gider.
  const disabled = cfg?.enabled === false;
  useEffect(() => {
    if (disabled) finish();
  }, [disabled]);

  // Sayfa sayısı panelden azalırsa geçerli sayfa taşmasın.
  useEffect(() => {
    if (index > pages.length - 1) setIndex(pages.length - 1);
  }, [index, pages.length]);

  const next = () => {
    haptic('select');
    if (last) return finish();
    const i = index + 1;
    listRef.current?.scrollToOffset({ offset: i * width, animated: true });
    setIndex(i);
  };

  if (disabled) return <View style={styles.root} />;

  return (
    <View style={styles.root}>
      <StatusBar style="light" />

      {/* Fotoğraflar: sıradaki fotoğraf kaydırdıkça üstte belirir ve hafifçe yerine oturur */}
      <View style={[styles.photos, { height: photoH }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {pages.map((p, i) => {
          const opacity = i === 0 ? 1 : x.interpolate({ inputRange: [(i - 1) * width, i * width], outputRange: [0, 1], extrapolate: 'clamp' });
          const scale = x.interpolate({ inputRange: [(i - 1) * width, i * width, (i + 1) * width], outputRange: [1.12, 1, 1.04], extrapolate: 'clamp' });
          return (
            <Animated.View key={p.key} style={[StyleSheet.absoluteFill, { opacity, transform: [{ scale }] }]}>
              {p.remote ? <FocusPhoto uri={p.photo.uri} focus={p.focus} width={width} height={photoH} /> : <Image source={p.photo} resizeMode="cover" style={StyleSheet.absoluteFill} />}
              {p.videoUrl && Platform.OS !== 'web' ? <SlideVideo url={p.videoUrl} active={i === index} /> : null}
            </Animated.View>
          );
        })}
        <Scrim position="top" style={{ height: insets.top + 96 }} />
      </View>

      {/* Krem panel */}
      <View style={[styles.sheet, { top: sheetTop }]} />

      {/* Kaydırılan içerik: fotoğraf alanı da kaydırılabilir, metin panelin üstünde */}
      <AnimatedFlatList
        ref={listRef}
        data={pages}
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
            if (i !== index && i >= 0 && i < pages.length) setIndex(i);
          },
        })}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        renderItem={({ item, index: i }) => <Page p={item} i={i} width={width} top={sheetTop} x={x} />}
        style={StyleSheet.absoluteFill}
      />

      {/* Üst çubuk: fotoğraf üzerinde marka ve atla */}
      <View style={[styles.topBar, { paddingTop: insets.top + space.xs }]} pointerEvents="box-none">
        <Wordmark size="sm" tone="light" />
        {showSkip ? (
          <Pressable
            onPress={finish}
            disabled={last}
            accessibilityRole="button"
            accessibilityLabel="Tanıtımı atla"
            accessibilityElementsHidden={last}
            hitSlop={8}
            style={[styles.skip, last && { opacity: 0 }]}
          >
            <Text maxFontSizeMultiplier={1.3} style={styles.skipText}>{labels.skip}</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space.md) + space.sm }]} pointerEvents="box-none">
        <View style={styles.footerInner}>
        <View accessible accessibilityRole="text" accessibilityLabel={`Sayfa ${index + 1} / ${pages.length}`}>
          <PageDots count={pages.length} x={x} step={width} />
        </View>
        <Button
          title={last ? labels.finish : labels.continue}
          onPress={next}
          accessibilityHint={last ? 'Giriş ekranına geçer' : `Sayfa ${index + 2} / ${pages.length}`}
        />
        </View>
      </View>
    </View>
  );
}

/**
 * Uzak görsel, panelde seçilen odak noktası kadrajda kalacak biçimde "cover" kırpılır
 * (CSS object-position ile aynı hesap: taşan kısım odak oranında iki yana paylaştırılır).
 */
function FocusPhoto({ uri, focus, width, height }) {
  const [size, setSize] = useState(null);
  useEffect(() => {
    let alive = true;
    Image.getSize(
      uri,
      (w, h) => alive && setSize({ w, h }),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [uri]);
  if (!size) return <Image source={{ uri }} resizeMode="cover" style={StyleSheet.absoluteFill} />;
  const scale = Math.max(width / size.w, height / size.h);
  const w = size.w * scale;
  const h = size.h * scale;
  const left = (width - w) * ((focus?.x ?? 50) / 100);
  const top = (height - h) * ((focus?.y ?? 50) / 100);
  return <Image source={{ uri }} style={{ position: 'absolute', left, top, width: w, height: h }} />;
}

/** Sessiz, döngülü arka plan videosu; fotoğraf poster olarak altta kalır. Yalnız görünen sayfada oynar. */
function SlideVideo({ url, active }) {
  const player = useVideoPlayer(url, (p) => {
    p.loop = true;
    p.muted = true;
  });
  useEffect(() => {
    try {
      if (active) player.play();
      else player.pause();
    } catch {
      // video oynatılamazsa fotoğraf kalır
    }
  }, [active, player]);
  return <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="cover" nativeControls={false} pointerEvents="none" />;
}

function Title({ text }) {
  const parts = parseEmphasis(text);
  return (
    <Text maxFontSizeMultiplier={1.2} accessibilityRole="header" style={styles.title}>
      {parts.map((p, i) => (p.bold ? <Text key={i} style={styles.titleBold}>{p.text}</Text> : p.text))}
    </Text>
  );
}

function Page({ p, i, width, top, x }) {
  const range = [(i - 1) * width, i * width, (i + 1) * width];
  const opacity = x.interpolate({ inputRange: [(i - 0.6) * width, i * width, (i + 0.6) * width], outputRange: [0, 1, 0], extrapolate: 'clamp' });
  const shift = x.interpolate({ inputRange: range, outputRange: [width * 0.18, 0, -width * 0.18], extrapolate: 'clamp' });
  return (
    <View style={{ width, paddingTop: top + space.xxl }}>
      <Animated.View style={[styles.text, { opacity, transform: [{ translateX: shift }] }]}>
        {p.overline ? <Text maxFontSizeMultiplier={1.3} style={styles.overline}>{p.overline.toLocaleUpperCase('tr-TR')}</Text> : null}
        <Title text={p.title} />
        {p.body ? <Text maxFontSizeMultiplier={1.3} style={styles.body}>{p.body}</Text> : null}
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
  overline: { ...type.overline, textTransform: 'none', color: colors.accentText, marginBottom: space.sm },
  title: { fontFamily: fonts.serif, fontSize: 32, lineHeight: 38, letterSpacing: -0.4, color: colors.textStrong },
  titleBold: { fontFamily: fonts.serifBlack, color: colors.primary },
  body: { ...type.body, lineHeight: 25, color: colors.textSecondary, marginTop: space.sm },

  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
  footerInner: { width: '100%', maxWidth: MAX_W, paddingHorizontal: layout.gutter + space.xxs, gap: space.lg },
});
