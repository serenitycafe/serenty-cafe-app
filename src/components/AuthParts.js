/** Giriş / kayıt / profil tamamlama ekranlarının ortak parçaları. */
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Svg, { Path } from 'react-native-svg';

import { colors, fonts, radius, space } from '../theme';
import { Icon, PressableScale, T, haptic } from './ui';
import { t } from '../i18n';

// Marka yönergeleri: Apple düğmesi siyah, Google düğmesi beyaz + çok renkli "G". Bu iki renk
// tasarım sistemi dışıdır ve yalnızca bu düğmelerde kullanılır.
const APPLE_BLACK = '#000000';

/** Google'ın çok renkli "G" logosu */
export function GoogleLogo({ size = 20 }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <Path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3c-1.6 4.7-6.1 8-11.3 8-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z" />
      <Path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <Path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <Path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" />
    </Svg>
  );
}

/** Apple / Google ile devam et — eşit boy, logo solda, metin ortada (Apple HIG). */
export function SocialButton({ provider, onPress, loading, disabled }) {
  const apple = provider === 'apple';
  const label = apple ? t('Apple ile devam et') : t('Google ile devam et');
  const fg = apple ? colors.white : colors.text;
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityLabel={label}
      accessibilityState={{ busy: !!loading }}
      containerStyle={disabled && !loading ? { opacity: 0.5 } : null}
      style={[styles.social, apple ? styles.socialApple : styles.socialGoogle]}
    >
      <View style={styles.socialLogo}>
        {loading ? <ActivityIndicator color={apple ? colors.white : colors.primary} /> : apple ? <Icon name="apple" size={22} color={fg} /> : <GoogleLogo size={20} />}
      </View>
      <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[styles.socialText, { color: fg }]}>
        {label}
      </Text>
    </PressableScale>
  );
}

/** "veya" ayıracı */
export function OrDivider({ label = t('veya'), style }) {
  return (
    <View style={[styles.or, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={styles.orLine} />
      <T v="caption" style={{ color: colors.textSecondary }}>{label}</T>
      <View style={styles.orLine} />
    </View>
  );
}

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
  social: { height: 54, borderRadius: radius.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xxxl },
  socialApple: { backgroundColor: APPLE_BLACK },
  socialGoogle: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.hairlineStrong },
  socialLogo: { position: 'absolute', left: space.lg, width: 24, alignItems: 'center' },
  socialText: { fontFamily: fonts.bold, fontSize: 16, letterSpacing: 0.1 },
  or: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  orLine: { flex: 1, height: StyleSheet.hairlineWidth * 2, backgroundColor: colors.hairline },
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
