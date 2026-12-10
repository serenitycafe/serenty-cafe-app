// Fal ekranlarının ortak parçaları (Koordinat app/fal/_components.js karşılığı, Serenity tasarım diliyle):
// tarot kartı, puan yıldızları, "falın hazırlanıyor" ekranı ve ana sayfa / oyunlar girişi (FalPromo).
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';

import { colors, elevation, fonts, radius, space } from '../theme';
import { DEFAULT_PERSONA, useFalStatus } from '../lib/fal';
import { useApp } from '../state/AppState';
import { Icon, LaurelSprig, PressableScale, T } from './ui';

const ND = Platform.OS !== 'web';

/** Tarot kartı: yüzü kapalı (desen) ya da açık (numara, ikon, ad). */
export function TarotCard({ card, faceUp, width = 96, selected, label, style }) {
  const h = Math.round(width * 1.6);
  return (
    <View style={[styles.tCard, { width, height: h }, selected && styles.tSelected, style]}>
      {faceUp && card ? (
        <View style={styles.tFace}>
          <Text maxFontSizeMultiplier={1.1} style={[styles.tNo, { fontSize: Math.max(12, width * 0.16) }]}>{card.no}</Text>
          <View style={[styles.tIcon, { width: width * 0.5, height: width * 0.5, borderRadius: width * 0.25 }]}>
            <Icon name={card.icon} size={Math.round(width * 0.26)} color={colors.accentOnInverse} strokeWidth={1.6} />
          </View>
          <Text maxFontSizeMultiplier={1.1} numberOfLines={2} style={[styles.tName, { fontSize: Math.max(11, width * 0.12) }]}>
            {card.name}
          </Text>
        </View>
      ) : (
        <View style={styles.tBack}>
          <View style={styles.tBackInner}>
            <LaurelSprig size={Math.round(width * 0.5)} color={colors.accent} opacity={0.55} />
          </View>
        </View>
      )}
      {label ? (
        <View style={styles.tLabel}>
          <Text maxFontSizeMultiplier={1.1} style={styles.tLabelText}>{label}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** 1–5 arası puan (yıldız). */
export function Stars({ value = 3, size = 14, color = colors.accent }) {
  const n = Math.max(0, Math.min(5, Math.round(Number(value) || 0)));
  return (
    <View style={{ flexDirection: 'row', gap: 2 }} accessibilityLabel={`5 üzerinden ${n}`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Icon key={i} name="star" size={size} color={i <= n ? color : colors.hairlineStrong} fill={i <= n ? color : 'none'} strokeWidth={1.6} />
      ))}
    </View>
  );
}

const STEPS = {
  coffee: ['Fincanın soğuyor…', 'Telveler yerine oturuyor…', 'Semboller beliriyor…', 'Hikâyen yazılıyor…'],
  tarot: ['Kartlar karıştırılıyor…', 'Açılım hazırlanıyor…', 'Kartlar konuşuyor…', 'Hikâyen yazılıyor…'],
};

/** Yorum beklenirken: nefes alan halka + dönen adımlar. */
export function FalAnalyzing({ type = 'coffee', persona }) {
  const pulse = useRef(new Animated.Value(0)).current;
  const [step, setStep] = useState(0);
  const steps = STEPS[type] || STEPS.coffee;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: ND }),
        Animated.timing(pulse, { toValue: 0, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: ND }),
      ]),
    );
    loop.start();
    const t = setInterval(() => setStep((s) => Math.min(s + 1, steps.length - 1)), 4500);
    AccessibilityInfo.announceForAccessibility?.('Falın hazırlanıyor, bu biraz sürebilir.');
    return () => {
      loop.stop();
      clearInterval(t);
    };
  }, [pulse, steps.length]);
  const name = persona?.name || DEFAULT_PERSONA.name;
  return (
    <View style={styles.anWrap} accessibilityLiveRegion="polite">
      <View style={styles.anStage}>
      <Animated.View
        style={[
          styles.anRing,
          {
            opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.8] }),
            transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1.08] }) }],
          },
        ]}
      />
      <View style={styles.anCore}>
        <Icon name={type === 'tarot' ? 'layers' : 'coffee'} size={40} color={colors.accentOnInverse} strokeWidth={1.5} />
      </View>
      </View>
      <T v="overline" style={{ color: colors.accentOnInverse, marginTop: space.xxl }}>{`${name} bakıyor`}</T>
      <T v="title" style={styles.anTitle}>{steps[step]}</T>
      <T v="footnote" style={{ color: colors.textOnInverseSecondary, textAlign: 'center', marginTop: space.xs, maxWidth: 280 }}>
        Bu birkaç saniye sürebilir. Ekrandan ayrılma.
      </T>
    </View>
  );
}

/**
 * Ana sayfa / Oyunlar girişi: falcı kartı + bugünkü hak. Fal kapalıysa (panel) ya da oturum yoksa
 * hiçbir şey çizmez.
 */
export function FalPromo({ style }) {
  const { user } = useApp();
  const { data } = useFalStatus();
  if (!user?.id || !data || data.enabled === false) return null;
  const persona = { ...DEFAULT_PERSONA, ...(data.persona || {}) };
  const free = Number(data.free_left) || 0;
  const credits = Number(data.credits) || 0;
  const rights = free > 0 ? `Bugün ${free} ücretsiz fal hakkın var` : credits > 0 ? `${credits} fal kredin var` : 'Bugünkü hakkını kullandın';
  return (
    <PressableScale
      onPress={() => router.push('/fal')}
      scaleTo={0.98}
      style={[styles.promo, style]}
      accessibilityLabel={`${persona.title}: ${persona.name}. Kahve falı ve tarot. ${rights}.`}
      accessibilityHint="Fal ekranını açar"
    >
      <LaurelSprig size={120} color={colors.accent} opacity={0.14} style={styles.promoSprig} />
      <View style={styles.promoIcon}>
        <Icon name="coffee" size={24} color={colors.forest} strokeWidth={2} />
      </View>
      <View style={{ flex: 1 }}>
        <T v="overline" numberOfLines={1} style={{ color: colors.accentOnInverse }}>{persona.title}</T>
        <T v="headline" style={{ color: colors.textOnInverse, marginVertical: 2 }}>{`${persona.name} falına baksın`}</T>
        <T v="footnote" numberOfLines={1} style={{ color: colors.textOnInverseSecondary }}>{`Kahve falı · Tarot · ${rights}`}</T>
      </View>
      <Icon name="chevron-right" size={20} color={colors.textOnInverseSecondary} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  tCard: { borderRadius: radius.md, backgroundColor: colors.surfaceInverse, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(227,203,154,0.35)' },
  tSelected: { borderColor: colors.accent, borderWidth: 2, ...elevation.soft },
  tFace: { flex: 1, alignItems: 'center', justifyContent: 'space-between', paddingVertical: space.sm, paddingHorizontal: 6 },
  tNo: { fontFamily: fonts.serif, color: colors.accentOnInverse, letterSpacing: 1 },
  tIcon: { borderWidth: 1, borderColor: 'rgba(227,203,154,0.4)', alignItems: 'center', justifyContent: 'center' },
  tName: { fontFamily: fonts.serif, color: colors.textOnInverse, textAlign: 'center' },
  tBack: { flex: 1, padding: 6 },
  tBackInner: { flex: 1, borderRadius: radius.sm, borderWidth: 1, borderColor: 'rgba(227,203,154,0.35)', alignItems: 'center', justifyContent: 'center' },
  tLabel: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(15,38,23,0.86)', paddingVertical: 4 },
  tLabelText: { color: colors.accentOnInverse, fontFamily: fonts.bold, fontSize: 11, textAlign: 'center', letterSpacing: 0.6 },

  anWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xl },
  anStage: { width: 180, height: 180, alignItems: 'center', justifyContent: 'center' },
  anRing: { ...StyleSheet.absoluteFillObject, borderRadius: 90, borderWidth: 1, borderColor: colors.accent },
  anCore: { width: 112, height: 112, borderRadius: 56, backgroundColor: 'rgba(247,243,234,0.08)', alignItems: 'center', justifyContent: 'center' },
  anTitle: { color: colors.textOnInverse, textAlign: 'center', marginTop: space.xs },

  promo: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.surfaceInverse, borderRadius: radius.xl, padding: space.md, overflow: 'hidden', ...elevation.soft },
  promoSprig: { position: 'absolute', right: -space.lg, top: -space.md },
  promoIcon: { width: 52, height: 52, borderRadius: radius.pill, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
});
