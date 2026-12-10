/**
 * Ana sayfada panel ayarlarına bağlı kartlar (Koordinat ana sayfa kartlarının Serenity uyarlaması):
 *  - Saatli kampanya   (Ayarlar → Sadakat & Kampanya → Kampanya · app_settings campaign.timed)
 *  - Doğum günü ikramı (Ayarlar → Doğum Günü · get_my_birthday_reward)
 *  - Mekânda           (Ayarlar → Sadakat → Mekânda sayılma süresi · my_presence / qr_presence)
 * Her kart koşulu sağlanmazsa hiç çizilmez.
 */
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';

import { Icon, PressableScale, T } from './ui';
import { rpc } from '../lib/api';
import { hourLabel, isCampaignLive, usePublicSetting } from '../lib/appConfig';
import { useBirthdayReward } from '../lib/birthday';
import { fillItem, useLoyaltyItem } from '../lib/loyaltyItem';
import { useSession } from '../lib/session';
import { colors, fonts, radius, space } from '../theme';

export default function HomeSettingsCards() {
  return (
    <>
      <BirthdayCard />
      <TimedCampaignCard />
      <PresenceCard />
    </>
  );
}

// Saat aralığı dışında kart kendiliğinden kaybolur (dakikada bir yeniden değerlendirilir).
function TimedCampaignCard() {
  const campaign = usePublicSetting('campaign.timed');
  const item = useLoyaltyItem();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  if (!isCampaignLive(campaign, now)) return null;
  const range = `${hourLabel(Number(campaign.startHour))}–${hourLabel(Number(campaign.endHour))}`;
  // Panel metinlerindeki {urun…} yer tutucuları sadakat ödül ürünüyle doldurulur.
  const title = fillItem(campaign.title, item) || 'Şu an kampanya var';
  const text = fillItem(campaign.text, item) || `${range} arası geçerli.`;
  return (
    <View style={[styles.row, styles.campaign]} accessible accessibilityLabel={`${title}. ${text}. ${range} arası.`}>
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
      <View style={[styles.row, styles.birthday]} accessible accessibilityLabel={`İyi ki doğdun${name}. Pastanı aldın, afiyet olsun.`}>
        <Icon name="cake" size={20} color={colors.accentText} />
        <View style={{ flex: 1 }}>
          <T v="subhead">İyi ki doğdun{name}! 🎂</T>
          <T v="footnote">Pastanı aldın — afiyet olsun!</T>
        </View>
      </View>
    );
  }
  return (
    <PressableScale
      onPress={() => router.push({ pathname: '/scan', params: { mode: 'birthday' } })}
      accessibilityLabel={`İyi ki doğdun${name}. Doğum günü pastan bizden. Kasadaki QR'ı okutmak için dokun`}
      scaleTo={0.98}
      style={[styles.row, styles.birthday]}
    >
      <Icon name="cake" size={20} color={colors.accentText} />
      <View style={{ flex: 1 }}>
        <T v="subhead">İyi ki doğdun{name}! 🎂</T>
        <T v="footnote">Pastan bizden — kasada QR&apos;ı okut, “Doğum günü ikramı”nı seç. Yalnız bugün geçerli.</T>
      </View>
      <Icon name="chevron-right" size={18} color={colors.accentText} />
    </PressableScale>
  );
}

const timeOf = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
};

// Son N dakikada kasada QR okutanlar "mekânda" sayılır (N panelden). Adlar maskeli gelir.
function PresenceCard() {
  const signedIn = useSession((s) => s.status === 'signedIn');
  const [me, setMe] = useState(null);
  const [people, setPeople] = useState(null);
  const [open, setOpen] = useState(false);

  const load = useCallback(() => {
    if (!signedIn) return;
    rpc('my_presence')
      .then((r) => setMe(r && typeof r === 'object' ? r : null))
      .catch(() => {});
  }, [signedIn]);
  useFocusEffect(load);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      rpc('qr_presence')
        .then((rows) => setPeople(Array.isArray(rows) ? rows : []))
        .catch(() => setPeople([]));
    }
  };

  const count = Number(me?.people) || 0;
  if (!signedIn || count <= 0) return null;
  const others = Math.max(0, count - (me?.active ? 1 : 0));
  const title = me?.active
    ? others > 0
      ? `Mekândasın · seninle birlikte ${count} kişi`
      : 'Mekândasın'
    : `Şu an mekânda ${count} kişi var`;
  const sub = me?.active && me?.expires_at ? `Listede ${timeOf(me.expires_at)}'e kadar görünürsün` : 'Kasada QR okutanlar burada görünür';

  return (
    <PressableScale onPress={toggle} accessibilityLabel={`${title}. ${sub}`} accessibilityState={{ expanded: open }} scaleTo={0.99} style={[styles.row, styles.presence, open && { flexWrap: 'wrap' }]}>
      <Icon name="users" size={20} color={colors.primary} />
      <View style={{ flex: 1 }}>
        <T v="subhead">{title}</T>
        <T v="footnote">{sub}</T>
      </View>
      <Icon name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.primary} />
      {open ? (
        <View style={styles.people}>
          {(people || []).slice(0, 30).map((p, i) => (
            <View key={i} style={[styles.person, p.is_me && styles.personMe]}>
              <T v="caption" style={{ color: p.is_me ? colors.textOnPrimary : colors.text }}>
                {p.is_me ? 'Sen' : p.initials}
              </T>
            </View>
          ))}
        </View>
      ) : null}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm, paddingVertical: space.sm, paddingHorizontal: space.md, minHeight: 56, borderRadius: radius.lg },
  campaign: { backgroundColor: colors.primarySoft },
  birthday: { backgroundColor: colors.accentSoft },
  presence: { backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline },
  badge: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  emoji: { fontFamily: fonts.regular, fontSize: 18, lineHeight: 22 },
  pill: { paddingHorizontal: space.xs, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: colors.primary },
  people: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, paddingTop: space.xs },
  person: { paddingHorizontal: space.sm, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: colors.surfaceMuted },
  personMe: { backgroundColor: colors.primary },
});
