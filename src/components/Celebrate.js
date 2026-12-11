import { useEffect, useMemo, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { colors, elevation, radius, space } from '../theme';
import { useCatalogStore } from '../state/catalog';
import { useLoyaltyItem } from '../lib/loyaltyItem';
import { Button, Icon, T } from './ui';
import { t, tp } from '../i18n';

const ND = Platform.OS !== 'web';

export function Confetti({ count = 28 }) {
  const { width, height } = useWindowDimensions();
  const pieces = useMemo(
    () =>
      Array.from({ length: count }).map((_, i) => ({
        x: Math.random() * width,
        delay: Math.random() * 500,
        dur: 1800 + Math.random() * 1400,
        rot: Math.random() * 720 - 360,
        size: 6 + Math.random() * 8,
        color: [colors.accent, colors.primary, colors.sage, colors.goldLight][i % 4],
        leaf: i % 3 === 0,
        drift: Math.random() * 80 - 40,
      })),
    [count, width],
  );
  const vals = useRef(pieces.map(() => new Animated.Value(0))).current;
  useEffect(() => {
    Animated.parallel(
      vals.map((v, i) => Animated.timing(v, { toValue: 1, duration: pieces[i].dur, delay: pieces[i].delay, easing: Easing.out(Easing.quad), useNativeDriver: ND })),
    ).start();
  }, [vals, pieces]);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {pieces.map((p, i) => (
        <Animated.View
          key={i}
          style={{
            position: 'absolute',
            left: p.x,
            top: -20,
            width: p.size,
            height: p.leaf ? p.size * 0.5 : p.size,
            borderRadius: p.leaf ? p.size : 2,
            backgroundColor: p.color,
            opacity: vals[i].interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] }),
            transform: [
              { translateY: vals[i].interpolate({ inputRange: [0, 1], outputRange: [0, height + 40] }) },
              { translateX: vals[i].interpolate({ inputRange: [0, 1], outputRange: [0, p.drift] }) },
              { rotate: vals[i].interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${p.rot}deg`] }) },
            ],
          }}
        />
      ))}
    </View>
  );
}

// Okutma sonucu: +1 yaprak / kart doldu / ücretsiz ödül ürünü kullanıldı / hediye
export default function Celebrate({ visible, kind, stamps, added = 1, onClose, title, text }) {
  const { width } = useWindowDimensions();
  const s = useRef(new Animated.Value(0)).current;
  const max = useCatalogStore((c) => c.stampGoal) || 8;
  const item = useLoyaltyItem();
  const base = {
    stamp: { icon: 'leaf', title: tp(added, '+{n} yaprak', '+{n} leaf', '+{n} leaves'), text: t('Kartında {stamps}/{max} yaprak var. {left} {name} sonra bir {name} bizden.', { stamps, max, left: Math.max(0, max - stamps), name: item.name, items: Math.max(0, max - stamps) === 1 ? item.name : item.plural }) },
    full: { icon: 'gift', title: t('Kartın doldu'), text: t('Ücretsiz {poss2} hesabına tanımlandı. Bir sonraki siparişinde kullanabilirsin.', { poss2: item.poss2 }) },
    redeem: { icon: 'coffee', title: t('Afiyet olsun'), text: t("Ücretsiz {poss2} kullanıldı. Bu ikram Serenity'den sana.", { poss2: item.poss2 }) },
    gift: { icon: 'hand-heart', title: t('Hediye gönderildi'), text: t('Arkadaşın ücretsiz {name} hediyesini bir sonraki ziyaretinde kullanabilir.', { name: item.name }) },
    coupon: { icon: 'ticket-percent', title: t('İndirimin uygulandı'), text: t('Çark kuponun hesabına işlendi. Afiyet olsun!') },
    birthday: { icon: 'cake', title: t('İyi ki doğdun!'), text: t('Pastan bizden, afiyet olsun. Doğum gününü Serenity’de kutladığın için teşekkür ederiz.') },
  }[kind || 'stamp'] || { icon: 'check', title: '', text: '' };
  const content = { ...base, title: title || base.title, text: text || base.text };
  useEffect(() => {
    if (visible) {
      s.setValue(0);
      Animated.spring(s, { toValue: 1, useNativeDriver: ND, speed: 16, bounciness: 6 }).start();
      AccessibilityInfo.announceForAccessibility?.(`${content.title}. ${content.text}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, s]);
  if (!visible) return null;
  return (
    <View style={styles.back} accessibilityViewIsModal>
      {kind === 'full' || kind === 'gift' || kind === 'coupon' || kind === 'birthday' ? <Confetti /> : null}
      <Animated.View
        style={[
          styles.card,
          {
            width: Math.min(width - space.xxl * 2 + 16, 360),
            opacity: s.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }),
            transform: [{ translateY: s.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }, { scale: s.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }],
          },
        ]}
      >
        <View style={styles.icon}>
          <Icon name={content.icon} size={30} color={colors.accentText} />
        </View>
        <T v="title" accessibilityRole="header" style={{ marginTop: space.md, textAlign: 'center' }}>{content.title}</T>
        <T v="callout" style={styles.text}>{content.text}</T>
        {kind === 'stamp' ? (
          <View style={styles.leaves} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {Array.from({ length: max }).map((_, i) => (
              <View key={i} style={[styles.leafDot, i < stamps && { backgroundColor: colors.accent, borderColor: colors.accent }]}>
                <Icon name="leaf" size={13} color={i < stamps ? colors.forest : colors.textTertiary} fill={i < stamps ? colors.forest : 'none'} />
              </View>
            ))}
          </View>
        ) : null}
        <Button title={t('Tamam')} onPress={onClose} style={{ alignSelf: 'stretch', marginTop: space.xl }} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  back: { ...StyleSheet.absoluteFill, zIndex: 50, elevation: 50, backgroundColor: colors.overlay, alignItems: 'center', justifyContent: 'center' },
  card: { backgroundColor: colors.surface, borderRadius: radius.xl, padding: space.xl, alignItems: 'center', ...elevation.float },
  icon: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  text: { color: colors.textSecondary, textAlign: 'center', marginTop: space.xs },
  leaves: { flexDirection: 'row', gap: 6, marginTop: space.lg },
  leafDot: { width: 28, height: 28, borderRadius: 14, borderWidth: 1, borderColor: colors.hairlineStrong, alignItems: 'center', justifyContent: 'center' },
});
