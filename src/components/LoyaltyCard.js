import { useEffect, useRef } from 'react';
import { Animated, Image, Platform, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, elevation, fonts, gradients, radius, space, type } from '../theme';
import { useApp } from '../state/AppState';
import { useCatalogStore } from '../state/catalog';
import { useLoyaltyItem } from '../lib/loyaltyItem';
import { Icon, LaurelSprig, MAX_FONT_SCALE, PressableScale } from './ui';

const ND = Platform.OS !== 'web';
const logo = require('../../assets/images/logo.jpg');

// Tek yaprak yuvası. Yeni dolan yuva bir kez "yerine oturur" (anlamlı mikro etkileşim).
function Slot({ filled, fresh }) {
  const s = useRef(new Animated.Value(fresh ? 0.4 : 1)).current;
  useEffect(() => {
    if (fresh) Animated.spring(s, { toValue: 1, useNativeDriver: ND, speed: 14, bounciness: 14 }).start();
  }, [fresh, s]);
  return (
    <Animated.View style={[styles.slot, filled ? styles.slotOn : null, { transform: [{ scale: s }] }]}>
      <Icon name="leaf" size={16} color={filled ? colors.forest : colors.hairlineInverse} fill={filled ? colors.forest : 'none'} strokeWidth={filled ? 1.5 : 1.75} />
    </Animated.View>
  );
}

/** "123456" → "123 456" */
export const formatMemberCode = (c) => (c && c.length === 6 ? `${c.slice(0, 3)} ${c.slice(3)}` : c || '—');

// Huzur Kartı: ekrandaki tek koyu yüzey. Düz Deep Forest, gradient yok; yumuşak sıcak gölge (elevation.soft).
export default function LoyaltyCard({ onPress, compact }) {
  const { stamps, tier, user } = useApp();
  const max = useCatalogStore((c) => c.stampGoal) || 8;
  const left = Math.max(0, max - stamps);
  const item = useLoyaltyItem();
  const memberNo = formatMemberCode(user.memberCode);
  const prev = useRef(stamps);
  const freshIndex = stamps > prev.current ? stamps - 1 : -1;
  useEffect(() => {
    prev.current = stamps;
  }, [stamps]);

  return (
    <PressableScale
      onPress={onPress}
      scaleTo={0.985}
      hapticKind="medium"
      accessibilityLabel={`Huzur Kartı. ${tier.name} üye. ${stamps} / ${max} yaprak. ${left} ${item.name} sonra bir ${item.name} bizden. Üye numarası ${user.memberCode.split('').join(' ')}.`}
      accessibilityHint="Kamerayı açar; kasadaki QR'ı okutunca kartına yaprak eklenir"
      style={styles.card}
    >
      {/* Orman gradyanı + yumuşak altın daire: profil kimlik kartıyla aynı dil */}
      <LinearGradient pointerEvents="none" colors={gradients.forest} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View pointerEvents="none" style={styles.orb} />
      <LaurelSprig size={180} color={colors.accent} opacity={0.07} style={styles.decor} />

      <View style={styles.top}>
        <Image source={logo} style={styles.logo} accessibilityIgnoresInvertColors />
        <Text maxFontSizeMultiplier={1.3} style={styles.brand}>Huzur Kartı</Text>
        <View style={styles.tier}>
          <Icon name={tier.icon || 'sprout'} size={13} color={colors.accentOnInverse} strokeWidth={2} />
          <Text maxFontSizeMultiplier={1.3} style={styles.tierText}>{tier.name} üye</Text>
        </View>
      </View>

      <View style={styles.mid}>
        <Text maxFontSizeMultiplier={1.2} style={styles.count}>
          {stamps}
          <Text style={styles.countMax}> / {max}</Text>
        </Text>
        <Text maxFontSizeMultiplier={MAX_FONT_SCALE} style={styles.midText}>
          {left === max ? 'Yeni kartın hazır.\n' : ''}
          <Text style={{ color: colors.cream, fontFamily: fonts.bold }}>{left} {item.name}</Text> sonra{'\n'}bir {item.name} bizden
        </Text>
      </View>

      {!compact ? (
        <View style={styles.slots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {Array.from({ length: max }).map((_, i) => (
            <Slot key={i} filled={i < Math.min(stamps, max)} fresh={i === freshIndex} />
          ))}
        </View>
      ) : null}

      <View style={styles.bottom}>
        <View>
          <Text maxFontSizeMultiplier={1.3} style={styles.memberLbl}>ÜYE NO</Text>
          <Text maxFontSizeMultiplier={1.3} style={styles.memberNo}>{memberNo}</Text>
        </View>
        <View style={styles.show}>
          <Icon name="scan-qr-code" size={16} color={colors.accentOnInverse} />
          <Text maxFontSizeMultiplier={1.3} style={styles.showText}>QR okut</Text>
        </View>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  orb: { position: 'absolute', width: 240, height: 240, borderRadius: 120, top: -110, right: -80, backgroundColor: 'rgba(197,164,109,0.10)' },
  card: { backgroundColor: colors.surfaceInverse, borderRadius: radius.xl, padding: space.lg, overflow: 'hidden', ...elevation.soft },
  decor: { position: 'absolute', right: -48, top: -36 },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  logo: { width: 28, height: 28, borderRadius: 14 },
  brand: { flex: 1, fontFamily: fonts.bold, fontSize: 15, color: colors.cream },
  tier: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 26, paddingHorizontal: 10, borderRadius: radius.pill, borderWidth: 1, borderColor: 'rgba(227,203,154,0.4)' },
  tierText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.accentOnInverse },
  mid: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: space.lg },
  count: { ...type.display, color: colors.cream, fontSize: 44, lineHeight: 48 },
  countMax: { fontFamily: fonts.medium, fontSize: 18, color: colors.textOnInverseSecondary },
  midText: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: colors.textOnInverseSecondary, textAlign: 'right', marginBottom: 4 },
  slots: { flexDirection: 'row', gap: 6, marginTop: space.md },
  slot: { flex: 1, aspectRatio: 1, maxWidth: 40, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.hairlineInverse, alignItems: 'center', justifyContent: 'center' },
  slotOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  bottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.lg, paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.hairlineInverse },
  memberLbl: { fontFamily: fonts.bold, fontSize: 10, letterSpacing: 1.2, color: colors.textOnInverseSecondary },
  memberNo: { fontFamily: fonts.semibold, fontSize: 15, letterSpacing: 1.5, color: colors.cream, marginTop: 2 },
  show: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32 },
  showText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.accentOnInverse },
});
