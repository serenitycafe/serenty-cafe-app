// "Kartım" alt sayfası: sekme çubuğundaki QR düğmesi açar.
// Seçenekler: QR okut, (varsa) Ücretsiz ödül ürünü kullan, Arkadaşına gönder.
// Uygulama kasiyere kod göstermez: her işlem müşterinin kasadaki QR'ı okutmasıyla yapılır.
// Arka plana dokunmak, aşağı kaydırmak, Kapat düğmesi veya Android geri tuşu kapatır.
// Bir seçeneğe dokununca önce sayfa kapanır, sonra ilgili ekran açılır.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Modal, PanResponder, Platform, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, elevation, fonts, layout, motion, radius, space } from '../theme';
import { useLoyaltyItem } from '../lib/loyaltyItem';
import QRCode from 'react-native-qrcode-svg';
import { useApp } from '../state/AppState';
import { useCatalogStore } from '../state/catalog';
import { formatMemberCode } from './LoyaltyCard';
import { Icon, IconButton, PressableScale, ProgressBar, T, haptic, useResponsive } from './ui';
import { t } from '../i18n';

const ND = Platform.OS !== 'web';
const SHEET_MAX = 520; // tablette sayfa genişliği

// Sistem ayarı "Hareketi azalt" açık mı? (iOS/Android, web'de prefers-reduced-motion)
export function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((v) => alive && setReduce(!!v))
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (v) => setReduce(!!v));
    return () => {
      alive = false;
      sub?.remove?.();
    };
  }, []);
  return reduce;
}

const TONES = {
  // ana eylem: dolu yeşil satır
  primary: { bg: colors.primary, border: colors.primary, tile: 'rgba(23,34,27,0.14)', icon: colors.textOnPrimary, title: colors.textOnPrimary, body: 'rgba(23,34,27,0.78)', chevron: colors.textOnPrimary },
  default: { bg: colors.surface, border: colors.hairline, tile: colors.primarySoft, icon: colors.primary, title: colors.textStrong, body: colors.textSecondary, chevron: colors.textTertiary },
  // ödül: altın vurgu (gold yalnızca dolgu, metin accentText)
  gold: { bg: colors.accentSoft, border: colors.accent, tile: colors.accent, icon: colors.forest, title: colors.textStrong, body: colors.accentText, chevron: colors.accentText },
  disabled: { bg: colors.surfaceMuted, border: colors.surfaceMuted, tile: colors.surface, icon: colors.textTertiary, title: colors.textSecondary, body: colors.textSecondary, chevron: 'transparent' },
};

function Option({ icon, title, body, onPress, tone = 'default', disabled, badge, hint }) {
  const c = TONES[disabled ? 'disabled' : tone];
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      scaleTo={0.98}
      hapticKind="light"
      accessibilityLabel={`${title}. ${body}`}
      accessibilityHint={disabled ? undefined : hint}
      style={[styles.option, { backgroundColor: c.bg, borderColor: c.border }]}
    >
      <View style={[styles.tile, { backgroundColor: c.tile }]}>
        <Icon name={icon} size={24} color={c.icon} strokeWidth={1.9} />
        {badge ? (
          <View style={styles.badge} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <T v="caption" maxFontSizeMultiplier={1} style={styles.badgeText}>{badge}</T>
          </View>
        ) : null}
      </View>
      <View style={styles.optionText}>
        <T v="headline" style={[styles.optionTitle, { color: c.title }]}>{title}</T>
        <T v="footnote" style={{ color: c.body, marginTop: 2 }}>{body}</T>
      </View>
      {disabled ? <Icon name="lock" size={18} color={colors.textTertiary} /> : <Icon name="chevron-right" size={20} color={c.chevron} />}
    </PressableScale>
  );
}

export default function CardSheet({ visible, onClose }) {
  const insets = useSafeAreaInsets();
  const { isTablet } = useResponsive();
  const reduce = useReduceMotion();
  const { stamps, freeCoffees, user } = useApp();
  const item = useLoyaltyItem();
  const max = useCatalogStore((c) => c.stampGoal) || 8;
  const giftEnabled = useCatalogStore((c) => c.giftEnabled);
  const left = Math.max(0, max - stamps);
  const [showCode, setShowCode] = useState(false);

  const [mounted, setMounted] = useState(visible);
  const [h, setH] = useState(560);
  const p = useRef(new Animated.Value(0)).current; // 0 kapalı → 1 açık
  const drag = useRef(new Animated.Value(0)).current; // aşağı sürükleme (px)
  const closing = useRef(false);
  const after = useRef(null);

  const dismiss = useCallback(
    (then) => {
      if (closing.current) return;
      closing.current = true;
      after.current = typeof then === 'function' ? then : null;
      Animated.timing(p, { toValue: 0, duration: reduce ? motion.fast : motion.base, easing: Easing.in(Easing.cubic), useNativeDriver: ND }).start(() => {
        setMounted(false);
        onClose && onClose();
        const go = after.current;
        after.current = null;
        // modal kaldırıldıktan sonra yeni ekrana geç
        if (go) setTimeout(go, 0);
      });
    },
    [p, reduce, onClose],
  );

  useEffect(() => {
    if (visible) {
      closing.current = false;
      setShowCode(false);
      drag.setValue(0);
      p.setValue(0);
      setMounted(true);
      haptic('select');
      Animated.timing(p, { toValue: 1, duration: reduce ? motion.fast : 320, easing: Easing.out(Easing.cubic), useNativeDriver: ND }).start();
      AccessibilityInfo.announceForAccessibility?.(
        `${t('Kartım seçenekleri açıldı. {stamps} / {max} yaprak.', { stamps, max })}${freeCoffees > 0 ? ` ${t('{n} ücretsiz {poss2} var.', { n: freeCoffees, poss2: item.poss2, items: freeCoffees === 1 ? item.name : item.plural })}` : ''}`,
      );
    } else if (mounted && !closing.current) {
      dismiss();
    }
    // yalnızca görünürlük değişiminde çalışır
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const pan = useMemo(
    () =>
      PanResponder.create({
        // capture: satır üzerinde başlayan dikey sürükleme de sayfayı kapatabilsin
        onMoveShouldSetPanResponderCapture: (_, g) => g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx) * 1.5,
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_, g) => drag.setValue(Math.max(0, g.dy)),
        onPanResponderRelease: (_, g) => {
          if (g.dy > 96 || g.vy > 0.9) dismiss();
          else Animated.spring(drag, { toValue: 0, useNativeDriver: ND, speed: 20, bounciness: 4 }).start();
        },
        onPanResponderTerminate: () => Animated.spring(drag, { toValue: 0, useNativeDriver: ND }).start(),
      }),
    [drag, dismiss],
  );

  if (!mounted) return null;

  const go = (fn) => () => dismiss(fn);
  const translateY = Animated.add(reduce ? new Animated.Value(0) : p.interpolate({ inputRange: [0, 1], outputRange: [h + 48, 0] }), drag);

  return (
    <Modal visible transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={() => dismiss()}>
      <View style={StyleSheet.absoluteFill}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: p }]}>
          {/* ekran okuyucu için ayrı "Kapat" düğmesi var; arka plan yalnızca dokunmatik kısayol */}
          <Pressable style={StyleSheet.absoluteFill} onPress={() => dismiss()} accessible={false} importantForAccessibility="no" />
        </Animated.View>

        <View pointerEvents="box-none" style={[styles.dock, isTablet && { paddingBottom: insets.bottom + space.xl }]}>
          <Animated.View
            {...pan.panHandlers}
            onLayout={(e) => setH(e.nativeEvent.layout.height)}
            accessibilityViewIsModal
            style={[
              styles.sheet,
              isTablet ? styles.sheetTablet : { paddingBottom: Math.max(insets.bottom, space.md) + space.sm },
              { opacity: reduce ? p : 1, transform: [{ translateY }] },
            ]}
          >
            <View style={styles.handleArea} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <View style={styles.handle} />
            </View>

            <View style={styles.head}>
              <View style={{ flex: 1 }}>
                <T v="overline">{t('Huzur Kartım')}</T>
                <T v="title" accessibilityRole="header" style={{ marginTop: 2 }}>{t('Ne yapmak istersin?')}</T>
              </View>
              <IconButton name="x" label={t('Kapat')} variant="soft" iconSize={20} onPress={() => dismiss()} />
            </View>

            <View style={styles.progress} accessible accessibilityLabel={t('{stamps} / {max} yaprak. {left} {name} sonra bir {name} bizden.', { stamps, max, left, name: item.name, items: left === 1 ? item.name : item.plural })}>
              <View style={styles.progressRow}>
                <Icon name="leaf" size={16} color={colors.accentText} fill={colors.accent} />
                <T v="subhead" style={{ color: colors.textStrong }}>{t('{stamps} / {max} yaprak', { stamps, max })}</T>
                <T v="footnote" style={{ flex: 1 }} numberOfLines={2}>· {t('{left} {name} sonra bir {name} bizden', { left, name: item.name, items: left === 1 ? item.name : item.plural })}</T>
              </View>
              <ProgressBar value={stamps / max} color={colors.accent} track={colors.surfaceOat} style={{ marginTop: space.xs }} />
            </View>

            <View style={styles.options}>
              <Option
                tone="primary"
                icon="scan-qr-code"
                title={t('QR okut')}
                body={t('Kasadaki kodu okut, yaprağını kazan')}
                hint={t('Kamerayı açar; QR okununca kartına 1 yaprak eklenir')}
                onPress={go(() => router.push('/scan'))}
              />
              {freeCoffees > 0 ? (
                <Option
                  tone="gold"
                  icon="gift"
                  title={t('Ücretsiz {name} kullan', { name: item.name })}
                  badge={freeCoffees}
                  body={t("{n} {poss2} hazır, kasadaki QR'ı okut", { n: freeCoffees, poss2: item.poss2, items: freeCoffees === 1 ? item.name : item.plural })}
                  hint={t('Kamerayı açar; QR okununca ücretsiz {poss2} kullanılır', { poss2: item.poss2 })}
                  onPress={go(() => router.push({ pathname: '/scan', params: { mode: 'redeem' } }))}
                />
              ) : null}
              {giftEnabled ? (
                <Option
                  icon="hand-heart"
                  title={t('Arkadaşına gönder')}
                  body={freeCoffees > 0 ? t('Ücretsiz {poss2_acc} bir arkadaşına hediye et', { poss2_acc: item.poss2_acc }) : t('Ücretsiz {poss2} olduğunda gönderebilirsin', { poss2: item.poss2 })}
                  hint={t('Hediye ekranını açar')}
                  disabled={freeCoffees <= 0}
                  onPress={go(() => router.push('/gift'))}
                />
              ) : null}
            </View>

            {user.memberCode ? (
              <Pressable
                onPress={() => {
                  haptic('select');
                  setShowCode((v) => !v);
                }}
                accessibilityRole="button"
                accessibilityState={{ expanded: showCode }}
                accessibilityLabel={`${t('Üye numaram {code}.', { code: user.memberCode.split('').join(' ') })} ${showCode ? t('Kodu gizle') : t('Kasada göstermek için kodu aç')}`}
                style={styles.member}
              >
                <View style={styles.memberRow}>
                  <Icon name="id-card" size={18} color={colors.primary} />
                  <T v="subhead" style={{ flex: 1, color: colors.textStrong }}>{t('Üye no · {code}', { code: formatMemberCode(user.memberCode) })}</T>
                  <T v="footnote" style={{ color: colors.primary }}>{showCode ? t('Gizle') : t('Kodu göster')}</T>
                </View>
                {showCode ? (
                  <View style={styles.memberQr}>
                    <View style={styles.qrPaper}>
                      <QRCode value={user.memberCode} size={150} color="#17221B" backgroundColor="#FFFFFF" />
                    </View>
                    <T v="caption" style={{ textAlign: 'center', marginTop: space.xs }}>
                      {t('Telefonun QR okutamıyorsa kasiyere bu kodu göster; üye numaranla yaprağını işlesin.')}
                    </T>
                  </View>
                ) : null}
              </Pressable>
            ) : null}
          </Animated.View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: colors.overlay },
  dock: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    width: '100%',
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: layout.gutter,
    ...elevation.float,
  },
  sheetTablet: { maxWidth: SHEET_MAX, borderRadius: radius.xl, paddingBottom: space.xl },
  handleArea: { alignItems: 'center', paddingTop: space.xs, paddingBottom: space.xxs },
  handle: { width: 40, height: 5, borderRadius: 3, backgroundColor: colors.hairlineStrong },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.xs },
  progress: { marginTop: space.md, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.hairline },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  options: { gap: space.xs, marginTop: space.md },
  member: { marginTop: space.sm, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.hairline },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  qrPaper: { padding: 12, borderRadius: radius.md, backgroundColor: '#FFFFFF', alignSelf: 'center' },
  memberQr: { alignItems: 'center', marginTop: space.md },
  option: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 76, paddingVertical: space.sm, paddingHorizontal: space.md, borderRadius: radius.lg, borderWidth: 1 },
  tile: { width: 48, height: 48, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  optionText: { flex: 1 },
  optionTitle: { fontSize: 16, lineHeight: 22 },
  // ikon karosunun köşesinde sayı (ör. hazır ücretsiz ödül ürünü)
  badge: { position: 'absolute', top: -6, right: -6, minWidth: 22, height: 22, paddingHorizontal: 5, borderRadius: 11, backgroundColor: colors.forest, borderWidth: 2, borderColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: colors.cream, fontFamily: fonts.bold, fontSize: 11, lineHeight: 14 },
});
