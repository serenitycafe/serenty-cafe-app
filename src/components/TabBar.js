import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { router } from 'expo-router';
import { colors, isDark, elevation, fonts, layout, motion, radius, space } from '../theme';
import { useApp } from '../state/AppState';
import { capTr, fillItem, useLoyaltyItem } from '../lib/loyaltyItem';
import { Icon, PressableScale, T, haptic } from './ui';
import CardSheet, { useReduceMotion } from './CardSheet';
import { t } from '../i18n';

const ND = Platform.OS !== 'web';
const ICONS = { index: 'house', games: 'gamepad-2', rate: 'star', fal: 'moon' };

// Ölçüler. Çubuğun satır yüksekliği layout.tabBarHeight'tır (Screen tabBar aynı değeri kullanır).
// Ortadaki düğme çubuğun üst kenarından LIFT kadar taşar; LIFT ≤ space.xl olduğu için
// Screen'in alt boşluğu (tabBarHeight + güvenli alan + space.xl) taşan kısmı da karşılar.
const BAR = layout.tabBarHeight; // 64 — yüzen kapsül
const FAB = 60; // yeşil daire + zemin rengi yaka (dış çap)
const COLLAR = 4;
const LIFT = 20; // düğmenin kapsülden taşan kısmı (etiket düğmenin altında kalır)
const SIDE = 16; // kapsülün ekran kenarına uzaklığı
const BAR_MAX = 520; // geniş ekranda (iPad) kapsülün en fazla genişliği
const LABEL_H = 15;
const LABEL_PAD = 1; // etiketlerin alt boşluğu (satır içinde)

/* ------------------------------------------------------------ sekme */

function Item({ route, label, focused, onPress, dot }) {
  const v = useRef(new Animated.Value(focused ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: focused ? 1 : 0, duration: 180, useNativeDriver: ND }).start();
  }, [focused, v]);
  return (
    <Pressable onPress={onPress} accessibilityRole="tab" accessibilityState={{ selected: focused }} accessibilityLabel={label} style={styles.item}>
      <View style={styles.iconWrap}>
        <Animated.View style={[styles.indicator, { opacity: v, transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }]} />
        <Icon name={ICONS[route.name]} size={22} color={focused ? colors.primary : colors.textSecondary} strokeWidth={focused ? 2 : 1.6} />
        {dot ? <View style={styles.dot} /> : null}
      </View>
      <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={[styles.label, focused && styles.labelOn]}>
        {label}
      </Text>
    </Pressable>
  );
}

/* ------------------------------------------------- ortadaki QR düğmesi */

// Büyük, yükseltilmiş QR düğmesi: sekme değil, "Kartım" seçeneklerini açan eylem.
// Açılışta birkaç kez yavaş bir halka yayılır, sonra durur ("Hareketi azalt" açıksa hiç oynamaz).
function QrButton({ label, onPress, free, expanded, pulseKey, reduce }) {
  const item = useLoyaltyItem();
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduce || pulseKey === 0) return undefined;
    pulse.setValue(0);
    const anim = Animated.sequence([
      Animated.delay(700),
      Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 1800, easing: Easing.out(Easing.quad), useNativeDriver: ND }), { iterations: 3, resetBeforeIteration: true }),
    ]);
    anim.start(() => pulse.setValue(0));
    return () => {
      anim.stop();
      pulse.setValue(0);
    };
  }, [pulseKey, reduce, pulse]);

  return (
    <View style={styles.item} pointerEvents="box-none">
      <PressableScale
        onPress={onPress}
        hapticKind={null}
        scaleTo={0.94}
        accessibilityRole="button"
        accessibilityLabel={`${label}. ${t('Kartım')}${free > 0 ? `, ${t('{n} ücretsiz {poss2} var', { n: free, poss2: item.poss2, items: free === 1 ? item.name : item.plural })}` : ''}`}
        accessibilityHint={t("Kasadaki QR'ı okutma, kartını gösterme ve {name} hediye etme seçeneklerini açar", { name: item.name })}
        accessibilityState={{ expanded: !!expanded }}
        containerStyle={styles.fabHit}
        style={styles.fabBox}
      >
        <View pointerEvents="none" style={styles.halo} />
        <Animated.View
          pointerEvents="none"
          style={[
            styles.pulse,
            {
              opacity: pulse.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.4, 0] }),
              transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.45] }) }],
            },
          ]}
        />
        <View style={styles.fab}>
          <Icon name="scan-qr-code" size={27} color={colors.textOnPrimary} strokeWidth={2} />
        </View>
        {free > 0 ? (
          <View style={styles.freeBadge} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Text maxFontSizeMultiplier={1} style={styles.freeText}>{free}</Text>
          </View>
        ) : null}
      </PressableScale>
      <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={[styles.label, styles.fabLabel]} accessibilityElementsHidden importantForAccessibility="no">
        {label}
      </Text>
    </View>
  );
}

/* ------------------------------------------------- ilk açılış ipucu */

// QR düğmesinin hemen üstünde küçük ipucu balonu (tek satır + küçük ok). TIP_MS sonra kendiliğinden,
// balona ya da QR düğmesine dokununca hemen kapanır. Her açılışta yeniden görünür: AppState.tipsSeen yalnızca bellekte tutulur.
// Balon simetrik (kapatma düğmesi yok) ve ok balondan bağımsız olarak ekranın (= düğmenin) tam ortasında.
const TIP_MS = 5000;
function QrTip({ visible, bottom, onDismiss, reduce }) {
  const { width } = useWindowDimensions();
  const item = useLoyaltyItem();
  const tip = t("{Name} aldığında QR'ı buradan okut", { Name: capTr(item.name), name: item.name });
  const a = useRef(new Animated.Value(0)).current;
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (visible) {
      const tm = setTimeout(() => {
        setShown(true);
        a.setValue(0);
        Animated.timing(a, { toValue: 1, duration: reduce ? motion.fast : 320, easing: Easing.out(Easing.cubic), useNativeDriver: ND }).start();
        AccessibilityInfo.announceForAccessibility?.(fillItem(t("İpucu: {Urun} aldığında, alttaki ortadaki QR Okut düğmesinden kasadaki QR'ı okut.")));
      }, 700);
      const hide = setTimeout(onDismiss, 700 + TIP_MS);
      return () => {
        clearTimeout(tm);
        clearTimeout(hide);
      };
    }
    Animated.timing(a, { toValue: 0, duration: motion.fast, useNativeDriver: ND }).start(() => setShown(false));
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onDismiss her çizimde yeni; zamanlayıcı yalnız görünürlükle kurulur
  }, [visible, reduce, a]);

  if (!shown) return null;
  return (
    <View pointerEvents="box-none" style={[styles.tipDock, { bottom }]}>
      <Animated.View
        accessibilityLiveRegion="polite"
        style={{ alignItems: 'center', opacity: a, transform: [{ translateY: reduce ? 0 : a.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }}
      >
        <Pressable
          onPress={() => {
            haptic('select');
            onDismiss();
          }}
          accessibilityRole="button"
          accessibilityLabel={t('İpucu: {tip}', { tip })}
          accessibilityHint={t('İpucunu kapatır')}
          style={[styles.tip, { maxWidth: width - layout.gutter * 2 }]}
        >
          <Icon name="scan-qr-code" size={16} color={colors.accentOnInverse} strokeWidth={2} />
          <T v="subhead" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={styles.tipText}>
            {tip}
          </T>
        </Pressable>
        <View style={styles.tipArrow} />
      </Animated.View>
    </View>
  );
}

/* ------------------------------------------------------------ çubuk */

// Doğal mobil sekme çubuğu: açık yüzey, ince üst çizgi, aktif sekme yeşil + üst gösterge.
// Ortadaki "QR Okut" sekme değil, Kartım alt sayfasını (CardSheet) açan eylemdir; (tabs)/qr asla açılmaz.
export default function TabBar({ state, descriptors, navigation }) {
  const insets = useSafeAreaInsets();
  // Kapsül genişliği pencereden hesaplanır (iPad/yatay/döndürme): telefonda kenarlardan SIDE kadar içeride,
  // geniş ekranda BAR_MAX'ta kalıp ortalanır. (left+right+maxWidth birlikte Yoga'da sola yaslanıyordu.)
  const { width: winW } = useWindowDimensions();
  const barW = Math.min(winW - (SIDE + Math.max(insets.left, insets.right)) * 2, BAR_MAX);
  const barLeft = (winW - barW) / 2;
  const bottom = Math.max(insets.bottom, 8);
  const reduce = useReduceMotion();
  const { loaded, onboarded, tipsSeen, freeCoffees, markTipSeen, unreadFeedback } = useApp();
  const [sheet, setSheet] = useState(false);
  const current = state.routes[state.index]?.name;
  // Her açılışta (oturum başına) sekmelerde görünür; kapatılınca bu oturumda gizlenir.
  const tipVisible = !!(loaded && onboarded && !tipsSeen.qr && current !== 'qr' && !sheet);

  // nabız: açılışta bir kez, ipucu (yeniden) göründüğünde bir kez daha
  const [pulseKey, setPulseKey] = useState(1);
  const prevTip = useRef(tipVisible);
  useEffect(() => {
    if (tipVisible && !prevTip.current) setPulseKey((k) => k + 1);
    prevTip.current = tipVisible;
  }, [tipVisible]);

  const openSheet = () => {
    if (!tipsSeen.qr) markTipSeen('qr');
    setSheet(true);
  };

  return (
    <>
      <QrTip visible={tipVisible} reduce={reduce} bottom={bottom + BAR + LIFT + space.sm - 2} onDismiss={() => markTipSeen('qr')} />

      {/* Yüzen cam kapsül (backdrop blur). Taşan QR düğmesi Android'de de dokunma alsın diye kapsayıcı LIFT kadar yüksek. */}
      <View pointerEvents="box-none" style={[styles.wrap, { bottom, left: barLeft, width: barW }]}>
        <View pointerEvents="none" style={[styles.bg, { top: LIFT }]}>
          <BlurView intensity={40} tint={colors.blurTint} style={StyleSheet.absoluteFill} />
          <View style={[StyleSheet.absoluteFill, styles.bgTint]} />
        </View>
        <View style={styles.row} accessibilityRole="tablist" pointerEvents="box-none">
          {state.routes.map((route, index) => {
            const { options } = descriptors[route.key];
            if (route.name === 'qr') {
              return <QrButton key={route.key} label={options.title} onPress={openSheet} free={freeCoffees} expanded={sheet} pulseKey={pulseKey} reduce={reduce} />;
            }
            const focused = state.index === index;
            const onPress = () => {
              haptic('select');
              if (focused) return;
              if (navigation && navigation.navigate) navigation.navigate(route.name);
              else router.navigate(route.name === 'index' ? '/' : `/${route.name}`);
            };
            return <Item key={route.key} route={route} label={options.title} focused={focused} onPress={onPress} dot={route.name === 'rate' && unreadFeedback > 0} />;
          })}
        </View>
      </View>

      <CardSheet visible={sheet} onClose={() => setSheet(false)} />
    </>
  );
}

const ICON_H = 30;

const styles = StyleSheet.create({
  wrap: { position: 'absolute', paddingTop: LIFT },
  bg: { position: 'absolute', left: 0, right: 0, bottom: 0, borderRadius: BAR / 2, overflow: 'hidden', borderWidth: 1, borderColor: colors.glassBorder, boxShadow: isDark ? '0px 16px 36px -10px rgba(0,0,0,0.7)' : '0px 16px 36px -14px rgba(23,34,27,0.28)' },
  bgTint: { backgroundColor: colors.bar },
  row: { flexDirection: 'row', height: BAR, width: '100%', paddingHorizontal: space.xxs },

  // Etiketler satırın altına hizalı; tüm sekmelerde aynı taban çizgisi
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: LABEL_PAD, minHeight: 48 },
  iconWrap: { height: ICON_H, width: 48, alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
  // aktif sekme: ikonun arkasında yumuşak yeşil kapsül
  dot: { position: 'absolute', top: 2, right: 10, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.danger, borderWidth: 1.5, borderColor: colors.bg },
  indicator: { position: 'absolute', width: 48, height: 30, borderRadius: 15, backgroundColor: colors.primarySoft },
  label: { fontFamily: fonts.medium, fontSize: 10.5, lineHeight: LABEL_H, color: colors.textSecondary },
  labelOn: { color: colors.primary, fontFamily: fonts.bold },

  // QR düğmesi: satırın üstünden LIFT kadar taşar, etiketi diğerleriyle aynı hizada
  fabHit: { position: 'absolute', top: -LIFT, alignSelf: 'center' },
  fabBox: { width: FAB, height: FAB, alignItems: 'center', justifyContent: 'center' },
  fab: {
    width: FAB,
    height: FAB,
    borderRadius: FAB / 2,
    backgroundColor: colors.primary,
    borderWidth: COLLAR,
    borderColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    ...elevation.glow,
  },
  // sabit yumuşak hale + açılışta düğmeden yayılan yeşil halka
  halo: { position: 'absolute', width: FAB + 8, height: FAB + 8, borderRadius: (FAB + 8) / 2, backgroundColor: colors.primarySoft },
  pulse: { position: 'absolute', width: FAB, height: FAB, borderRadius: FAB / 2, backgroundColor: colors.primary },
  fabLabel: { color: colors.primary, fontFamily: fonts.bold, position: 'absolute', bottom: 7 },
  freeBadge: {
    position: 'absolute',
    top: 0,
    right: -2,
    minWidth: 22,
    height: 22,
    paddingHorizontal: 5,
    borderRadius: 11,
    backgroundColor: colors.accent,
    borderWidth: 2,
    borderColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  freeText: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 14, color: colors.forest },

  // ipucu balonu: koyu orman zemin, krem metin, düğmeyi gösteren küçük ok
  tipDock: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  tip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    minHeight: 36,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceInverse,
    boxShadow: '0px 8px 20px -8px rgba(0,0,0,0.6)',
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  tipText: { color: colors.cream, flexShrink: 1 },
  tipArrow: { marginTop: -6, width: 12, height: 12, borderRadius: 2, backgroundColor: colors.surfaceInverse, transform: [{ rotate: '45deg' }] },
});
