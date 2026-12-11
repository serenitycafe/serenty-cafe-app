import { useMemo } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { colors, fonts, space } from '../../theme';
import { useApp } from '../../state/AppState';
import { useCatalog } from '../../state/catalog';
import { useLevel } from '../../state/level';
import { capTr, useLoyaltyItem } from '../../lib/loyaltyItem';
import { Avatar, Icon, LaurelSprig, ListGroup, ListRow, PageTitle, Screen, T, Tag, Wordmark } from '../../components/ui';

const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';

function open(url) {
  if (url) Linking.openURL(url).catch(() => {});
}

// Dış bağlantı satırlarında chevron yerine "uygulama dışına çıkar" işareti
const External = <Icon name="arrow-up-right" size={18} color={colors.textTertiary} />;

function Stat({ value, label, first }) {
  return (
    <View style={[styles.stat, !first && styles.statSep]} accessible accessibilityLabel={`${label}: ${value}`}>
      <T v="headline" style={styles.statValue}>{value}</T>
      <T v="caption" numberOfLines={1}>{label}</T>
    </View>
  );
}

export default function Profile() {
  const { user, tier, totalCoffees, stamps, freeCoffees, metrics, unread, unreadFeedback } = useApp();
  const { business, stampGoal, achievements, referral } = useCatalog();
  const item = useLoyaltyItem();
  const level = useLevel();
  const studentStatus = level.isStudent ? 'Onaylı' : { pending: 'İnceleniyor', rejected: 'Reddedildi' }[level.verification?.status];
  const fullName = user.fullName || 'Serenity üyesi';
  const earned = useMemo(
    () => achievements.filter((a) => (Number(metrics?.[a.metric]) || 0) >= Math.max(1, Number(a.target) || 1)).length,
    [achievements, metrics],
  );

  return (
    <Screen tabBar>
      <PageTitle kicker="Huzur Kartı üyeliğin" title="Profil" />

      {/* Kimlik */}
      <View
        style={styles.identity}
        accessible
        accessibilityLabel={`${fullName}. ${tier.name} üye, üye numarası ${user.memberCode}.${user.memberSince ? ` ${user.memberSince} tarihinden beri üye.` : ''}`}
      >
        <Avatar icon size={64} />
        <View style={styles.identityText}>
          <T v="title" numberOfLines={1}>{fullName}</T>
          <Tag label={`${tier.name} üye${user.memberCode ? ` · No ${user.memberCode}` : ''}`} tone="accent" icon={tier.icon} style={styles.tag} />
          {level.discount > 0 || level.role?.name || level.isStudent ? (
            <View style={styles.levelTags}>
              {level.discount > 0 ? <Tag label={`%${level.discount} indirim`} tone="primary" icon="percent" /> : null}
              {level.role?.name ? <Tag label={level.role.name} icon="tag" /> : null}
              {level.isStudent ? <Tag label="Öğrenci" icon="badge-check" /> : null}
            </View>
          ) : null}
          {user.memberSince ? <T v="footnote" style={styles.since}>{user.memberSince} tarihinden beri üye</T> : null}
        </View>
      </View>

      {/* Özet: üç değer, kart yerine ince çizgilerle ayrılmış tek satır */}
      <View style={styles.stats}>
        <Stat first value={totalCoffees} label={`Toplam ${item.name}`} />
        <Stat value={`${stamps}/${stampGoal}`} label="Yaprak" />
        <Stat value={freeCoffees} label={`Ücretsiz ${item.name}`} />
      </View>

      <ListGroup title="Hesap" style={styles.group}>
        <ListRow icon="gift" title="Ödüllerim" value={freeCoffees > 0 ? `${freeCoffees} ${item.name}` : undefined} onPress={() => router.push('/rewards')} accessibilityLabel={`Ödüllerim, ${freeCoffees} ücretsiz ${item.name}`} />
        <ListRow icon="history" title={`${capTr(item.name)} geçmişi`} onPress={() => router.push('/history')} />
        <ListRow
          icon="award"
          title="Rozetler & seviyeler"
          value={`${earned}/${achievements.length}`}
          onPress={() => router.push('/achievements')}
          accessibilityLabel={`Rozetler ve seviyeler, ${earned} / ${achievements.length} rozet açıldı`}
        />
        <ListRow
          icon="user-plus"
          title="Arkadaşını davet et"
          subtitle={referral?.rewardStamps ? `İlk ${item.loc} ikinize ${referral.rewardStamps} yaprak` : undefined}
          onPress={() => router.push('/invite')}
        />
        <ListRow
          icon="badge-check"
          title="Öğrenci doğrulama"
          value={studentStatus}
          onPress={() => router.push('/student')}
          accessibilityLabel={`Öğrenci doğrulama${studentStatus ? `, ${studentStatus}` : ''}`}
        />
        <ListRow icon="bell" title="Bildirimler" value={unread > 0 ? `${unread} yeni` : undefined} onPress={() => router.push('/notifications')} accessibilityLabel={`Bildirimler${unread > 0 ? `, ${unread} okunmamış` : ''}`} />
        <ListRow icon="settings" title="Ayarlar" subtitle="Profil, bildirim tercihleri, gizlilik, hesap" onPress={() => router.push('/settings')} />
      </ListGroup>

      <ListGroup title="Serenity Cafe" style={styles.group}>
        <ListRow
          icon="message-square-text"
          title="Görüş & öneri"
          value={unreadFeedback > 0 ? `${unreadFeedback} yanıt` : undefined}
          onPress={() => router.push('/feedback')}
          accessibilityLabel={`Görüş ve öneri${unreadFeedback > 0 ? `, ${unreadFeedback} yeni yanıt` : ''}`}
        />
        {business.phone ? (
          <ListRow icon="phone" title="Bize ulaş" subtitle={business.phone} chevron={false} right={External} onPress={() => open(business.phoneTel)} accessibilityLabel={`Bize ulaş, ${business.phone}`} accessibilityHint="Telefon uygulamasında arama başlatır" />
        ) : null}
        {business.instagramUrl ? (
          <ListRow icon="instagram" title="Instagram" subtitle={business.instagram ? `@${business.instagram}` : undefined} chevron={false} right={External} onPress={() => open(business.instagramUrl)} accessibilityHint="Instagram'da açılır" />
        ) : null}
        {business.mapsUrl ? (
          <ListRow icon="navigation" title="Yol tarifi" subtitle={business.region} chevron={false} right={External} onPress={() => open(business.mapsUrl)} accessibilityHint="Haritalar uygulamasında açılır" />
        ) : null}
      </ListGroup>

      {/* Marka imzası */}
      <View style={styles.signoff} accessible accessibilityLabel={`${business.name}. ${business.slogan || ''} ${business.region || ''}. Sürüm ${APP_VERSION}`}>
        <LaurelSprig size={26} color={colors.sage} />
        <Wordmark size="sm" align="center" />
        {business.slogan ? <T v="footnote" style={styles.slogan}>{business.slogan}</T> : null}
        <T v="caption" style={styles.version}>
          {[business.region, `Sürüm ${APP_VERSION}`].filter(Boolean).join(' · ')}
        </T>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  identityText: { flex: 1, alignItems: 'flex-start' },
  tag: { marginTop: space.xs },
  levelTags: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: space.xs },
  since: { marginTop: space.xs },
  stats: {
    flexDirection: 'row',
    marginTop: space.xl,
    paddingVertical: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth * 2,
    borderBottomWidth: StyleSheet.hairlineWidth * 2,
    borderColor: colors.hairline,
  },
  stat: { flex: 1, alignItems: 'center', paddingVertical: space.xxs },
  statSep: { borderLeftWidth: StyleSheet.hairlineWidth * 2, borderLeftColor: colors.hairline },
  statValue: { color: colors.textStrong },
  group: { marginTop: space.xl },
  signoff: { alignItems: 'center', gap: space.xs, marginTop: space.huge },
  slogan: { fontFamily: fonts.serifItalic, fontSize: 16, lineHeight: 22, color: colors.primary },
  version: { textAlign: 'center' },
});
