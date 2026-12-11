// Çark kuponu: bilet biçiminde (solda renkli koçan + değer, sağda başlık ve süre, ortada kesik çizgi).
// Kullanım kasadaki QR'ı okutarak olur → /scan?mode=coupon&coupon=<id>
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { colors, fonts, radius, space } from '../theme';
import { prizeById } from '../state/catalog';
import { TONES } from './Wheel';
import { Icon, PressableScale, T } from './ui';
import { t, tp } from '../i18n';

export function daysLeftText(expiresAt, now = Date.now()) {
  const ms = expiresAt - now;
  const d = Math.ceil(ms / 86400000 - 0.01);
  if (ms >= 86400000) return tp(d, '{n} gün geçerli', 'Valid for {n} day', 'Valid for {n} days');
  const h = Math.max(1, Math.floor(ms / 3600000));
  return tp(h, '{n} saat kaldı', '{n} hour left', '{n} hours left');
}

// Kısa kupon kodu (kasada referans için): kupon kimliğinin ilk 8 hanesi
export const couponCode = (c) => `KPN-${String(c.id || '').replace(/-/g, '').slice(0, 8).toUpperCase()}`;

/** Kuponun ödül bilgisi: kazanıldığı andaki anlık kopya, yoksa güncel katalog. */
export const couponPrize = (c) => {
  const snap = c?.prize && c.prize.title ? c.prize : null;
  const cat = prizeById(c?.prizeId);
  return snap ? { tone: cat?.tone || 'cream', icon: 'ticket-percent', value: '%', label: '', detail: '', ...snap } : cat || null;
};

export default function CouponTicket({ coupon, now, style, dark }) {
  const p = couponPrize(coupon);
  if (!p) return null;
  const tone = TONES[p.tone] || TONES.cream;
  const use = () => router.push({ pathname: '/scan', params: { mode: 'coupon', coupon: coupon.id } });
  const notchBg = dark ? colors.forestDeep : colors.bg;
  return (
    <PressableScale
      onPress={use}
      scaleTo={0.98}
      accessibilityLabel={`${p.title}. ${p.detail}. ${daysLeftText(coupon.expiresAt, now)}. ${t("Kullanmak için dokun, kasadaki QR'ı okut")}`}
      style={[styles.ticket, style]}
    >
      <View style={[styles.stub, { backgroundColor: tone.bg }, p.tone === 'cream' && styles.stubCream]}>
        <Icon name={p.icon} size={22} color={tone.fg} strokeWidth={2} />
        <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={[styles.value, { color: tone.fg }, String(p.value).length > 3 && { fontSize: 16 }]}>{p.value}</Text>
      </View>
      <View style={styles.cut}>
        <View style={[styles.notch, { top: -7, backgroundColor: notchBg }]} />
        <View style={styles.dash} />
        <View style={[styles.notch, { bottom: -7, backgroundColor: notchBg }]} />
      </View>
      <View style={styles.body}>
        <T v="subhead" numberOfLines={2} style={styles.title}>{p.title}</T>
        <T v="caption" numberOfLines={1} style={{ marginTop: 2 }}>{p.detail}</T>
        <View style={styles.meta}>
          <Icon name="clock" size={12} color={colors.accentText} strokeWidth={2} />
          <Text maxFontSizeMultiplier={1.3} style={styles.metaText}>{daysLeftText(coupon.expiresAt, now)}</Text>
          <View style={styles.use}>
            <Text maxFontSizeMultiplier={1.3} style={styles.useText}>{t('Kullan')}</Text>
            <Icon name="scan-qr-code" size={14} color={colors.textOnPrimary} strokeWidth={2} />
          </View>
        </View>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  ticket: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radius.lg, minHeight: 96, overflow: 'hidden', borderWidth: 1, borderColor: colors.hairline },
  stub: { width: 84, alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: space.sm },
  stubCream: { backgroundColor: colors.accentSoft },
  value: { fontFamily: fonts.serifBlack, fontVariant: ['lining-nums'], fontSize: 22, lineHeight: 26 },
  cut: { width: 1, alignItems: 'center' },
  dash: { flex: 1, width: 0, borderLeftWidth: 1.5, borderColor: colors.hairlineStrong, borderStyle: 'dashed', marginVertical: 10 },
  notch: { position: 'absolute', left: -7, width: 14, height: 14, borderRadius: 7, borderWidth: 1, borderColor: colors.hairline },
  body: { flex: 1, paddingVertical: space.sm, paddingLeft: space.md, paddingRight: space.sm, justifyContent: 'center' },
  title: { color: colors.textStrong, fontFamily: fonts.bold },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: space.xs },
  metaText: { fontFamily: fonts.semibold, fontSize: 12, color: colors.accentText, flex: 1 },
  use: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.primary, borderRadius: radius.pill, paddingHorizontal: 12, height: 30 },
  useText: { fontFamily: fonts.bold, fontSize: 12, color: colors.textOnPrimary },
});
