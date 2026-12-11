// Günün Çarkı görseli: SVG dilimler + altın çerçeve + ampuller; dilim içerikleri (ikon, değer, ad)
// döndürülmüş View'lar olarak üstte durur, böylece native ve web'de aynı fontla çizilir.
// Dönüş `rotation` (derece, Animated) ile verilir; ibre sabittir ve dilim sınırı geçerken hafifçe sekiyor.
import { Animated, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { colors, fonts } from '../theme';
import { useCatalogStore } from '../state/catalog';
import { Icon } from './ui';
import { LOCALE } from '../i18n';

export const TONES = {
  cream: { bg: colors.cream, fg: colors.forest, sub: '#3F6B2C' },
  green: { bg: colors.primary, fg: colors.forest, sub: '#2E4A22' },
  gold: { bg: colors.accent, fg: colors.forest, sub: colors.forest },
  forest: { bg: colors.forest, fg: colors.goldLight, sub: colors.textOnInverseSecondary },
};

const rad = (d) => (d * Math.PI) / 180;

function wedge(c, r, a0, a1) {
  const x0 = c + r * Math.sin(rad(a0));
  const y0 = c - r * Math.cos(rad(a0));
  const x1 = c + r * Math.sin(rad(a1));
  const y1 = c - r * Math.cos(rad(a1));
  return `M${c} ${c} L${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z`;
}

/** Dilimler sunucu sırasıyla (sort, id) çizilir; spin_wheel aynı sıradaki index'i döndürür. */
export function useWheelPrizes() {
  return useCatalogStore((s) => s.wheelPrizes);
}

export function WheelDisc({ size, labels = true }) {
  const WHEEL_PRIZES = useWheelPrizes();
  const N = Math.max(1, WHEEL_PRIZES.length);
  const SLICE = 360 / N;
  const c = size / 2;
  const rim = Math.max(4, size * 0.045);
  const r = c - rim;
  const bulbs = labels ? N * 2 : 0;
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size}>
        <Circle cx={c} cy={c} r={c} fill={colors.accent} />
        <Circle cx={c} cy={c} r={c - rim * 0.18} fill="none" stroke={colors.goldLight} strokeWidth={rim * 0.12} />
        <G>
          {WHEEL_PRIZES.map((p, i) => (
            <Path key={p.id} d={wedge(c, r, i * SLICE - SLICE / 2, i * SLICE + SLICE / 2)} fill={(TONES[p.tone] || TONES.cream).bg} />
          ))}
        </G>
        {WHEEL_PRIZES.map((p, i) => {
          const a = rad(i * SLICE - SLICE / 2);
          return <Path key={'s' + p.id} d={`M${c} ${c} L${c + r * Math.sin(a)} ${c - r * Math.cos(a)}`} stroke={colors.accent} strokeWidth={labels ? 1.5 : 1} />;
        })}
        {Array.from({ length: bulbs }).map((_, i) => {
          const a = rad(i * (360 / bulbs));
          const br = c - rim / 2;
          return <Circle key={'b' + i} cx={c + br * Math.sin(a)} cy={c - br * Math.cos(a)} r={rim * 0.22} fill={i % 2 ? colors.cream : colors.forest} opacity={i % 2 ? 1 : 0.55} />;
        })}
      </Svg>
      {WHEEL_PRIZES.map((p, i) => {
        const t = TONES[p.tone] || TONES.cream;
        const iconSize = labels ? size * 0.072 : size * 0.13;
        return (
          <View key={p.id} pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', transform: [{ rotate: `${i * SLICE}deg` }] }]}>
            <View style={{ alignItems: 'center', paddingTop: rim + size * (labels ? 0.045 : 0.09), width: size * 0.3 }}>
              <Icon name={p.icon} size={iconSize} color={t.fg} strokeWidth={labels ? 1.9 : 2.2} />
              {labels ? (
                <>
                  <Text allowFontScaling={false} numberOfLines={1} style={[styles.value, { color: t.fg, fontSize: size * (String(p.value).length > 3 ? 0.048 : 0.062), lineHeight: size * 0.075, marginTop: size * 0.012 }]}>{p.value}</Text>
                  <Text allowFontScaling={false} numberOfLines={2} style={[styles.label, { color: t.sub, fontSize: size * 0.03, lineHeight: size * 0.036, marginTop: size * 0.002, maxWidth: size * 0.16 }]}>{p.label.toLocaleUpperCase(LOCALE)}</Text>
                </>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

// Tepede sabit duran ibre: altın damla, içinde koyu nokta
export function WheelPointer({ size = 40, tilt }) {
  const w = size * 0.8;
  return (
    <Animated.View style={{ width: w, height: size, transform: tilt ? [{ translateY: size * 0.18 }, { rotate: tilt }, { translateY: -size * 0.18 }] : [] }}>
      <Svg width={w} height={size} viewBox="0 0 32 40">
        <Path d="M16 39 L4.5 19 A13 13 0 1 1 27.5 19 Z" fill={colors.accent} stroke={colors.forest} strokeWidth={2} strokeLinejoin="round" />
        <Circle cx={16} cy={13.5} r={5} fill={colors.forest} />
        <Circle cx={16} cy={13.5} r={2} fill={colors.goldLight} />
      </Svg>
    </Animated.View>
  );
}

// Tam çark: dönen disk + sabit ibre + ortadaki göbek (children: göbekteki içerik)
export default function Wheel({ size, rotation, children, labels = true }) {
  const SLICE = 360 / Math.max(1, useWheelPrizes().length);
  const rotate = rotation ? rotation.interpolate({ inputRange: [0, 360], outputRange: ['0deg', '360deg'] }) : '0deg';
  // her dilim sınırı ibreden geçerken ibre sola seker (sınırlar 22,5° + k·45°)
  const tilt = rotation && labels
    ? Animated.modulo(Animated.add(rotation, SLICE / 2), SLICE).interpolate({ inputRange: [0, SLICE * 0.12, SLICE * 0.45, SLICE], outputRange: ['0deg', '-22deg', '0deg', '0deg'] })
    : null;
  const hub = size * (labels ? 0.24 : 0.3);
  return (
    <View style={{ width: size, height: size + (labels ? size * 0.06 : 0) }}>
      <View style={[styles.shadow, { width: size, height: size, borderRadius: size / 2, top: labels ? size * 0.06 : 0 }]}>
        <Animated.View style={{ transform: [{ rotate }] }}>
          <WheelDisc size={size} labels={labels} />
        </Animated.View>
        <View style={[styles.hub, { width: hub, height: hub, borderRadius: hub / 2, left: (size - hub) / 2, top: (size - hub) / 2, borderWidth: Math.max(2, size * 0.012) }]}>{children}</View>
      </View>
      {labels ? (
        <View style={[styles.pointer, { left: size / 2 - size * 0.05 }]} pointerEvents="none">
          <WheelPointer size={size * 0.125} tilt={tilt} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  shadow: { position: 'absolute', left: 0, boxShadow: '0px 18px 40px -12px rgba(0,0,0,0.55)' },
  hub: { position: 'absolute', backgroundColor: colors.forest, borderColor: colors.accent, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  pointer: { position: 'absolute', top: 0, zIndex: 5 },
  value: { fontFamily: fonts.serifBlack, fontVariant: ['lining-nums'], textAlign: 'center', includeFontPadding: false },
  label: { fontFamily: fonts.extrabold, letterSpacing: 0.6, textAlign: 'center' },
});
