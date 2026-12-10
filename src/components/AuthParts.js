/** Giriş / kayıt / profil tamamlama ekranlarının ortak parçaları. */
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import { colors, fonts, space } from '../theme';
import { Icon, T, haptic } from './ui';

export function Checkbox({ value, onChange, children, accessibilityLabel }) {
  return (
    <Pressable
      onPress={() => {
        haptic('select');
        onChange(!value);
      }}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: value }}
      accessibilityLabel={accessibilityLabel}
      hitSlop={6}
      style={styles.row}
    >
      <View style={[styles.box, value && styles.boxOn]}>{value ? <Icon name="check" size={16} color={colors.textOnPrimary} strokeWidth={2.5} /> : null}</View>
      <View style={{ flex: 1 }}>{typeof children === 'string' ? <T v="footnote" style={styles.text}>{children}</T> : children}</View>
    </Pressable>
  );
}

/** Metin içinde yasal metin bağlantısı */
export function LegalLink({ slug, children }) {
  return (
    <T v="footnote" style={styles.link} accessibilityRole="link" onPress={() => router.push(`/legal/${slug}`)}>
      {children}
    </T>
  );
}

export function ErrorNote({ children }) {
  if (!children) return null;
  return (
    <View style={styles.error} accessibilityLiveRegion="polite">
      <Icon name="triangle-alert" size={16} color={colors.danger} />
      <T v="footnote" style={{ color: colors.danger, flex: 1 }}>{children}</T>
    </View>
  );
}

/** "GG.AA.YYYY" maskesi */
export function maskDate(raw) {
  const d = String(raw || '').replace(/\D/g, '').slice(0, 8);
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4, 8)].filter(Boolean).join('.');
}

/** "14.06.1995" → "1995-06-14" (geçersizse null). En az 13 yaş, en çok 110. */
export function trToIso(s) {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(s || ''));
  if (!m) return null;
  const [, dd, mm, yyyy] = m;
  const d = new Date(Date.UTC(+yyyy, +mm - 1, +dd));
  if (d.getUTCFullYear() !== +yyyy || d.getUTCMonth() !== +mm - 1 || d.getUTCDate() !== +dd) return null;
  const now = new Date();
  const age = now.getFullYear() - +yyyy - (now.getMonth() + 1 < +mm || (now.getMonth() + 1 === +mm && now.getDate() < +dd) ? 1 : 0);
  if (age < 13 || age > 110) return null;
  return `${yyyy}-${mm}-${dd}`;
}

export const isoToTr = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? `${m[3]}.${m[2]}.${m[1]}` : '';
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, paddingVertical: space.xxs },
  box: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: colors.hairlineStrong,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  boxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  text: { color: colors.text },
  link: { color: colors.primary, fontFamily: fonts.semibold, textDecorationLine: 'underline' },
  error: { flexDirection: 'row', alignItems: 'center', gap: space.xs, backgroundColor: colors.dangerSoft, padding: space.sm, borderRadius: 12, marginTop: space.md },
});
