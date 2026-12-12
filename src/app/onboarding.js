// =============================================================================
// Onboarding — ilk açılış tanıtım sayfaları (Koordinat düzeninin aynısı)
// =============================================================================
// DÜZEN (her sayfa aynı):
//   • Üstte dikey fotoğraf (ekranın ~%70'i, status bar altına kadar), alt %42'si beyaza açılır —
//     fotoğraf ile metin arasında keskin çizgi yok.
//   • Beyaz alanda ortalanmış başlık (**vurgulu** kısım kalın ve yeşil) + açıklama.
//   • Sabit alt bölge: sayfa noktaları + yeşil kapsül buton
//       1. sayfa → "Kaydır ve Başla" (tutamaç sağa sürüklenir, dokunmak da yeter)
//       ara     → "Devam"
//       son     → "Başlayalım" → giriş ekranı
//   • Sağ üstte "Atla" (panelden kapatılabilir).
//
// İçerik panelden: Ayarlar → Açılış & Karşılama → Karşılama Ekranları (app_settings onboarding.config):
// sayfa sayısı (2–8), görsel + odak noktası, sessiz video, başlık (**vurgu**), açıklama, buton metinleri,
// "Atla", özelliğin kapatılması. Ölçüler ve renkler panel önizlemesiyle (.ob-phone*) birebir aynıdır —
// birini değiştiren ikisini de değiştirmeli.
// Kayıt yoksa gömülü sayfalar; görseli olmayan ilk üç sayfada gömülü fotoğraf, sonrakilerde logo görünür.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  FlatList,
  Image,
  PanResponder,
  PixelRatio,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { VideoView, useVideoPlayer } from 'expo-video';

import { BrandLeaf, Icon, Wordmark, haptic } from '../components/ui';
import { HOME_PHOTOS } from '../data/photos';
import { track } from '../lib/analytics';
import { normalizeOnboarding, parseEmphasis, usePublicSetting } from '../lib/appConfig';
import { fillItem, useLoyaltyItem } from '../lib/loyaltyItem';
import { useAppStore } from '../state/AppState';
import { colors, fonts, isDark } from '../theme';
import { t } from '../i18n';

// Panel önizlemesi (.ob-phone*) ile aynı değerler.
const OB = {
  background: colors.bg, // Luxury Dark zemin #17221B
  text: colors.textStrong,
  textMuted: colors.textSecondary, // koyu zeminde 7.6:1
  accent: colors.primary, // **vurgu**
  button: colors.primary,
  buttonText: colors.textOnPrimary,
  dotActive: colors.primary,
  dotInactive: 'rgba(247,243,234,0.22)',
  placeholder: colors.surface,
  title: { fontSize: 26, lineHeight: 32 },
  body: { fontSize: 13, lineHeight: 18 },
  imageRatio: 0.7,
  fadeRatio: 0.42,
  buttonHeight: 54,
};
const MARGIN = 24;
const MAX_CONTENT = 480;
const MAX_SCALE = 1.3;
const DOTS_H = 7;
const ND = Platform.OS !== 'web';

// Panel varsayılanlarıyla aynı (serentycafe-landing/panel SplashSettings DEFAULT_ONBOARDING).
const DEFAULT_SLIDES = [
  {
    title: t('Acele etmeyenler\niçin bir **köşe**'),
    text: t('Şelalelerin ve defne ağaçlarının gölgesinde; taze kahve, ev yapımı lezzetler ve seni bekleyen sakin bir masa.'),
    alt: t("Harbiye'de defne ağaçları arasında Serenity Cafe"),
  },
  {
    title: t('Her fincan\n**özenle**'),
    text: t('Çekirdeklerimizi taze öğütüyor, her fincanı elde hazırlıyoruz. Serenity Latte’den defne-ıhlamura bütün menü cebinde.'),
    alt: t('Barista tezgâhında elde hazırlanan kahve'),
  },
  {
    title: t('Her {urun}\nbir **yaprak**'),
    text: t('Kasada kartını okut, yaprakları topla. Kart dolunca bir {urun} bizden; çark ve oyunlarla çok daha fazlası.'),
    alt: t('Huzur Kartı ve kahve fincanı'),
  },
];
// Görsel yüklenmemiş sayfada gömülü fotoğraf (panel BUNDLED_PHOTOS ile aynı sıra); yoksa logo.
const BUNDLED = [HOME_PHOTOS.s3, HOME_PHOTOS.s1, HOME_PHOTOS.s4];
const DEFAULT_LABELS = { swipe: t('Kaydır ve Başla'), continue: t('Devam'), finish: t('Başlayalım'), skip: t('Atla') };

const plain = (s) => String(s || '').replace(/\*\*/g, '').replace(/\s*\n\s*/g, ' ');

// Metinlerdeki {urun…} yer tutucuları panelde seçilen sadakat ödül ürünüyle doldurulur.
function slidesFrom(cfg, item) {
  const src = cfg?.slides?.length ? cfg.slides : DEFAULT_SLIDES.map((s) => ({ ...s, imageUrl: null, videoUrl: null }));
  return src.map((s, i) => ({
    key: `p${i}`,
    uri: s.imageUrl || null,
    bundled: s.imageUrl ? null : BUNDLED[i] || null,
    videoUrl: s.videoUrl || null,
    focus: s.focus,
    title: fillItem(s.title, item),
    text: fillItem(s.text, item),
    alt: fillItem(s.alt || plain(s.title), item),
  }));
}

function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled?.().then(setReduce).catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', setReduce);
    return () => sub?.remove?.();
  }, []);
  return reduce;
}

export default function Onboarding() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reduce = useReduceMotion();
  const listRef = useRef(null);
  const raw = usePublicSetting('onboarding.config');
  const cfg = useMemo(() => normalizeOnboarding(raw), [raw]);
  const item = useLoyaltyItem();
  const slides = useMemo(() => slidesFrom(cfg, item), [cfg, item]);
  const labels = {
    swipe: fillItem(cfg?.labels.swipe || DEFAULT_LABELS.swipe, item),
    continue: fillItem(cfg?.labels.continue || DEFAULT_LABELS.continue, item),
    finish: fillItem(cfg?.labels.finish || DEFAULT_LABELS.finish, item),
    skip: fillItem(cfg?.labels.skip || DEFAULT_LABELS.skip, item),
  };
  const showSkip = cfg ? cfg.showSkip : true;
  const [index, setIndex] = useState(0);
  const last = index >= slides.length - 1;

  const contentWidth = Math.min(width - MARGIN * 2, MAX_CONTENT);
  const margin = (width - contentWidth) / 2;

  const finish = useCallback(
    (skipped) => {
      track('onboarding_done', { skipped, at: index + 1, of: slides.length });
      useAppStore.getState().setPrefs({ onboarded: true });
      router.replace('/login');
    },
    [index, slides.length],
  );

  // Panelden kapatıldıysa beklemeden girişe geç.
  const disabled = cfg?.enabled === false;
  useEffect(() => {
    if (disabled) {
      useAppStore.getState().setPrefs({ onboarded: true });
      router.replace('/login');
    }
  }, [disabled]);

  // Sayfa sayısı panelden azalırsa geçerli sayfa taşmasın.
  useEffect(() => {
    if (index > slides.length - 1) setIndex(slides.length - 1);
  }, [index, slides.length]);

  const goTo = useCallback(
    (i) => {
      listRef.current?.scrollToOffset({ offset: i * width, animated: !reduce });
      // Programlı kaydırmada iOS onMomentumScrollEnd çağırmıyor: gösterge ve buton hemen güncellensin.
      setIndex(i);
    },
    [width, reduce],
  );

  // Döndürmede (iPad) sayfa genişliği değişir: geçerli sayfaya yeniden hizala, yarım kalmasın.
  useEffect(() => {
    listRef.current?.scrollToOffset({ offset: index * width, animated: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- yalnız genişlik değişince
  }, [width]);

  const next = useCallback(() => {
    if (last) finish(false);
    else goTo(index + 1);
  }, [last, finish, goTo, index]);

  // --- Dikey ölçüler: alt bölge + en az 2 satır başlık ve 2 satır açıklama; fotoğraf gerekirse kısalır.
  const bottomPad = insets.bottom + 16;
  const bottomRegion = DOTS_H + 16 + OB.buttonHeight;
  const scale = Math.min(PixelRatio.getFontScale(), MAX_SCALE);
  const textMin = (2 * OB.title.lineHeight + 12 + 2 * OB.body.lineHeight) * scale;
  const reserved = bottomPad + bottomRegion + 24 + 8 + textMin;
  const imageH = Math.max(height * 0.34, Math.min(height * OB.imageRatio, height - reserved));

  const renderItem = useCallback(
    ({ item, index: i }) => (
      <View style={{ width, height, backgroundColor: OB.background }}>
        <SlideImage item={item} width={width} height={imageH} active={i === index} near={Math.abs(i - index) <= 1} reduce={reduce} />
        <View style={{ flex: 1, paddingHorizontal: margin, paddingTop: 8 }}>
          <SlideText title={item.title} text={item.text} bodyWidth={contentWidth * 0.86} />
        </View>
      </View>
    ),
    [width, height, imageH, index, reduce, margin, contentWidth],
  );

  if (disabled) return <View style={{ flex: 1, backgroundColor: OB.background }} />;

  return (
    <View style={{ flex: 1, backgroundColor: OB.background }}>
      <StatusBar style={colors.statusBar} />
      <FlatList
        ref={listRef}
        data={slides}
        keyExtractor={(s) => s.key}
        renderItem={renderItem}
        extraData={`${imageH}:${index}:${reduce}`}
        horizontal
        pagingEnabled
        bounces={false}
        overScrollMode="never"
        showsHorizontalScrollIndicator={false}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        onMomentumScrollEnd={(e) => {
          const i = Math.round(e.nativeEvent.contentOffset.x / width);
          setIndex(Math.max(0, Math.min(slides.length - 1, i)));
        }}
      />

      {/* Fotoğraf durum çubuğunun altına uzanır: saat/pil simgeleri her fotoğrafta okunsun diye üstte temaya uygun ince geçiş */}
      <LinearGradient
        pointerEvents="none"
        colors={isDark ? ['rgba(15,23,18,0.7)', 'rgba(15,23,18,0)'] : ['rgba(246,242,233,0.85)', 'rgba(246,242,233,0)']}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top + 28 }}
      />

      {showSkip && !last ? (
        <Pressable
          onPress={() => finish(true)}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={labels.skip}
          style={[styles.skip, { top: insets.top + 12, right: margin }]}
        >
          <Text maxFontSizeMultiplier={MAX_SCALE} style={styles.skipText}>{labels.skip}</Text>
        </Pressable>
      ) : null}

      {/* Alt sabit bölge: noktalar + buton; sayfalarla birlikte kaymaz. */}
      <View pointerEvents="box-none" style={[styles.bottom, { left: margin, right: margin, bottom: bottomPad }]}>
        <View style={{ marginBottom: 16 }}>
          <Dots count={slides.length} index={index} reduce={reduce} />
        </View>
        {index === 0 && slides.length > 1 ? (
          <SwipeToStart label={labels.swipe} onComplete={next} width={contentWidth} reduce={reduce} />
        ) : (
          <PrimaryButton
            title={last ? labels.finish : labels.continue}
            onPress={next}
            width={contentWidth}
            reduce={reduce}
            accessibilityHint={last ? t('Giriş ekranına geçer') : t('Sonraki sayfaya geçer')}
          />
        )}
      </View>
    </View>
  );
}

// -----------------------------------------------------------------------------
// Fotoğraf: cover + panel odak noktası, alt kısmı beyaza açılır; sessiz video isteğe bağlı.
// -----------------------------------------------------------------------------
function SlideImage({ item, width, height, active, near, reduce }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [item.uri]);
  const remote = !!item.uri && !failed;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={item.alt} style={[styles.image, { width, height }]}>
      {remote ? (
        <FocusPhoto uri={item.uri} focus={item.focus} width={width} height={height} onError={() => setFailed(true)} />
      ) : item.bundled ? (
        // Ölçü açıkça verilir: absoluteFill iPad yatayda görseli yarı genişlikte bırakıyordu.
        <Image key={`${Math.round(width)}x${Math.round(height)}`} source={item.bundled} resizeMode="cover" style={{ position: 'absolute', top: 0, left: 0, width, height }} accessible={false} />
      ) : (
        <View style={{ marginBottom: height * OB.fadeRatio * 0.5, marginTop: height * 0.08 }}>
          <Wordmark size="lg" align="center" />
        </View>
      )}
      {item.videoUrl && near && !reduce && Platform.OS !== 'web' ? <SlideVideo url={item.videoUrl} active={active} width={width} height={height} /> : null}
      <LinearGradient
        pointerEvents="none"
        colors={isDark ? ['rgba(23,34,27,0)', 'rgba(23,34,27,0.5)', 'rgba(23,34,27,0.9)', colors.bg] : ['rgba(246,242,233,0)', 'rgba(246,242,233,0.45)', 'rgba(246,242,233,0.88)', colors.bg]}
        locations={[0, 0.4, 0.78, 1]}
        style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: height * OB.fadeRatio }}
      />
    </View>
  );
}

/** Uzak görsel, panelde seçilen odak noktası kadrajda kalacak biçimde kırpılır (CSS object-position ile aynı hesap). */
function FocusPhoto({ uri, focus, width, height, onError }) {
  const [size, setSize] = useState(null);
  const o = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let alive = true;
    Image.getSize(uri, (w, h) => alive && setSize({ w, h }), () => alive && onError?.());
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uri]);
  const show = () => Animated.timing(o, { toValue: 1, duration: 250, useNativeDriver: ND }).start();
  if (!size) return null;
  const k = Math.max(width / size.w, height / size.h);
  const w = size.w * k;
  const h = size.h * k;
  const left = (width - w) * ((focus?.x ?? 50) / 100);
  const top = (height - h) * ((focus?.y ?? 50) / 100);
  return (
    <Animated.Image
      source={{ uri }}
      onLoad={show}
      onError={onError}
      accessible={false}
      style={{ position: 'absolute', left, top, width: w, height: h, opacity: o }}
    />
  );
}

/** Sessiz, döngülü video; fotoğraf poster olarak altta kalır. Yalnız görünen sayfada oynar. */
function SlideVideo({ url, active, width, height }) {
  const [ready, setReady] = useState(false);
  const player = useVideoPlayer(url, (p) => {
    p.loop = true;
    p.muted = true;
    p.audioMixingMode = 'mixWithOthers';
  });
  useEffect(() => {
    const sub = player.addListener('statusChange', ({ status }) => status === 'readyToPlay' && setReady(true));
    return () => sub.remove();
  }, [player]);
  useEffect(() => {
    try {
      if (active) player.play();
      else player.pause();
    } catch {
      // video oynatılamazsa fotoğraf kalır
    }
  }, [active, player]);
  return (
    <VideoView
      player={player}
      style={{ position: 'absolute', top: 0, left: 0, width, height, opacity: ready ? 1 : 0 }}
      contentFit="cover"
      nativeControls={false}
      allowsPictureInPicture={false}
      pointerEvents="none"
    />
  );
}

// -----------------------------------------------------------------------------
// Metin: ortalanmış başlık (düz kısım Regular, **vurgu** Bold + yeşil) ve açıklama
// -----------------------------------------------------------------------------
function SlideText({ title, text, bodyWidth }) {
  const parts = useMemo(() => parseEmphasis(title), [title]);
  return (
    <View style={{ alignItems: 'center' }}>
      <Text accessibilityRole="header" accessibilityLabel={plain(title)} maxFontSizeMultiplier={MAX_SCALE} style={styles.title}>
        {parts.map((p, i) => (p.bold ? <Text key={i} style={styles.titleBold}>{p.text}</Text> : p.text))}
      </Text>
      {text ? (
        <Text maxFontSizeMultiplier={MAX_SCALE} style={[styles.body, { maxWidth: bodyWidth }]}>
          {text}
        </Text>
      ) : null}
    </View>
  );
}

// -----------------------------------------------------------------------------
// Sayfa noktaları: aktif nokta koyu ve geniş
// -----------------------------------------------------------------------------
function Dot({ active, reduce }) {
  const p = useRef(new Animated.Value(active ? 1 : 0)).current;
  useEffect(() => {
    if (reduce) p.setValue(active ? 1 : 0);
    else Animated.timing(p, { toValue: active ? 1 : 0, duration: 250, useNativeDriver: false }).start();
  }, [active, reduce, p]);
  const w = p.interpolate({ inputRange: [0, 1], outputRange: [DOTS_H, 22] });
  const bg = p.interpolate({ inputRange: [0, 1], outputRange: [OB.dotInactive, OB.dotActive] });
  return <Animated.View style={{ height: DOTS_H, borderRadius: DOTS_H / 2, width: w, backgroundColor: bg }} />;
}

function Dots({ count, index, reduce }) {
  return (
    <View accessible accessibilityLabel={t('Sayfa {n} / {count}', { n: index + 1, count })} style={styles.dots}>
      {Array.from({ length: count }, (_, i) => (
        <Dot key={i} active={i === index} reduce={reduce} />
      ))}
    </View>
  );
}

// -----------------------------------------------------------------------------
// Kapsül buton ("Devam" / "Başlayalım"): basınca hafif küçülür
// -----------------------------------------------------------------------------
function PrimaryButton({ title, onPress, width, reduce, accessibilityHint }) {
  const s = useRef(new Animated.Value(1)).current;
  const to = (v, d) => Animated.timing(s, { toValue: v, duration: d, useNativeDriver: ND }).start();
  return (
    <Pressable
      onPress={() => {
        haptic('select');
        onPress?.();
      }}
      onPressIn={() => !reduce && to(0.97, 90)}
      onPressOut={() => to(1, 140)}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={accessibilityHint}
    >
      <Animated.View style={[styles.button, { width, transform: [{ scale: s }] }]}>
        <Text numberOfLines={1} maxFontSizeMultiplier={MAX_SCALE} style={styles.buttonText}>
          {title}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

// -----------------------------------------------------------------------------
// Kaydır ve Başla: soldaki beyaz tutamaç sağa sürüklenir. %60'ı geçerse ya da hızlı fırlatılırsa
// tamamlanır, aksi hâlde sekmeden başa döner. Dokunmak da tamamlar; ekran okuyucuda "button".
// -----------------------------------------------------------------------------
const PAD = 4;
const KNOB_RATIO = 1.6;

function SwipeToStart({ label, onComplete, width, reduce }) {
  const h = OB.buttonHeight;
  const knobH = h - PAD * 2;
  const knobW = Math.round(knobH * KNOB_RATIO);
  const max = Math.max(0, width - knobW - PAD * 2);

  const x = useRef(new Animated.Value(0)).current;
  const cur = useRef(0);
  const origin = useRef(0);
  const done = useRef(false);
  const doneCb = useRef(onComplete);
  useEffect(() => {
    doneCb.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    const id = x.addListener(({ value }) => {
      cur.current = value;
    });
    return () => x.removeListener(id);
  }, [x]);

  const complete = useCallback(
    (duration) => {
      if (done.current) return;
      done.current = true;
      haptic('select');
      Animated.timing(x, { toValue: max, duration: reduce ? 0 : duration, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start(
        ({ finished }) => finished && doneCb.current?.(),
      );
    },
    [x, max, reduce],
  );

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 8,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          origin.current = cur.current;
        },
        onPanResponderMove: (_, g) => {
          if (done.current) return;
          x.setValue(Math.min(max, Math.max(0, origin.current + g.dx)));
        },
        onPanResponderRelease: (_, g) => {
          if (done.current) return;
          const tap = Math.abs(g.dx) < 6 && Math.abs(g.dy) < 6;
          if (tap) return complete(220);
          if (cur.current > max * 0.6 || Math.abs(g.vx) > 0.9) return complete(160);
          Animated.timing(x, { toValue: 0, duration: reduce ? 0 : 220, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
        },
        onPanResponderTerminate: () => {
          if (!done.current) Animated.timing(x, { toValue: 0, duration: 220, useNativeDriver: false }).start();
        },
      }),
    [x, max, reduce, complete],
  );

  const fade = x.interpolate({ inputRange: [0, max * 0.6 || 1], outputRange: [1, 0], extrapolate: 'clamp' });

  return (
    <View
      {...pan.panHandlers}
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={t('Tanıtıma başlar')}
      accessibilityActions={[{ name: 'activate' }]}
      onAccessibilityAction={(e) => e.nativeEvent.actionName === 'activate' && doneCb.current?.()}
      style={[styles.swipe, { width }]}
    >
      <Animated.View pointerEvents="none" style={[styles.swipeLabel, { left: knobW + PAD * 2, right: PAD * 2 + 40, opacity: fade }]}>
        <Text numberOfLines={1} maxFontSizeMultiplier={MAX_SCALE} style={styles.buttonText}>
          {label}
        </Text>
      </Animated.View>

      <Animated.View pointerEvents="none" style={[styles.arrows, { opacity: fade }]}>
        {[0.35, 0.6, 1].map((o, i) => (
          <Icon key={i} name="chevron-right" size={18} color={OB.buttonText} strokeWidth={2.25} style={{ opacity: o, marginLeft: i ? -8 : 0 }} />
        ))}
      </Animated.View>

      <Animated.View pointerEvents="none" style={[styles.knob, { width: knobW, height: knobH, borderRadius: knobH / 2, transform: [{ translateX: x }] }]}>
        <BrandLeaf size={knobH - 14} color={OB.button} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  image: { overflow: 'hidden', backgroundColor: OB.placeholder, alignItems: 'center', justifyContent: 'center' },
  title: { ...OB.title, fontFamily: fonts.regular, color: OB.text, textAlign: 'center' },
  titleBold: { fontFamily: fonts.bold, color: OB.accent },
  body: { ...OB.body, fontFamily: fonts.regular, color: OB.textMuted, textAlign: 'center', marginTop: 12 },

  skip: { position: 'absolute', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999, backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.glassBorder },
  skipText: { fontSize: 13, lineHeight: 19, fontFamily: fonts.bold, color: OB.text },

  bottom: { position: 'absolute', alignItems: 'center' },
  dots: { flexDirection: 'row', justifyContent: 'center', columnGap: 8 },

  button: { height: OB.buttonHeight, borderRadius: OB.buttonHeight / 2, backgroundColor: OB.button, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  buttonText: { fontSize: 16, lineHeight: 22, fontFamily: fonts.bold, color: OB.buttonText },

  swipe: { height: OB.buttonHeight, borderRadius: OB.buttonHeight / 2, backgroundColor: OB.button, justifyContent: 'center' },
  swipeLabel: { position: 'absolute', alignItems: 'center' },
  arrows: { position: 'absolute', right: PAD * 4, flexDirection: 'row' },
  knob: { position: 'absolute', left: PAD, backgroundColor: OB.buttonText, alignItems: 'center', justifyContent: 'center' },
});
