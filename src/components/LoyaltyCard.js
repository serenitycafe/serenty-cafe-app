// Huzur Kartı — Luxury + Glassmorphism.
// Katmanlar: derin orman zemini → yumuşak ışık lekeleri (yeşil + altın aura, radyal degrade)
// → buzlu cam yaprak paneli → ince ışık kenarı ve çapraz parlama → içerik. Sağda yaprak ilerleme halkası, altta altın
// dolgulu yaprak yuvaları; yeni dolan yuva bir kez "yerine oturur".
import { useEffect, useRef } from 'react';
import { Animated, Image, Platform, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Defs, LinearGradient as SvgGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { elevation, fonts, isDark, radius, space } from '../theme';
import { useApp, useUserReady } from '../state/AppState';
import { useCatalogStore } from '../state/catalog';
import { useLoyaltyItem } from '../lib/loyaltyItem';
import { usePresence } from '../lib/presence';
import { router } from 'expo-router';
import { Icon, MAX_FONT_SCALE, PressableScale, Skeleton, SkeletonGroup } from './ui';
import { isEN, t, tp } from '../i18n';

const ND = Platform.OS !== 'web';
const logo = require('../../assets/images/logo.jpg');

// Kart her temada koyu (açık temada da lüks kontrast); renkler bu yüzden sabit.
const INK = '#F7F3EA';
const INK_2 = 'rgba(247,243,234,0.66)';
const GOLD = '#FFCB51';
const GLASS_EDGE = 'rgba(255,255,255,0.16)';

/** "123456" → "123 456" */
export const formatMemberCode = (c) => (c && c.length === 6 ? `${c.slice(0, 3)} ${c.slice(3)}` : c || '—');

function Slot({ filled, fresh }) {
  const s = useRef(new Animated.Value(fresh ? 0.4 : 1)).current;
  useEffect(() => {
    if (fresh) Animated.spring(s, { toValue: 1, useNativeDriver: ND, speed: 14, bounciness: 14 }).start();
  }, [fresh, s]);
  return (
    <Animated.View style={[styles.slot, filled && styles.slotOn, { transform: [{ scale: s }] }]}>
      {filled ? <LinearGradient colors={['#FFE19A', '#FFCB51', '#E5A93A']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} /> : null}
      <Icon name="leaf" size={14} color={filled ? '#17221B' : 'rgba(247,243,234,0.28)'} fill={filled ? '#17221B' : 'none'} strokeWidth={filled ? 1.5 : 1.75} />
    </Animated.View>
  );
}

/** Yaprak ilerleme halkası (altın degrade). */
function Ring({ value, max, size = 92 }) {
  const stroke = 7;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const p = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill} aria-hidden>
        <Defs>
          <SvgGradient id="ringGold" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#FFE19A" />
            <Stop offset="1" stopColor="#E5A93A" />
          </SvgGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(247,243,234,0.12)" strokeWidth={stroke} fill="none" />
        {p > 0 ? (
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke="url(#ringGold)"
            strokeWidth={stroke}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${c * p} ${c}`}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        ) : null}
      </Svg>
      <Text maxFontSizeMultiplier={1} style={styles.ringNum}>
        {value}
        <Text style={styles.ringMax}>/{max}</Text>
      </Text>
    </View>
  );
}

// Yumuşak ışık lekeleri: radyal degrade (her platformda aynı; Android'de bulanıklığa bağlı değil).
// Ara duraklar (ease-out) keskin halka/bant oluşmasını engeller. Light mode'da kart krem zemin üzerinde
// durduğu için sarı ışık kirli görünüyordu: orada sarı yok, yeşil ve pembe çok daha hafif.
// cx/cy/r: kartın kendi kutusuna göre oran (objectBoundingBox). Her ışık kartla AYNI boyutta bir Rect'i
// boyar: tuval dışına taşan şekil yok. (iOS'ta react-native-svg dışarı taşan elipsin degradesini
// görünen alana göre kesip dikdörtgen kenar bırakıyordu.)
const AURA = isDark
  ? [
      { id: 'auG', color: '#93CB70', o: 0.5, cx: 0.08, cy: 0.02, r: 0.62 },
      // Altın: kartın altında geniş, alçak ufuk ışığı; kenarlara varmadan söner.
      { id: 'auY', color: '#FFCB51', o: 0.16, cx: 0.62, cy: 1.0, r: 0.6 },
      { id: 'auB', color: '#E9ACA9', o: 0.16, cx: 0.7, cy: 0.28, r: 0.34 },
    ]
  : [
      { id: 'auG', color: '#93CB70', o: 0.34, cx: 0.06, cy: 0, r: 0.66 },
      { id: 'auB', color: '#E9ACA9', o: 0.1, cx: 0.78, cy: 0.3, r: 0.38 },
    ];

function Aura() {
  return (
    // Boyut YALNIZ absoluteFill ile: width="100%" iOS'ta kartın dolgusu düşülmüş alana göre çözülüyor,
    // tuval kartı tam kaplamıyor ve ışık sağ/alt kenarda dikdörtgen kesiliyordu.
    <Svg pointerEvents="none" style={StyleSheet.absoluteFill} aria-hidden>
      <Defs>
        {AURA.map((a) => (
          <RadialGradient key={a.id} id={a.id} cx={a.cx} cy={a.cy} fx={a.cx} fy={a.cy} r={a.r} gradientUnits="objectBoundingBox">
            <Stop offset="0" stopColor={a.color} stopOpacity={a.o} />
            <Stop offset="0.35" stopColor={a.color} stopOpacity={a.o * 0.55} />
            <Stop offset="0.7" stopColor={a.color} stopOpacity={a.o * 0.15} />
            <Stop offset="1" stopColor={a.color} stopOpacity="0" />
          </RadialGradient>
        ))}
      </Defs>
      {AURA.map((a) => (
        <Rect key={a.id} x="0" y="0" width="100%" height="100%" fill={`url(#${a.id})`} />
      ))}
    </Svg>
  );
}

/** Kartın kendi koyu zemininde iskeleti: aynı yükseklik, gerçek kart gelince yerinden oynamaz. */
export function LoyaltyCardSkeleton() {
  return (
    <SkeletonGroup style={styles.card}>
      <LinearGradient pointerEvents="none" colors={['#1D2C23', '#121A15']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <Aura />
      <View style={[styles.top, { justifyContent: 'space-between' }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Skeleton tone="inverse" width={34} height={34} radius={17} />
          <View style={{ gap: 6 }}>
            <Skeleton tone="inverse" width={110} height={14} />
            <Skeleton tone="inverse" width={84} height={10} />
          </View>
        </View>
        <Skeleton tone="inverse" width={66} height={30} radius={15} />
      </View>
      <View style={[styles.mid, { alignItems: 'center' }]}>
        <View style={{ flex: 1, gap: 10 }}>
          <Skeleton tone="inverse" width="62%" height={28} />
          <Skeleton tone="inverse" width="78%" height={13} />
        </View>
        <Skeleton tone="inverse" width={92} height={92} radius={46} />
      </View>
      <Skeleton tone="inverse" height={60} radius={radius.lg} style={{ marginTop: space.lg }} />
      <View style={[styles.bottom, { alignItems: 'center' }]}>
        <View style={{ gap: 6 }}>
          <Skeleton tone="inverse" width={52} height={10} />
          <Skeleton tone="inverse" width={110} height={18} />
        </View>
        <Skeleton tone="inverse" width={120} height={38} radius={19} />
      </View>
    </SkeletonGroup>
  );
}

export default function LoyaltyCard(props) {
  const ready = useUserReady();
  return ready ? <LoyaltyCardContent {...props} /> : <LoyaltyCardSkeleton />;
}

function LoyaltyCardContent({ onPress, compact }) {
  const { stamps, tier, user } = useApp();
  const max = useCatalogStore((c) => c.stampGoal) || 8;
  const shown = Math.min(stamps, max);
  const left = Math.max(0, max - stamps);
  const item = useLoyaltyItem();
  const memberNo = formatMemberCode(user.memberCode);
  const prev = useRef(stamps);
  const freshIndex = stamps > prev.current ? stamps - 1 : -1;
  useEffect(() => {
    prev.current = stamps;
  }, [stamps]);
  const leftName = isEN && left !== 1 ? item.plural : item.name;

  return (
    <PressableScale
      onPress={onPress}
      scaleTo={0.985}
      hapticKind="medium"
      accessibilityLabel={t('Huzur Kartı. {tier} üye. {stamps} / {max} yaprak. {left} {name} sonra bir {name} bizden. Üye numarası {code}.', { tier: tier.name, stamps, max, left, name: item.name, items: left === 1 ? item.name : item.plural, code: (user.memberCode || '').split('').join(' ') })}
      accessibilityHint={t("Kamerayı açar; kasadaki QR'ı okutunca kartına yaprak eklenir")}
      style={styles.card}
    >
      {/* zemin + aura ışıkları (cam bunları yumuşatır) */}
      <LinearGradient pointerEvents="none" colors={['#1D2C23', '#121A15']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <Aura />
      {/* çapraz parlama + üst ışık kenarı */}
      <LinearGradient pointerEvents="none" colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.07)', 'rgba(255,255,255,0)']} locations={[0.25, 0.5, 0.75]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <LinearGradient pointerEvents="none" colors={['rgba(255,255,255,0.35)', 'rgba(255,255,255,0)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.topEdge} />

      <View style={styles.top}>
        <Image source={logo} style={styles.logo} accessibilityIgnoresInvertColors />
        <View style={{ flex: 1 }}>
          <Text maxFontSizeMultiplier={1.3} style={styles.brand}>{t('Huzur Kartı')}</Text>
          <Text maxFontSizeMultiplier={1.3} style={styles.brandSub}>Serenity Cafe</Text>
        </View>
        <View style={styles.tier}>
          <Icon name={tier.icon || 'sprout'} size={13} color={GOLD} strokeWidth={2} />
          <Text maxFontSizeMultiplier={1.3} style={styles.tierText}>{tier.name}</Text>
        </View>
      </View>
      <PresencePill />

      <View style={styles.mid}>
        <View style={{ flex: 1 }}>
          <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.leftBig}>
            {left > 0 ? `${left} ${leftName}` : t('Hediyen hazır')}
          </Text>
          <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.leftSub}>
            {left > 0 ? t('sonra bir {name} bizden', { name: item.name }) : t("Kasada QR'ı okut, {name} bizden", { name: item.name })}
          </Text>
        </View>
        <Ring value={shown} max={max} />
      </View>

      {!compact ? (
        <View style={styles.slots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {Array.from({ length: max }).map((_, i) => (
            <Slot key={i} filled={i < shown} fresh={i === freshIndex} />
          ))}
        </View>
      ) : null}

      <View style={styles.bottom}>
        <View>
          <Text maxFontSizeMultiplier={1.3} style={styles.memberLbl}>{t('ÜYE NO')}</Text>
          <Text maxFontSizeMultiplier={1.3} style={styles.memberNo}>{memberNo}</Text>
        </View>
        <View style={styles.scan}>
          <Icon name="scan-qr-code" size={16} color="#17221B" strokeWidth={2} />
          <Text maxFontSizeMultiplier={1.3} style={styles.scanText}>{t('QR okut')}</Text>
        </View>
      </View>
    </PressableScale>
  );
}

// Mekânda kimler var — kompakt canlı rozet ("12 aktif"). Kimse yoksa hiç çizilmez.
// Sen de mekândaysan hap parlaklaşır. Dokununca liste açılır (kartın kendi dokunuşu QR'ı açar).
function PresencePill() {
  const { people, active } = usePresence();
  if (people <= 0) return null;
  const n = people > 99 ? '99+' : String(people);
  return (
    <PressableScale
      onPress={() => router.push('/presence')}
      hapticKind="select"
      hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
      accessibilityLabel={
        active
          ? tp(people, "{n} kişi şu an Serenity'de, sen de buradasın. Kimlerin olduğunu gör", "{n} person at Serenity right now, including you. See who's here", "{n} people at Serenity right now, including you. See who's here")
          : tp(people, "{n} kişi şu an Serenity'de. Kimlerin olduğunu gör", "{n} person at Serenity right now. See who's here", "{n} people at Serenity right now. See who's here")
      }
      containerStyle={styles.liveWrap}
      style={[styles.live, active && styles.liveActive]}
    >
      <View style={styles.liveDot} />
      <Text maxFontSizeMultiplier={1.2} style={styles.liveNum}>{n}</Text>
      <Text maxFontSizeMultiplier={1.2} style={styles.liveLbl}>{t(' aktif')}</Text>
      <Icon name="chevron-right" size={12} color={INK_2} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.xl, padding: space.lg, overflow: 'hidden', backgroundColor: '#141D17', borderWidth: 1, borderColor: GLASS_EDGE, ...elevation.soft },
  topEdge: { position: 'absolute', top: 0, left: 0, right: 0, height: 1 },

  top: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  logo: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: GLASS_EDGE },
  brand: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 20, color: INK },
  brandSub: { fontFamily: fonts.medium, fontSize: 11, lineHeight: 14, letterSpacing: 1.4, color: INK_2, textTransform: 'uppercase' },
  tier: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 30, paddingHorizontal: 12, borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(255,203,81,0.35)' },
  tierText: { fontFamily: fonts.semibold, fontSize: 12, color: GOLD },

  liveWrap: { alignSelf: 'flex-start', marginTop: space.sm },
  live: { flexDirection: 'row', alignItems: 'center', height: 26, paddingHorizontal: 10, borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.08)' },
  liveActive: { backgroundColor: 'rgba(255,255,255,0.18)' },
  // "Çevrimiçi" evrensel olarak yeşil okunur: bilerek palet dışı canlı yeşil.
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#22C55E', marginRight: 6 },
  liveNum: { fontFamily: fonts.extrabold, fontSize: 12.5, color: INK },
  liveLbl: { fontFamily: fonts.semibold, fontSize: 12.5, color: INK_2, marginRight: 2 },

  mid: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.lg },
  leftBig: { fontFamily: fonts.serif, fontSize: 30, lineHeight: 36, color: INK, letterSpacing: -0.3 },
  leftSub: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: INK_2, marginTop: 2 },
  ringNum: { fontFamily: fonts.serif, fontVariant: ['lining-nums'], fontSize: 26, color: INK },
  ringMax: { fontFamily: fonts.semibold, fontSize: 14, color: INK_2 },

  slots: { flexDirection: 'row', gap: 6, marginTop: space.lg, padding: 10, borderRadius: radius.lg, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)' },
  slot: { flex: 1, aspectRatio: 1, maxWidth: 38, borderRadius: 999, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  slotOn: { borderColor: 'rgba(255,225,154,0.8)' },

  bottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.lg },
  memberLbl: { fontFamily: fonts.bold, fontSize: 10, letterSpacing: 1.4, color: INK_2 },
  memberNo: { fontFamily: fonts.semibold, fontSize: 16, letterSpacing: 2, color: INK, marginTop: 2, fontVariant: ['tabular-nums'] },
  scan: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 16, borderRadius: radius.pill, backgroundColor: GOLD },
  scanText: { fontFamily: fonts.bold, fontSize: 14, color: '#17221B' },
});
