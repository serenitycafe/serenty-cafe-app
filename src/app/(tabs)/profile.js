// Profil: üyelik kimliği (orman yeşili kart: altın halkalı monogram, seviye, özet ve seviye
// ilerlemesi) → hızlı erişim karoları → davet bandı (espresso) → hesap ve iletişim listeleri.
// Organic UI + Luxury Minimalism + Soft Geometry: yumuşak yuvarlak yüzeyler, sınırlı sıcak palet,
// koyu kimlik yüzeyinde altın vurgu; listelerde ikon çipleri anlamına göre ton alır.
import { useMemo } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, elevation, fonts, gradients, radius, space } from '../../theme';
import { useApp } from '../../state/AppState';
import { useCatalog } from '../../state/catalog';
import { useLevel } from '../../state/level';
import { capTr, useLoyaltyItem } from '../../lib/loyaltyItem';
import { Button, Icon, IconButton, LaurelSprig, ListGroup, ListRow, PageTitle, PressableScale, Screen, T, Wordmark } from '../../components/ui';

const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';

function open(url) {
  if (url) Linking.openURL(url).catch(() => {});
}

// Dış bağlantı satırlarında chevron yerine "uygulama dışına çıkar" işareti
const External = <Icon name="arrow-up-right" size={18} color={colors.textTertiary} />;

const initialsOf = (name) =>
  String(name || '')
    .split(' ')
    .map((s) => s[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toLocaleUpperCase('tr-TR');

/** Altın gradyan halkalı monogram (profil fotoğrafı yok). */
function Monogram({ name, size = 76 }) {
  const inner = size - 6;
  const letters = initialsOf(name);
  return (
    <LinearGradient colors={gradients.gold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: inner, height: inner, borderRadius: inner / 2, backgroundColor: colors.forestDeep, alignItems: 'center', justifyContent: 'center' }}>
        {letters ? (
          <Text maxFontSizeMultiplier={1} style={{ fontFamily: fonts.serif, fontSize: inner * 0.38, color: colors.accentOnInverse, letterSpacing: 0.5 }}>
            {letters}
          </Text>
        ) : (
          <Icon name="user" size={Math.round(inner * 0.44)} color={colors.accentOnInverse} strokeWidth={1.6} />
        )}
      </View>
    </LinearGradient>
  );
}

function HeroStat({ value, label, first }) {
  return (
    <View style={[styles.heroStat, !first && styles.heroStatSep]} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text maxFontSizeMultiplier={1.3} style={styles.heroStatValue}>{value}</Text>
      <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={styles.heroStatLabel}>{label}</Text>
    </View>
  );
}

function HeroTag({ icon, label }) {
  return (
    <View style={styles.heroTag}>
      {icon ? <Icon name={icon} size={12} color={colors.accentOnInverse} strokeWidth={2} /> : null}
      <Text maxFontSizeMultiplier={1.3} style={styles.heroTagText}>{label}</Text>
    </View>
  );
}

/** Hızlı erişim karosu: tonlu ikon çipi + başlık + kısa durum. */
const TILE = {
  gold: { bg: colors.tintGoldBg, fg: colors.accentText },
  coffee: { bg: colors.tintCoffeeBg, fg: colors.mocha },
  sage: { bg: colors.tintSageBg, fg: colors.tintSage },
  green: { bg: colors.tintGreenBg, fg: colors.primary },
};
function Tile({ icon, tint, title, meta, onPress, badge, accessibilityLabel }) {
  const t = TILE[tint];
  return (
    <PressableScale onPress={onPress} hapticKind="select" scaleTo={0.97} accessibilityLabel={accessibilityLabel || [title, meta].filter(Boolean).join(', ')} containerStyle={styles.tileWrap} style={styles.tile}>
      <View style={styles.tileTop}>
        <View style={[styles.tileIcon, { backgroundColor: t.bg }]}>
          <Icon name={icon} size={20} color={t.fg} />
        </View>
        {badge ? (
          <View style={styles.tileBadge}>
            <Text maxFontSizeMultiplier={1.2} style={styles.tileBadgeText}>{badge}</Text>
          </View>
        ) : (
          <Icon name="chevron-right" size={18} color={colors.textTertiary} />
        )}
      </View>
      <T v="subhead" numberOfLines={1} style={styles.tileTitle}>{title}</T>
      {meta ? <T v="caption" numberOfLines={1} style={{ marginTop: 2 }}>{meta}</T> : null}
    </PressableScale>
  );
}

export default function Profile() {
  const { user, tier, nextTier, totalCoffees, stamps, freeCoffees, metrics, unread, unreadFeedback } = useApp();
  const { business, stampGoal, achievements, referral } = useCatalog();
  const item = useLoyaltyItem();
  const level = useLevel();
  const studentStatus = level.isStudent ? 'Onaylı' : { pending: 'İnceleniyor', rejected: 'Reddedildi' }[level.verification?.status];
  const fullName = user.fullName || 'Serenity üyesi';
  const earned = useMemo(
    () => achievements.filter((a) => (Number(metrics?.[a.metric]) || 0) >= Math.max(1, Number(a.target) || 1)).length,
    [achievements, metrics],
  );
  const toNext = nextTier ? Math.max(0, nextTier.min - totalCoffees) : 0;
  const progress = nextTier ? Math.min(1, Math.max(0, (totalCoffees - tier.min) / Math.max(1, nextTier.min - tier.min))) : 1;

  return (
    <Screen tabBar>
      <PageTitle
        kicker="Huzur Kartı üyeliğin"
        title="Profil"
        right={<IconButton name="settings" label="Ayarlar" variant="chip" size={40} iconSize={20} onPress={() => router.push('/settings')} />}
      />

      {/* Kimlik kartı */}
      <LinearGradient
        colors={gradients.forest}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.hero, elevation.soft]}
        accessible
        accessibilityLabel={`${fullName}. ${tier.name} üye${user.memberCode ? `, üye numarası ${user.memberCode}` : ''}.${user.memberSince ? ` ${user.memberSince} tarihinden beri üye.` : ''} Toplam ${totalCoffees} ${item.name}, ${stamps} / ${stampGoal} yaprak, ${freeCoffees} ücretsiz ${item.name}.${nextTier ? ` ${nextTier.name} seviyesine ${toNext} ${item.name} kaldı.` : ''}`}
      >
        {/* Soft Geometry: yumuşak daireler + defne dalı filigranı */}
        <View pointerEvents="none" style={styles.orbGold} />
        <View pointerEvents="none" style={styles.orbSage} />
        <LaurelSprig size={120} color={colors.gold} opacity={0.1} style={styles.laurel} />

        <View style={styles.heroTop}>
          <Monogram name={user.fullName} />
          <View style={{ flex: 1 }}>
            <Text maxFontSizeMultiplier={1.3} style={styles.heroKicker}>{tier.name} üye</Text>
            <Text maxFontSizeMultiplier={1.3} numberOfLines={2} style={styles.heroName}>{fullName}</Text>
            {user.memberCode ? <Text maxFontSizeMultiplier={1.3} style={styles.heroCode}>NO · {user.memberCode}</Text> : null}
          </View>
        </View>

        {level.discount > 0 || level.role?.name || level.isStudent || user.memberSince ? (
          <View style={styles.heroTags}>
            {level.discount > 0 ? <HeroTag icon="percent" label={`%${level.discount} indirim`} /> : null}
            {level.role?.name ? <HeroTag icon="tag" label={level.role.name} /> : null}
            {level.isStudent ? <HeroTag icon="badge-check" label="Öğrenci" /> : null}
            {user.memberSince ? <HeroTag icon="calendar" label={`${user.memberSince}'den beri`} /> : null}
          </View>
        ) : null}

        <View style={styles.heroStats}>
          <HeroStat first value={totalCoffees} label={`Toplam ${item.name}`} />
          <HeroStat value={`${stamps}/${stampGoal}`} label="Yaprak" />
          <HeroStat value={freeCoffees} label={`Ücretsiz ${item.name}`} />
        </View>

        <View style={styles.progressHead}>
          <Text maxFontSizeMultiplier={1.3} style={styles.progressText}>
            {nextTier ? (
              <>
                <Text style={styles.progressStrong}>{nextTier.name}</Text> seviyesine {toNext} {item.name}
              </>
            ) : (
              'En yüksek seviyedesin'
            )}
          </Text>
          <Text maxFontSizeMultiplier={1.3} style={styles.progressPct}>%{Math.round(progress * 100)}</Text>
        </View>
        <View style={styles.track}>
          <LinearGradient colors={gradients.gold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[styles.fill, { width: `${Math.max(4, progress * 100)}%` }]} />
        </View>
      </LinearGradient>

      {/* Hızlı erişim */}
      <View style={styles.tiles}>
        <Tile icon="gift" tint="gold" title="Ödüllerim" meta={freeCoffees > 0 ? `${freeCoffees} ücretsiz ${item.name}` : 'Kartın ve kuponların'} badge={freeCoffees > 0 ? String(freeCoffees) : null} onPress={() => router.push('/rewards')} />
        <Tile icon="history" tint="coffee" title={`${capTr(item.name)} geçmişi`} meta="Ziyaretlerin" onPress={() => router.push('/history')} />
        <Tile icon="award" tint="sage" title="Rozetler" meta={`${earned}/${achievements.length} açıldı`} onPress={() => router.push('/achievements')} accessibilityLabel={`Rozetler ve seviyeler, ${earned} / ${achievements.length} rozet açıldı`} />
        <Tile icon="badge-check" tint="green" title="Öğrenci" meta={studentStatus || 'İndirimini doğrula'} onPress={() => router.push('/student')} accessibilityLabel={`Öğrenci doğrulama${studentStatus ? `, ${studentStatus}` : ''}`} />
      </View>

      {/* Davet bandı */}
      <LinearGradient colors={gradients.espresso} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.invite, elevation.soft]}>
        <View pointerEvents="none" style={styles.inviteOrb} />
        <View style={{ flex: 1 }}>
          <Text maxFontSizeMultiplier={1.3} style={styles.inviteKicker}>Birlikte daha keyifli</Text>
          <Text maxFontSizeMultiplier={1.3} style={styles.inviteTitle}>Arkadaşını davet et</Text>
          <Text maxFontSizeMultiplier={1.4} style={styles.inviteBody}>
            {referral?.rewardStamps ? `İlk ${item.loc} ikinize ${referral.rewardStamps} yaprak hediye.` : 'Kodunu paylaş, Serenity’de buluşun.'}
          </Text>
        </View>
        <Button title="Davet et" variant="accent" small icon="user-plus" onPress={() => router.push('/invite')} />
      </LinearGradient>

      <ListGroup title="Hesap" style={styles.group}>
        <ListRow icon="bell" tint="green" title="Bildirimler" value={unread > 0 ? `${unread} yeni` : undefined} onPress={() => router.push('/notifications')} accessibilityLabel={`Bildirimler${unread > 0 ? `, ${unread} okunmamış` : ''}`} />
        <ListRow icon="settings" tint="sage" title="Ayarlar" subtitle="Profil, bildirim tercihleri, gizlilik, hesap" onPress={() => router.push('/settings')} />
      </ListGroup>

      <ListGroup title="Serenity Cafe" style={styles.group}>
        <ListRow
          icon="message-square-text"
          tint="coffee"
          title="Görüş & öneri"
          value={unreadFeedback > 0 ? `${unreadFeedback} yanıt` : undefined}
          onPress={() => router.push('/feedback')}
          accessibilityLabel={`Görüş ve öneri${unreadFeedback > 0 ? `, ${unreadFeedback} yeni yanıt` : ''}`}
        />
        {business.phone ? (
          <ListRow icon="phone" tint="coffee" title="Bize ulaş" subtitle={business.phone} chevron={false} right={External} onPress={() => open(business.phoneTel)} accessibilityLabel={`Bize ulaş, ${business.phone}`} accessibilityHint="Telefon uygulamasında arama başlatır" />
        ) : null}
        {business.instagramUrl ? (
          <ListRow icon="instagram" tint="gold" title="Instagram" subtitle={business.instagram ? `@${business.instagram}` : undefined} chevron={false} right={External} onPress={() => open(business.instagramUrl)} accessibilityHint="Instagram'da açılır" />
        ) : null}
        {business.mapsUrl ? (
          <ListRow icon="navigation" tint="sage" title="Yol tarifi" subtitle={business.region} chevron={false} right={External} onPress={() => open(business.mapsUrl)} accessibilityHint="Haritalar uygulamasında açılır" />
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

const HAIR = StyleSheet.hairlineWidth * 2;

const styles = StyleSheet.create({
  // kimlik kartı
  hero: { borderRadius: radius.xl, padding: space.xl, overflow: 'hidden' },
  orbGold: { position: 'absolute', width: 220, height: 220, borderRadius: 110, top: -90, right: -70, backgroundColor: 'rgba(197,164,109,0.13)' },
  orbSage: { position: 'absolute', width: 160, height: 160, borderRadius: 80, bottom: -70, left: -50, backgroundColor: 'rgba(120,147,106,0.16)' },
  laurel: { position: 'absolute', right: -30, top: -28, transform: [{ rotate: '24deg' }] },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  heroKicker: { fontFamily: fonts.serifItalic, fontSize: 14, lineHeight: 18, color: colors.accentOnInverse },
  heroName: { fontFamily: fonts.serif, fontSize: 26, lineHeight: 32, color: colors.cream, marginTop: 2 },
  heroCode: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 14, letterSpacing: 1.6, color: colors.textOnInverseSecondary, marginTop: space.xxs },
  heroTags: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: space.md },
  heroTag: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill, backgroundColor: 'rgba(227,203,154,0.12)', borderWidth: HAIR, borderColor: 'rgba(227,203,154,0.28)' },
  heroTagText: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 15, color: colors.accentOnInverse },
  heroStats: { flexDirection: 'row', marginTop: space.lg, paddingVertical: space.md, borderRadius: radius.lg, backgroundColor: 'rgba(247,243,234,0.07)', borderWidth: HAIR, borderColor: 'rgba(247,243,234,0.10)' },
  heroStat: { flex: 1, alignItems: 'center', paddingHorizontal: space.xxs },
  heroStatSep: { borderLeftWidth: HAIR, borderLeftColor: 'rgba(247,243,234,0.14)' },
  heroStatValue: { fontFamily: fonts.serif, fontVariant: ['lining-nums', 'tabular-nums'], fontSize: 26, lineHeight: 32, color: colors.accentOnInverse },
  heroStatLabel: { fontFamily: fonts.semibold, fontSize: 11, lineHeight: 14, color: colors.textOnInverseSecondary, marginTop: 2 },
  progressHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: space.lg, gap: space.sm },
  progressText: { flex: 1, fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: colors.textOnInverseSecondary },
  progressStrong: { fontFamily: fonts.bold, color: colors.cream },
  progressPct: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 16, color: colors.accentOnInverse, fontVariant: ['tabular-nums'] },
  track: { height: 6, borderRadius: 3, backgroundColor: 'rgba(247,243,234,0.12)', marginTop: space.xs, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },

  // hızlı erişim
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.lg },
  tileWrap: { flexBasis: '46%', flexGrow: 1 },
  tile: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, padding: space.md, ...elevation.card },
  tileTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: space.sm },
  tileIcon: { width: 42, height: 42, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  tileTitle: { fontFamily: fonts.bold, color: colors.textStrong },
  tileBadge: { minWidth: 22, height: 22, paddingHorizontal: 6, borderRadius: 11, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  tileBadgeText: { fontFamily: fonts.extrabold, fontSize: 12, color: colors.espresso },

  // davet
  invite: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.lg, padding: space.lg, borderRadius: radius.xl, overflow: 'hidden' },
  inviteOrb: { position: 'absolute', width: 160, height: 160, borderRadius: 80, right: -50, top: -60, backgroundColor: 'rgba(197,164,109,0.14)' },
  inviteKicker: { fontFamily: fonts.serifItalic, fontSize: 13, lineHeight: 17, color: colors.accentOnInverse },
  inviteTitle: { fontFamily: fonts.serif, fontSize: 20, lineHeight: 26, color: colors.cream, marginTop: 2 },
  inviteBody: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: '#D9C8B6', marginTop: space.xxs },

  group: { marginTop: space.xl },
  signoff: { alignItems: 'center', gap: space.xs, marginTop: space.huge },
  slogan: { fontFamily: fonts.serifItalic, fontSize: 16, lineHeight: 22, color: colors.primary },
  version: { textAlign: 'center' },
});
