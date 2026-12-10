import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, space } from '../theme';
import { Button, IconBadge, T, Wordmark } from './ui';

/** Uygulamanın yerine gösterilen tam ekran durum (güncelleme gerekli, hesap kapalı, bağlantı yok). */
export default function BlockingScreen({ icon = 'info', title, message, actionTitle, onAction, secondaryTitle, onSecondary }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.root, { paddingTop: insets.top + space.xl, paddingBottom: insets.bottom + space.xl }]}>
      <Wordmark size="sm" align="center" />
      <View style={styles.body}>
        <IconBadge name={icon} size={64} iconSize={28} />
        <T v="title" accessibilityRole="header" style={styles.title}>{title}</T>
        {message ? <T v="callout" style={styles.message}>{message}</T> : null}
      </View>
      <View style={styles.actions}>
        {actionTitle ? <Button title={actionTitle} onPress={onAction} /> : null}
        {secondaryTitle ? <Button title={secondaryTitle} variant="tertiary" onPress={onSecondary} /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: space.xl, alignItems: 'center' },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', maxWidth: 420 },
  title: { marginTop: space.lg, textAlign: 'center' },
  message: { marginTop: space.xs, textAlign: 'center', color: colors.textSecondary },
  actions: { width: '100%', maxWidth: 420, gap: space.sm },
});
