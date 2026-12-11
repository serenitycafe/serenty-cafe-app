/**
 * Ayarlar › Görünüm ve dil: tema (Sistem · Açık · Koyu) ve dil (Sistem · Türkçe · English).
 * Seçim kaydedilir ve uygulama kısa bir geçişle yeniden yüklenir (stiller ve metinler açılışta
 * bir kez hesaplanır).
 */
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius, space, THEME_PREF } from '../theme';
import { getPref, reloadApp, setPref } from '../lib/prefs';
import { isEN, t } from '../i18n';
import { SegmentedControl } from './ui';

const SYS = isEN ? 'System' : 'Sistem';

function Block({ icon, title, hint, children }) {
  return (
    <View style={styles.block}>
      <View style={styles.head}>
        <Text maxFontSizeMultiplier={1.3} style={styles.title}>{title}</Text>
        {hint ? <Text maxFontSizeMultiplier={1.3} style={styles.hint}>{hint}</Text> : null}
      </View>
      {children}
    </View>
  );
}

export default function PrefPickers() {
  const [theme, setTheme] = useState(THEME_PREF);
  const [lang, setLang] = useState(() => getPref('lang'));
  const [busy, setBusy] = useState(false);

  const apply = (name, value, setLocal) => {
    setLocal(value);
    setPref(name, value);
    setBusy(true);
    // seçimin görünmesi için kısa bir an tanı, sonra yeni tema/dille aç
    setTimeout(() => reloadApp(), 350);
  };

  return (
    <View style={styles.card}>
      <Block title={t('Görünüm')} hint={theme === 'system' ? t('Telefonun temasını izler') : null}>
        <SegmentedControl
          value={theme}
          onChange={(v) => v !== theme && apply('theme', v, setTheme)}
          options={[
            { value: 'system', label: SYS, icon: 'smartphone' },
            { value: 'light', label: isEN ? 'Light' : 'Açık', icon: 'sun' },
            { value: 'dark', label: isEN ? 'Dark' : 'Koyu', icon: 'moon' },
          ]}
        />
      </Block>
      <View style={styles.sep} />
      <Block title={t('Dil')} hint={lang === 'system' ? t('Telefonun dilini izler') : null}>
        <SegmentedControl
          value={lang}
          onChange={(v) => v !== lang && apply('lang', v, setLang)}
          options={[
            { value: 'system', label: SYS, icon: 'smartphone' },
            { value: 'tr', label: 'Türkçe' },
            { value: 'en', label: 'English' },
          ]}
        />
      </Block>
      {busy ? (
        <View style={styles.busy} accessibilityLiveRegion="polite">
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.hint}>{t('Uygulanıyor…')}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.md },
  block: { gap: space.sm },
  head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.sm },
  title: { fontFamily: fonts.bold, fontSize: 15, color: colors.textStrong },
  hint: { fontFamily: fonts.medium, fontSize: 12, color: colors.textSecondary },
  sep: { height: StyleSheet.hairlineWidth * 2, backgroundColor: colors.hairline, marginVertical: space.md },
  busy: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: space.md, justifyContent: 'center' },
});
