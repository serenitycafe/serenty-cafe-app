// Anasayfa "Duyurular" (Koordinat components/home/AnnouncementsSection.js uyarlaması).
// Her duyuru kendi yumuşak zemininde; tonlar paletin açık akrabalarından sırayla dağıtılır
// (sayfanın asıl vurgularıyla — Huzur Kartı, ücretsiz ödül şeridi — yarışmasın diye soluk).
// Metinler {damga} / {bedava} / {urun…} yer tutucularını destekler (sunucudaki sadakat ayarıyla çözülür).
import { memo, useCallback, useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { colors, radius, space } from '../../theme';
import { useLoyaltyItem } from '../../lib/loyaltyItem';
import { liveAnnouncements, useHomeContentStore } from '../../state/homeContent';
import { Icon, SectionHeader, T } from '../ui';
import { withStampGoal } from './HowItWorks';

// Panel ikon anahtarı (Koordinat Ionicons adları) → Lucide.
const ICONS = { cafe: 'coffee', ribbon: 'award', gift: 'gift', star: 'star', megaphone: 'megaphone', sparkles: 'sparkles' };

// bg: kart zemini · icon: ikon kutusu · fg: ikon + başlık (WCAG AA üzerinde).
const TINTS = [
  { bg: colors.greenSoft, icon: '#D3E1CE', fg: colors.forest },
  { bg: colors.goldSoft, icon: '#EADBB9', fg: colors.accentText },
  { bg: colors.sageSoft, icon: '#DCE5D5', fg: colors.green },
  { bg: '#F6EFE3', icon: colors.surfaceOat, fg: colors.textEspresso },
];

function Announcements({ stampGoal, freePerCard, style }) {
  const all = useHomeContentStore((s) => s.announcements);
  const item = useLoyaltyItem();
  useEffect(() => {
    useHomeContentStore.getState().hydrate();
  }, []);
  useFocusEffect(
    useCallback(() => {
      useHomeContentStore.getState().refresh();
    }, []),
  );
  const list = useMemo(() => liveAnnouncements(all), [all]);
  if (!list.length) return null;

  return (
    <View style={style}>
      <SectionHeader serif eyebrow="Kafeden haberler" title="Duyurular" />
      {list.map((a, i) => {
        const tint = TINTS[i % TINTS.length];
        const title = withStampGoal(a.title, stampGoal, freePerCard, item);
        const text = withStampGoal(a.text, stampGoal, freePerCard, item);
        return (
          <View key={a.id} style={[styles.card, { backgroundColor: tint.bg }]} accessible accessibilityLabel={[title, text].filter(Boolean).join('. ')}>
            <View style={[styles.icon, { backgroundColor: tint.icon }]}>
              <Icon name={ICONS[a.icon] || 'coffee'} size={22} color={tint.fg} />
            </View>
            <View style={{ flex: 1 }}>
              {title ? <T v="headline" style={{ color: tint.fg }}>{title}</T> : null}
              {text ? <T v="footnote" style={{ marginTop: 2 }}>{text}</T> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

export default memo(Announcements);

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.lg, marginBottom: space.sm },
  icon: { width: 44, height: 44, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
});
