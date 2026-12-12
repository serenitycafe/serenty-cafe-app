import { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { settleConfirm, useConfirm } from '../lib/confirm';
import { colors, layout, radius, space } from '../theme';
import { Button, Icon, Ornament, T, haptic } from './ui';

const ND = Platform.OS !== 'web';

/**
 * lib/confirm'ün görünümü: alttan açılan, marka diline uygun onay sayfası.
 * Koyu yarı saydam perde, cream kart, tutamak, simge diski, serif başlık, açıklama, iki düğme.
 * Perdeye dokunmak / Android geri tuşu = Vazgeç.
 */
export default function ConfirmHost() {
  const current = useConfirm((s) => s.current);
  const insets = useSafeAreaInsets();
  const [shown, setShown] = useState(null);
  const a = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (current) {
      setShown(current);
      a.setValue(0);
      haptic(current.destructive ? 'warning' : 'light');
      Animated.timing(a, { toValue: 1, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: ND }).start();
    } else if (shown) {
      Animated.timing(a, { toValue: 0, duration: 180, easing: Easing.in(Easing.cubic), useNativeDriver: ND }).start(() => setShown(null));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- yalnız yeni istekte tetiklenir
  }, [current]);

  useEffect(() => {
    if (!current) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      settleConfirm(null);
      return true;
    });
    return () => sub.remove();
  }, [current]);

  if (!shown) return null;
  const icon = shown.icon || (shown.destructive ? 'triangle-alert' : 'info');
  const tone = shown.destructive ? colors.danger : colors.primary;

  return (
    <Modal transparent visible animationType="none" statusBarTranslucent onRequestClose={() => settleConfirm(null)}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: a }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => settleConfirm(null)} accessibilityRole="button" accessibilityLabel={shown.cancelText} />
      </Animated.View>
      <View pointerEvents="box-none" style={styles.dock}>
        <Animated.View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            { paddingBottom: insets.bottom + space.md },
            { transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [320, 0] }) }] },
          ]}
        >
          <View style={styles.grabber} />
          <View style={[styles.disc, { backgroundColor: shown.destructive ? colors.dangerSoft : colors.primarySoft }]}>
            <Icon name={icon} size={22} color={tone} strokeWidth={1.9} />
          </View>
          <T v="title" accessibilityRole="header" style={styles.title}>{shown.title}</T>
          {shown.message ? <T v="callout" style={styles.message}>{shown.message}</T> : null}
          <Ornament style={{ marginVertical: space.lg, width: 140 }} />
          {shown.options ? (
            <View style={{ gap: space.xs }}>
              {shown.options.map((o) => (
                <Button
                  key={o.key}
                  title={o.label}
                  variant="secondary"
                  onPress={() => {
                    haptic('select');
                    settleConfirm(o.key);
                  }}
                />
              ))}
            </View>
          ) : (
            <Button
              title={shown.confirmText}
              variant={shown.destructive ? 'destructive' : 'primary'}
              onPress={() => {
                haptic(shown.destructive ? 'heavy' : 'select');
                settleConfirm(true);
              }}
            />
          )}
          <Button title={shown.cancelText} variant="tertiary" onPress={() => settleConfirm(null)} style={{ marginTop: space.xs }} />
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: 'rgba(15,38,23,0.55)' },
  dock: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    width: '100%',
    maxWidth: layout.maxWidth,
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingTop: space.lg,
    paddingHorizontal: layout.gutter,
    alignItems: 'stretch',
  },
  grabber: { position: 'absolute', top: 8, alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: colors.hairlineStrong },
  disc: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginTop: space.xs },
  title: { textAlign: 'center', marginTop: space.md },
  message: { textAlign: 'center', color: colors.textSecondary, marginTop: space.xs },
});
