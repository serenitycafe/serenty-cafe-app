/**
 * Ana sayfada panel ayarlarına bağlı kartlar (Koordinat ana sayfa kartlarının Serenity uyarlaması):
 *  - Saatli kampanya   (Ayarlar → Sadakat & Kampanya → Kampanya · app_settings campaign.timed)
 *  - Doğum günü ikramı (Ayarlar → Doğum Günü · get_my_birthday_reward)
 * Her kart koşulu sağlanmazsa hiç çizilmez.
 */
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import { Icon, PressableScale, T } from './ui';
import { hourLabel, isCampaignLive, usePublicSetting } from '../lib/appConfig';
import { useBirthdayReward } from '../lib/birthday';
import { fillItem, useLoyaltyItem } from '../lib/loyaltyItem';
import { colors, fonts, radius, space } from '../theme';
import { t } from '../i18n';

export default function HomeSettingsCards() {
  return (
    <>
      <BirthdayCard />
      <TimedCampaignCard />
    </>
  );
}

// Saat aralığı dışında kart kendiliğinden kaybolur (dakikada bir yeniden değerlendirilir).
function TimedCampaignCard() {
  const campaign = usePublicSetting('campaign.timed');
  const item = useLoyaltyItem();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const iv = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(iv);
  }, []);
  if (!isCampaignLive(campaign, now)) return null;
  const range = `${hourLabel(Number(campaign.startHour))}–${hourLabel(Number(campaign.endHour))}`;
  // Panel metinlerindeki {urun…} yer tutucuları sadakat ödül ürünüyle doldurulur.
  const title = fillItem(campaign.title, item) || t('Şu an kampanya var');
  const text = fillItem(campaign.text, item) || t('{range} arası geçerli.', { range });
  return (
    <View style={[styles.row, styles.campaign]} accessible accessibilityLabel={`${title}. ${text}. ${t('{range} arası.', { range })}`}>
      <View style={[styles.badge, { backgroundColor: colors.surface }]}>
        <T v="headline" style={styles.emoji}>{fillItem(campaign.emoji, item) || item.emoji}</T>
      </View>
      <View style={{ flex: 1 }}>
        <T v="subhead" numberOfLines={1}>{title}</T>
        <T v="footnote" numberOfLines={2}>{text}</T>
      </View>
      <View style={styles.pill}>
        <T v="caption" style={{ color: colors.textOnPrimary }}>{range}</T>
      </View>
    </View>
  );
}

function BirthdayCard() {
  const b = useBirthdayReward();
  if (!b.is_birthday) return null;
  const name = b.first_name ? `, ${b.first_name}` : '';
  if (!b.has_reward) {
    return (
      <View style={[styles.row, styles.birthday]} accessible accessibilityLabel={t('İyi ki doğdun{name}. Pastanı aldın, afiyet olsun.', { name })}>
        <Icon name="cake" size={20} color={colors.accentText} />
        <View style={{ flex: 1 }}>
          <T v="subhead">{t('İyi ki doğdun{name}! 🎂', { name })}</T>
          <T v="footnote">{t('Pastanı aldın — afiyet olsun!')}</T>
        </View>
      </View>
    );
  }
  return (
    <PressableScale
      onPress={() => router.push({ pathname: '/scan', params: { mode: 'birthday' } })}
      accessibilityLabel={t("İyi ki doğdun{name}. Doğum günü pastan bizden. Kasadaki QR'ı okutmak için dokun", { name })}
      scaleTo={0.98}
      style={[styles.row, styles.birthday]}
    >
      <Icon name="cake" size={20} color={colors.accentText} />
      <View style={{ flex: 1 }}>
        <T v="subhead">{t('İyi ki doğdun{name}! 🎂', { name })}</T>
        <T v="footnote">{t("Pastan bizden — kasada QR'ı okut, “Doğum günü ikramı”nı seç. Yalnız bugün geçerli.")}</T>
      </View>
      <Icon name="chevron-right" size={18} color={colors.accentText} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm, paddingVertical: space.sm, paddingHorizontal: space.md, minHeight: 56, borderRadius: radius.lg },
  campaign: { backgroundColor: colors.primarySoft },
  birthday: { backgroundColor: colors.accentSoft },
  badge: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  emoji: { fontFamily: fonts.regular, fontSize: 18, lineHeight: 22 },
  pill: { paddingHorizontal: space.xs, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: colors.primary },
});
