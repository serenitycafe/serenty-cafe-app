// Günün Çarkı: belirli aralıkla (varsayılan 24 saat) bir çevirme hakkı. Sonuç sunucuda (spin_wheel)
// ağırlıklı seçilir; çark yalnızca dönen index'e animasyonla gelir. Kupon kasadaki QR okutularak kullanılır.
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import ScreenStatusBar from '../components/ScreenStatusBar';
import { router } from 'expo-router';
import { colors, elevation, fonts, layout, radius, space } from '../theme';
import { fillPrize, formatLeft, spinWheel, useWheel } from '../state/AppState';
import { useCatalogStore } from '../state/catalog';
import { errorMessage } from '../lib/api';
import { toast } from '../lib/toast';
import { Button, Icon, Screen, ScreenHeader, T, haptic } from '../components/ui';
import { Confetti } from '../components/Celebrate';
import { useReduceMotion } from '../components/CardSheet';
import Wheel, { TONES, useWheelPrizes } from '../components/Wheel';
import CouponTicket, { couponCode, couponPrize } from '../components/CouponTicket';

const ND = Platform.OS !== 'web';

function validText(c) {
  const d = Math.round((c.expiresAt - c.wonAt) / 86400000);
  return d >= 1 ? `${d} gün geçerli` : 'Bugün geçerli';
}

function Result({ coupon, onClose }) {
  const { width } = useWindowDimensions();
  const s = useRef(new Animated.Value(0)).current;
  const p = couponPrize(coupon) || { title: 'İndirim kuponu', value: '%', icon: 'ticket-percent', tone: 'cream', detail: '' };
  const t = TONES[p.tone] || TONES.cream;
  useEffect(() => {
    Animated.spring(s, { toValue: 1, useNativeDriver: ND, speed: 14, bounciness: 8 }).start();
    AccessibilityInfo.announceForAccessibility?.(`Tebrikler. ${p.title} kazandın. ${validText(coupon)}.`);
  }, [s, p.title, coupon]);
  return (
    <View style={styles.back} accessibilityViewIsModal>
      <Confetti count={36} />
      <Animated.View
        style={[
          styles.card,
          {
            width: Math.min(width - space.xxl * 2 + 16, 360),
            opacity: s.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }),
            transform: [{ translateY: s.interpolate({ inputRange: [0, 1], outputRange: [28, 0] }) }, { scale: s.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1] }) }],
          },
        ]}
      >
        <View style={[styles.cardTop, { backgroundColor: p.tone === 'cream' ? colors.accentSoft : t.bg }]}>
          <Text maxFontSizeMultiplier={1.2} style={[styles.cardOver, { color: p.tone === 'cream' ? colors.accentText : t.sub }]}>TEBRİKLER, KAZANDIN</Text>
          <View style={styles.cardValueRow}>
            <Icon name={p.icon} size={34} color={p.tone === 'cream' ? colors.forest : t.fg} strokeWidth={1.9} />
            <Text maxFontSizeMultiplier={1.2} style={[styles.cardValue, { color: p.tone === 'cream' ? colors.forest : t.fg }]}>{p.value}</Text>
          </View>
        </View>
        <View style={styles.cardCut}>
          <View style={[styles.cardNotch, { left: -10 }]} />
          <View style={styles.cardDash} />
          <View style={[styles.cardNotch, { right: -10 }]} />
        </View>
        <View style={styles.cardBody}>
          <T v="title" accessibilityRole="header" style={{ textAlign: 'center' }}>{p.title}</T>
          <T v="footnote" style={{ textAlign: 'center', marginTop: space.xxs }}>{p.detail}</T>
          <View style={styles.codeRow}>
            <Text maxFontSizeMultiplier={1.3} style={styles.code}>{couponCode(coupon)}</Text>
            <Text maxFontSizeMultiplier={1.3} style={styles.codeNote}>{validText(coupon)}</Text>
          </View>
          <T v="caption" style={{ textAlign: 'center', marginTop: space.sm }}>Kuponun Ödüllerim'e eklendi. Kasadaki QR'ı okutarak kullan.</T>
          <Button
            title="Hemen kullan"
            icon="scan-qr-code"
            onPress={() => {
              onClose();
              router.push({ pathname: '/scan', params: { mode: 'coupon', coupon: coupon.id } });
            }}
            style={{ alignSelf: 'stretch', marginTop: space.lg }}
          />
          <Button title="Sonra kullanırım" variant="tertiary" onPress={onClose} style={{ alignSelf: 'stretch', marginTop: space.xxs }} />
        </View>
      </Animated.View>
    </View>
  );
}

export default function WheelScreen() {
  const { width, height } = useWindowDimensions();
  const prizes = useWheelPrizes();
  const wheelCfg = useCatalogStore((c) => c.wheel);
  const enabled = wheelCfg.enabled && prizes.length > 0;
  const SLICE = 360 / Math.max(1, prizes.length);
  const { ready: hasSpin, left, active, now } = useWheel();
  const ready = hasSpin && enabled;
  const reduce = useReduceMotion();
  const rot = useRef(new Animated.Value(0)).current;
  const rotNow = useRef(0);
  const lastSlice = useRef(0);
  const [spinning, setSpinning] = useState(false);
  const [won, setWon] = useState(null);
  const size = Math.round(Math.min(width - layout.gutter * 2, 380, Math.max(260, height * 0.46)));

  // dilim sınırı ibreden geçerken hafif titreşim (yalnızca native)
  useEffect(() => {
    const id = rot.addListener(({ value }) => {
      rotNow.current = value;
      const k = Math.floor((value + SLICE / 2) / SLICE);
      if (k !== lastSlice.current) {
        lastSlice.current = k;
        if (Platform.OS !== 'web') haptic('select');
      }
    });
    return () => rot.removeListener(id);
  }, [rot, SLICE]);

  const spin = async () => {
    if (!ready || spinning) return;
    haptic('medium');
    setSpinning(true);
    let r;
    try {
      r = await spinWheel();
    } catch (e) {
      setSpinning(false);
      toast.error('Çark çevrilemedi', errorMessage(e));
      return;
    }
    if (!r?.ok) {
      setSpinning(false);
      haptic('error');
      const msg = { cooldown: 'Bugünkü hakkını kullandın. Geri sayım bitince yeniden çevirebilirsin.', disabled: 'Çark şu an kapalı.', no_prizes: 'Çarkta şu an ödül yok.' };
      toast.info('Çevrilemedi', msg[r?.code] || 'Birazdan tekrar dener misin?');
      return;
    }
    // Yerel dilim listesinde sunucunun seçtiği ödül; katalog eskiyse sunucu index'i.
    const found = prizes.findIndex((p) => p.id === r.prize_id);
    const idx = found >= 0 ? found : Math.min(prizes.length - 1, Math.max(0, r.index || 0));
    const c = r.coupon || {};
    const coupon = { id: c.id, prizeId: c.prize_id || r.prize_id, prize: fillPrize(c.prize), wonAt: Date.parse(c.won_at) || Date.now(), expiresAt: Date.parse(c.expires_at) || Date.now() + wheelCfg.couponDays * 86400000, usedAt: null };
    AccessibilityInfo.announceForAccessibility?.('Çark dönüyor');
    // i. dilimin ortası ibreye gelsin: dönüş ≡ −i·45° (mod 360), dilim içinde küçük sapma
    const jitter = (Math.random() - 0.5) * SLICE * 0.6;
    const cur = rotNow.current;
    const target = (((-idx * SLICE + jitter - cur) % 360) + 360) % 360;
    const to = cur + (reduce ? 360 : 360 * 6) + target;
    Animated.timing(rot, {
      toValue: to,
      duration: reduce ? 1200 : 5600,
      easing: reduce ? Easing.out(Easing.quad) : Easing.bezier(0.12, 0.7, 0.12, 1),
      useNativeDriver: ND,
    }).start(() => {
      setSpinning(false);
      haptic('success');
      setWon(coupon);
    });
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.forest }}>
      <ScreenStatusBar style="light" />
      <Screen bg={colors.forest} header={<ScreenHeader title="Günün Çarkı" dark close />} contentStyle={{ alignItems: 'center' }}>
        <Text maxFontSizeMultiplier={1.3} style={styles.over}>{wheelCfg.cooldownHours === 24 ? 'HER GÜN BİR HAK' : `HER ${wheelCfg.cooldownHours} SAATTE BİR HAK`}</Text>
        <Text maxFontSizeMultiplier={1.3} accessibilityRole="header" style={styles.title}>Çevir, indirimini kap</Text>
        <Text maxFontSizeMultiplier={1.4} style={styles.sub}>
          {enabled ? `${[...new Set(prizes.map((p) => p.label).filter(Boolean))].slice(0, 5).join(', ')} indirimleri seni bekliyor.` : 'Çark şu an kapalı. Yakında yeniden açılacak; kuponların aşağıda.'}
        </Text>

        <View
          style={{ marginTop: space.xl }}
          accessible
          accessibilityLabel={`Çark. Dilimler: ${prizes.map((p) => p.title).join(', ')}.`}
        >
          <Wheel size={size} rotation={rot}>
            <Pressable
              onPress={spin}
              disabled={!ready || spinning}
              accessibilityRole="button"
              accessibilityLabel="Çarkı çevir"
              style={({ pressed }) => [styles.hubBtn, pressed && { opacity: 0.8 }]}
            >
              {ready && !spinning ? (
                <Text allowFontScaling={false} style={[styles.hubText, { fontSize: size * 0.045 }]}>ÇEVİR</Text>
              ) : (
                <Icon name={spinning ? 'sparkles' : 'lock'} size={size * 0.075} color={colors.accentOnInverse} strokeWidth={1.8} />
              )}
            </Pressable>
          </Wheel>
        </View>

        <View style={styles.action}>
          {!enabled ? (
            <View style={styles.timer}>
              <Text maxFontSizeMultiplier={1.3} style={styles.timerLabel}>ÇARK KAPALI</Text>
              <Text maxFontSizeMultiplier={1.3} style={styles.timerNote}>Yakında yeniden açılacak</Text>
            </View>
          ) : ready || spinning ? (
            <Button
              title={spinning ? 'Çark dönüyor…' : 'Çarkı çevir'}
              icon={spinning ? undefined : 'rotate-cw'}
              variant="accent"
              onPress={spin}
              disabled={spinning}
              style={{ alignSelf: 'stretch' }}
              accessibilityHint="Bugünkü hakkını kullanır ve bir indirim kuponu kazanırsın"
            />
          ) : (
            <View
              accessible
              accessibilityRole="timer"
              accessibilityLabel={`Bugünkü hakkını kullandın. Yeni hakkın ${formatLeft(left)} sonra.`}
              style={styles.timer}
            >
              <Text maxFontSizeMultiplier={1.3} style={styles.timerLabel}>YENİ HAKKIN</Text>
              <Text allowFontScaling={false} style={styles.timerValue}>{formatLeft(left)}</Text>
              <Text maxFontSizeMultiplier={1.3} style={styles.timerNote}>sonra açılır · yine gel</Text>
            </View>
          )}
        </View>

        <View style={styles.coupons}>
          <View style={styles.couponsHead}>
            <Text maxFontSizeMultiplier={1.3} style={styles.couponsTitle}>Kuponların</Text>
            {active.length ? <Text maxFontSizeMultiplier={1.3} style={styles.couponsCount}>{active.length} aktif</Text> : null}
          </View>
          {active.length ? (
            active.map((c) => <CouponTicket key={c.id} coupon={c} now={now} dark style={{ marginTop: space.sm }} />)
          ) : (
            <View style={styles.empty}>
              <Icon name="ticket-percent" size={20} color={colors.accentOnInverse} />
              <Text maxFontSizeMultiplier={1.4} style={styles.emptyText}>Henüz kuponun yok. Çarkı çevir, kazandığın kupon burada görünsün.</Text>
            </View>
          )}
          <Text maxFontSizeMultiplier={1.4} style={styles.rules}>
            Kuponlar {wheelCfg.couponDays} gün geçerlidir, tek kullanımlıktır, nakde çevrilemez ve başka kampanyalarla birleştirilemez. Kupon kasadaki QR okutularak kullanılır.
          </Text>
        </View>
      </Screen>
      {won ? <Result coupon={won} onClose={() => setWon(null)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  over: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.4, color: colors.accentOnInverse, marginTop: space.xs, textAlign: 'center' },
  title: { fontFamily: fonts.serif, fontSize: 30, lineHeight: 36, color: colors.cream, textAlign: 'center', marginTop: space.xxs },
  sub: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 22, color: colors.textOnInverseSecondary, textAlign: 'center', marginTop: space.xs, maxWidth: 340 },
  hubBtn: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  hubText: { fontFamily: fonts.extrabold, letterSpacing: 1.2, color: colors.accentOnInverse },
  action: { width: '100%', maxWidth: 380, marginTop: space.xl, minHeight: 56, justifyContent: 'center' },
  timer: { alignItems: 'center', paddingVertical: space.sm, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairlineInverse },
  timerLabel: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.4, color: colors.textOnInverseSecondary },
  timerValue: { fontFamily: fonts.serifBlack, fontVariant: ['lining-nums', 'tabular-nums'], fontSize: 34, lineHeight: 40, color: colors.accentOnInverse, marginTop: 2 },
  timerNote: { fontFamily: fonts.medium, fontSize: 13, color: colors.textOnInverseSecondary },
  coupons: { width: '100%', maxWidth: 480, marginTop: space.xxl },
  couponsHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  couponsTitle: { fontFamily: fonts.serif, fontSize: 22, lineHeight: 28, color: colors.cream },
  couponsCount: { fontFamily: fonts.bold, fontSize: 13, color: colors.accentOnInverse },
  empty: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm, padding: space.md, borderRadius: radius.lg, backgroundColor: 'rgba(247,243,234,0.06)' },
  emptyText: { flex: 1, fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: colors.textOnInverseSecondary },
  rules: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 17, color: colors.textOnInverseSecondary, opacity: 0.8, marginTop: space.lg },

  back: { ...StyleSheet.absoluteFillObject, zIndex: 50, elevation: 50, backgroundColor: 'rgba(10,22,14,0.72)', alignItems: 'center', justifyContent: 'center' },
  card: { backgroundColor: colors.surface, borderRadius: radius.xl, overflow: 'hidden', ...elevation.float },
  cardTop: { alignItems: 'center', paddingTop: space.lg, paddingBottom: space.md },
  cardOver: { fontFamily: fonts.extrabold, fontSize: 11, letterSpacing: 1.4 },
  cardValueRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.xs },
  cardValue: { fontFamily: fonts.serifBlack, fontVariant: ['lining-nums'], fontSize: 46, lineHeight: 54 },
  cardCut: { height: 20, justifyContent: 'center' },
  cardNotch: { position: 'absolute', top: 0, width: 20, height: 20, borderRadius: 10, backgroundColor: '#0E2014' },
  cardDash: { marginHorizontal: space.lg, borderTopWidth: 1.5, borderColor: colors.hairlineStrong, borderStyle: 'dashed' },
  cardBody: { paddingHorizontal: space.xl, paddingBottom: space.lg, paddingTop: space.xs, alignItems: 'center' },
  codeRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.md, paddingHorizontal: space.md, paddingVertical: space.xs, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted },
  code: { fontFamily: fonts.extrabold, fontSize: 14, letterSpacing: 1.2, color: colors.textStrong },
  codeNote: { fontFamily: fonts.semibold, fontSize: 12, color: colors.accentText },
});
