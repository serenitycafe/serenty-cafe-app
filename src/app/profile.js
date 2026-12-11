// Profil: kenardan kenara fotoğraflı kimlik (sinematik karartma, metin görselin üstünde, altın halkalı
// monogram, kapsül etiketler) → fotoğrafın üstüne binen cam istatistik paneli → hızlı erişim karoları →
// fotoğraflı davet kartı → hesap ve iletişim listeleri. Luxury Dark + Immersive + hafif Glassmorphism.
import { useMemo } from 'react';
import { Image, Linking, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, fonts, gradients, isDark, layout, radius, space } from '../theme';
import { useApp, useUserReady } from '../state/AppState';
import { useCatalog } from '../state/catalog';
import { useLevel } from '../state/level';
import { capTr, useLoyaltyItem } from '../lib/loyaltyItem';
import { Icon, IconButton, LaurelSprig, ListGroup, ListRow, PressableScale, Screen, Skeleton, T, Wordmark } from '../components/ui';
import { isEN, t, tp } from '../i18n';

const HERO = require('../../assets/home/profile-hero.jpg');
const INVITE = require('../../assets/home/invite.jpg');

const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';

function open(url) {
  if (url) Linking.openURL(url).catch(() => {});
}

// Dış bağlantı satırlarında chevron yerine "uygulama dışına çıkar" işareti
const External = <Icon name="arrow-up-right" size={18} color={colors.textTertiary} />;

function HeroStat({ value, label, first, loading }) {
  return (
    <View style={[styles.heroStat, !first && styles.heroStatSep]} accessible accessibilityLabel={loading ? `${label}: ${t('Yükleniyor')}` : `${label}: ${value}`}>
      {loading ? <Skeleton tone="inverse" width={44} height={30} style={{ marginVertical: 3 }} /> : <Text maxFontSizeMultiplier={1.3} style={styles.heroStatValue}>{value}</Text>}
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
  const tone = TILE[tint];
  return (
    <PressableScale onPress={onPress} hapticKind="select" scaleTo={0.97} accessibilityLabel={accessibilityLabel || [title, meta].filter(Boolean).join(', ')} containerStyle={styles.tileWrap} style={styles.tile}>
      <View style={styles.tileTop}>
        <View style={[styles.tileIcon, { backgroundColor: tone.bg }]}>
          <Icon name={icon} size={20} color={tone.fg} />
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
  const insets = useSafeAreaInsets();
  const { user, tier, nextTier, totalCoffees, stamps, freeCoffees, metrics, unread, unreadFeedback } = useApp();
  const { business, stampGoal, achievements, referral } = useCatalog();
  const item = useLoyaltyItem();
  // İngilizcede sayıya göre tekil/çoğul ürün adı (Türkçede hep yalın)
  const itemN = (n) => (isEN && Number(n) !== 1 ? item.plural : item.name);
  const level = useLevel();
  const studentStatus = level.isStudent ? t('Onaylı') : { pending: t('İnceleniyor'), rejected: t('Reddedildi') }[level.verification?.status];
  const ready = useUserReady();
  const fullName = user.fullName || t('Serenity üyesi');
  const earned = useMemo(
    () => achievements.filter((a) => (Number(metrics?.[a.metric]) || 0) >= Math.max(1, Number(a.target) || 1)).length,
    [achievements, metrics],
  );
  const toNext = nextTier ? Math.max(0, nextTier.min - totalCoffees) : 0;
  const progress = nextTier ? Math.min(1, Math.max(0, (totalCoffees - tier.min) / Math.max(1, nextTier.min - tier.min))) : 1;
  const pills = [
    level.discount > 0 && { icon: 'percent', label: t('%{n} indirim', { n: level.discount }) },
    level.role?.name && { icon: 'tag', label: level.role.name },
    level.isStudent && { icon: 'badge-check', label: t('Öğrenci') },
    user.memberSince && { icon: 'calendar', label: t("{since}'den beri", { since: user.memberSince }) },
  ].filter(Boolean);

  return (
    <Screen topInset={false} contentStyle={{ paddingTop: 0 }} statusBar="light">
      {/* Immersive kimlik: kenardan kenara fotoğraf, sinematik karartma, metin görselin üstünde */}
      <View
        style={[styles.hero, { paddingTop: insets.top + space.xs, minHeight: 400 + insets.top }]}
        accessible
        accessibilityLabel={`${fullName}. ${t('{tier} üye', { tier: tier.name })}${user.memberCode ? t(', üye numarası {code}', { code: user.memberCode }) : ''}.${user.memberSince ? ` ${t('{since} tarihinden beri üye.', { since: user.memberSince })}` : ''}`}
      >
        <Image source={HERO} resizeMode="cover" style={styles.fillImg} accessibilityIgnoresInvertColors />
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(15,23,18,0.5)', 'rgba(15,23,18,0)', 'rgba(23,34,27,0.55)', 'rgba(23,34,27,0.9)', isDark ? colors.bg : '#17221B']}
          locations={[0, 0.28, 0.55, 0.78, 1]}
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient pointerEvents="none" colors={['rgba(15,23,18,0.55)', 'rgba(15,23,18,0)']} start={{ x: 0, y: 0.5 }} end={{ x: 0.75, y: 0.5 }} style={StyleSheet.absoluteFill} />
        <View style={styles.heroBar}>
          <IconButton name="chevron-left" label={t('Geri')} variant="glass" size={44} iconSize={22} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
          <Text maxFontSizeMultiplier={1.2} style={styles.heroBadgeText}>{t('Profil')}</Text>
          <IconButton name="settings" label={t('Ayarlar')} variant="glass" size={44} iconSize={20} onPress={() => router.push('/settings')} />
        </View>

        <View style={styles.heroBody}>
          <Text maxFontSizeMultiplier={1.3} style={styles.heroKicker}>{t('{tier} üye', { tier: tier.name })}</Text>
          {ready ? (
            <Text maxFontSizeMultiplier={1.2} numberOfLines={2} style={styles.heroName}>{fullName}</Text>
          ) : (
            <Skeleton tone="inverse" width={220} height={40} radius={radius.sm} style={{ marginVertical: 6 }} />
          )}
          {user.memberCode ? <Text maxFontSizeMultiplier={1.2} style={styles.heroCode}>{t('ÜYE NO')} · {user.memberCode}</Text> : null}
          {pills.length ? (
            <View style={styles.pills}>
              {pills.map((p) => (
                <HeroTag key={p.label} icon={p.icon} label={p.label} />
              ))}
            </View>
          ) : null}
        </View>
      </View>

      {/* Cam istatistik paneli: fotoğrafın üstüne biner */}
      <View style={styles.glassWrap} accessible accessibilityLabel={`${t('Toplam {total} {item}, {stamps} / {goal} yaprak, {free} ücretsiz {freeItem}.', { total: totalCoffees, item: itemN(totalCoffees), stamps, goal: stampGoal, free: freeCoffees, freeItem: itemN(freeCoffees) })} ${nextTier ? t('{tier} seviyesine {n} {item} kaldı.', { tier: nextTier.name, n: toNext, item: itemN(toNext) }) : t('En yüksek seviyedesin.')}`}>
        <BlurView intensity={36} tint="dark" style={StyleSheet.absoluteFill} />
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.glassTint]} />
        <View style={styles.heroStats}>
          <HeroStat first loading={!ready} value={totalCoffees} label={t('Toplam {item}', { item: itemN(2) })} />
          <HeroStat loading={!ready} value={`${stamps}/${stampGoal}`} label={isEN ? 'Leaves' : 'Yaprak'} />
          <HeroStat loading={!ready} value={freeCoffees} label={t('Ücretsiz {item}', { item: itemN(2) })} />
        </View>
        <View style={styles.progressBlock}>
          <View style={styles.progressHead}>
            <Text maxFontSizeMultiplier={1.3} style={styles.progressText}>
              {nextTier ? (
                <>
                  <Text style={styles.progressStrong}>{nextTier.name}</Text> {t('seviyesine {n} {item}', { n: toNext, item: itemN(toNext) })}
                </>
              ) : (
                t('En yüksek seviyedesin')
              )}
            </Text>
            <Text maxFontSizeMultiplier={1.3} style={styles.progressPct}>%{Math.round(progress * 100)}</Text>
          </View>
          <View style={styles.track}>
            <LinearGradient colors={gradients.gold} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[styles.fill, { width: `${Math.max(4, progress * 100)}%` }]} />
          </View>
        </View>
      </View>

      {/* Hızlı erişim */}
      <View style={styles.tiles}>
        <Tile icon="gift" tint="gold" title={t('Ödüllerim')} meta={freeCoffees > 0 ? t('{n} ücretsiz {item}', { n: freeCoffees, item: itemN(freeCoffees) }) : t('Kartın ve kuponların')} badge={freeCoffees > 0 ? String(freeCoffees) : null} onPress={() => router.push('/rewards')} />
        <Tile icon="history" tint="coffee" title={t('{item} geçmişi', { item: capTr(item.name) })} meta={t('Ziyaretlerin')} onPress={() => router.push('/history')} />
        <Tile icon="award" tint="sage" title={t('Rozetler')} meta={t('{n}/{total} açıldı', { n: earned, total: achievements.length })} onPress={() => router.push('/achievements')} accessibilityLabel={t('Rozetler ve seviyeler, {n} / {total} rozet açıldı', { n: earned, total: achievements.length })} />
        <Tile icon="badge-check" tint="green" title={t('Öğrenci')} meta={studentStatus || t('İndirimini doğrula')} onPress={() => router.push('/student')} accessibilityLabel={`${t('Öğrenci doğrulama')}${studentStatus ? `, ${studentStatus}` : ''}`} />
      </View>

      {/* Davet: fotoğraflı editoryal kart */}
      <PressableScale onPress={() => router.push('/invite')} scaleTo={0.98} accessibilityLabel={t('Arkadaşını davet et')} containerStyle={styles.inviteWrap} style={styles.invite}>
        <Image source={INVITE} resizeMode="cover" style={styles.fillImg} accessibilityIgnoresInvertColors />
        <LinearGradient pointerEvents="none" colors={['rgba(15,23,18,0.92)', 'rgba(15,23,18,0.7)', 'rgba(15,23,18,0.2)']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
        <Text maxFontSizeMultiplier={1.3} style={styles.inviteKicker}>{t('Birlikte daha keyifli')}</Text>
        <Text maxFontSizeMultiplier={1.2} style={styles.inviteTitle}>{t('Arkadaşını\ndavet et')}</Text>
        <Text maxFontSizeMultiplier={1.3} style={styles.inviteBody}>
          {referral?.rewardStamps ? t('İlk {loc} ikinize {leaves} hediye.', { loc: item.loc, leaves: tp(referral.rewardStamps, '{n} yaprak', '{n} leaf', '{n} leaves') }) : t('Kodunu paylaş, Serenity’de buluşun.')}
        </Text>
        <View style={styles.invitePill}>
          <Icon name="user-plus" size={16} color={colors.textOnPrimary} strokeWidth={2} />
          <Text maxFontSizeMultiplier={1.2} style={styles.invitePillText}>{t('Davet et')}</Text>
        </View>
      </PressableScale>

      <ListGroup title={t('Hesap')} style={styles.group}>
        <ListRow icon="bell" tint="green" title={t('Bildirimler')} value={unread > 0 ? t('{n} yeni', { n: unread }) : undefined} onPress={() => router.push('/notifications')} accessibilityLabel={`${t('Bildirimler')}${unread > 0 ? `, ${t('{n} okunmamış', { n: unread })}` : ''}`} />
        <ListRow icon="settings" tint="sage" title={t('Ayarlar')} subtitle={t('Profil, bildirim tercihleri, gizlilik, hesap')} onPress={() => router.push('/settings')} />
      </ListGroup>

      <ListGroup title="Serenity Cafe" style={styles.group}>
        <ListRow
          icon="message-square-text"
          tint="coffee"
          title={t('Görüş & öneri')}
          value={unreadFeedback > 0 ? tp(unreadFeedback, '{n} yanıt', '{n} reply', '{n} replies') : undefined}
          onPress={() => router.push('/feedback')}
          accessibilityLabel={`${t('Görüş ve öneri')}${unreadFeedback > 0 ? `, ${tp(unreadFeedback, '{n} yeni yanıt', '{n} new reply', '{n} new replies')}` : ''}`}
        />
        {business.phone ? (
          <ListRow icon="phone" tint="coffee" title={t('Bize ulaş')} subtitle={business.phone} chevron={false} right={External} onPress={() => open(business.phoneTel)} accessibilityLabel={`${t('Bize ulaş')}, ${business.phone}`} accessibilityHint={t('Telefon uygulamasında arama başlatır')} />
        ) : null}
        {business.instagramUrl ? (
          <ListRow icon="instagram" tint="gold" title="Instagram" subtitle={business.instagram ? `@${business.instagram}` : undefined} chevron={false} right={External} onPress={() => open(business.instagramUrl)} accessibilityHint={t("Instagram'da açılır")} />
        ) : null}
        {business.mapsUrl ? (
          <ListRow icon="navigation" tint="sage" title={t('Yol tarifi')} subtitle={business.region} chevron={false} right={External} onPress={() => open(business.mapsUrl)} accessibilityHint={t('Haritalar uygulamasında açılır')} />
        ) : null}
      </ListGroup>

      {/* Marka imzası */}
      <View style={styles.signoff} accessible accessibilityLabel={`${business.name}. ${business.slogan || ''} ${business.region || ''}. ${t('Sürüm {v}', { v: APP_VERSION })}`}>
        <LaurelSprig size={26} color={colors.sage} />
        <Wordmark size="sm" align="center" />
        {business.slogan ? <T v="footnote" style={styles.slogan}>{business.slogan}</T> : null}
        <T v="caption" style={styles.version}>
          {[business.region, t('Sürüm {v}', { v: APP_VERSION })].filter(Boolean).join(' · ')}
        </T>
      </View>
    </Screen>
  );
}

const HAIR = StyleSheet.hairlineWidth * 2;

const styles = StyleSheet.create({
  // immersive kimlik (kenardan kenara)
  fillImg: StyleSheet.absoluteFill,
  hero: { marginHorizontal: -layout.gutter, marginTop: -space.xs, borderBottomLeftRadius: isDark ? 0 : 24, borderBottomRightRadius: isDark ? 0 : 24, paddingHorizontal: layout.gutter, paddingBottom: 72, justifyContent: 'space-between', overflow: 'hidden', backgroundColor: colors.surfaceInverse },
  heroBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heroBadgeText: { fontFamily: fonts.bold, fontSize: 16, color: colors.cream },
  heroBody: { alignItems: 'flex-start', marginTop: space.xxl },
  heroKicker: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, color: colors.accentOnInverse },
  heroName: { fontFamily: fonts.serifBlack, fontSize: 38, lineHeight: 44, letterSpacing: -0.6, color: colors.textOnPhoto, marginTop: 2 },
  heroCode: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 14, letterSpacing: 2, color: colors.textOnPhotoSecondary, marginTop: space.xs },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: space.md },
  heroTag: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 32, borderRadius: radius.pill, backgroundColor: 'rgba(15,23,18,0.5)', borderWidth: HAIR, borderColor: 'rgba(255,203,81,0.32)' },
  heroTagText: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 15, color: colors.cream },

  // cam panel
  glassWrap: { marginTop: -48, borderRadius: radius.xl, overflow: 'hidden', borderWidth: HAIR, borderColor: 'rgba(247,243,234,0.12)', backgroundColor: isDark ? 'rgba(31,45,36,0.4)' : '#1F2D24' },
  glassTint: { backgroundColor: 'rgba(31,45,36,0.55)' },
  heroStats: { flexDirection: 'row', paddingTop: space.lg, paddingBottom: space.md },
  heroStat: { flex: 1, alignItems: 'center', paddingHorizontal: space.xxs },
  heroStatSep: { borderLeftWidth: HAIR, borderLeftColor: colors.hairlineInverse },
  heroStatValue: { fontFamily: fonts.serif, fontVariant: ['lining-nums', 'tabular-nums'], fontSize: 28, lineHeight: 34, color: colors.accentOnInverse },
  heroStatLabel: { fontFamily: fonts.semibold, fontSize: 11, lineHeight: 14, color: colors.textOnInverseSecondary, marginTop: 2 },
  progressBlock: { paddingHorizontal: space.lg, paddingBottom: space.lg },
  progressHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.sm },
  progressText: { flex: 1, fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: colors.textOnInverseSecondary },
  progressStrong: { fontFamily: fonts.bold, color: colors.textOnInverse },
  progressPct: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 16, color: colors.accentOnInverse, fontVariant: ['tabular-nums'] },
  track: { height: 6, borderRadius: 3, backgroundColor: 'rgba(247,243,234,0.10)', marginTop: space.xs, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },

  // hızlı erişim
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.xl },
  tileWrap: { flexBasis: '46%', flexGrow: 1 },
  tile: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: space.md, minHeight: 116 },
  tileTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: space.md },
  tileIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  tileTitle: { fontFamily: fonts.bold, color: colors.textStrong },
  tileBadge: { minWidth: 24, height: 24, paddingHorizontal: 7, borderRadius: 12, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  tileBadgeText: { fontFamily: fonts.extrabold, fontSize: 12, color: colors.textOnPrimary },

  // davet
  inviteWrap: { marginTop: space.xl },
  invite: { minHeight: 200, borderRadius: radius.xl, overflow: 'hidden', padding: space.xl, justifyContent: 'flex-end', backgroundColor: colors.surfaceInverse },
  inviteKicker: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 18, color: colors.accentOnInverse },
  inviteTitle: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 32, color: colors.textOnPhoto, marginTop: space.xxs },
  inviteBody: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: colors.textOnPhotoSecondary, marginTop: space.xs, maxWidth: 240 },
  invitePill: { flexDirection: 'row', alignSelf: 'flex-start', alignItems: 'center', gap: 6, height: 44, paddingHorizontal: space.lg, borderRadius: radius.pill, backgroundColor: colors.primary, marginTop: space.md },
  invitePillText: { fontFamily: fonts.bold, fontSize: 15, color: colors.textOnPrimary },

  group: { marginTop: space.xl },
  signoff: { alignItems: 'center', gap: space.xs, marginTop: space.huge },
  slogan: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, color: colors.primary },
  version: { textAlign: 'center' },
});
