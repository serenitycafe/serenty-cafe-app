// Serenity Arcade: afiş (key-art) ağırlıklı oyun galerisi.
// Hiyerarşi: aylık ödül kartı (6 oyunda 1. olan ödül ürününü kazanır) → ayın oyunu (16:9 afiş) → tüm oyunlar (3:4 afiş
// ızgarası, her kartta ödül rozeti) → liderlik özeti.
// Afişler (GAME_POSTER_ART*) metinsizdir; okunurluk için alt kısma RN Scrim çizilir, başlıklar native çizilir
// (Dynamic Type + ekran okuyucu).
import { useMemo } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { colors, elevation, fonts, radius, space } from '../../theme';
import { useApp, useLeaderboard } from '../../state/AppState';
import { useCatalog } from '../../state/catalog';
import { fillItem, useItemText } from '../../lib/loyaltyItem';
import { Icon, IconButton, Scrim, LaurelSprig, ListGroup, ListRow, PageTitle, PressableScale, ProgressBar, Screen, SectionHeader, Skeleton, T, useResponsive } from '../../components/ui';
import { RankRow } from '../../components/Podium';
import { GAME_POSTER_ART, GAME_POSTER_ART_WIDE } from '../../games/posters';
import { useGameLobby } from '../../lib/gameLobby';
import { FalPromo } from '../../components/FalParts';
import DailyQuests from '../../components/DailyQuests';
import { WebViewWarmup } from '../../components/GameView';
import { LOCALE, t, tp } from '../../i18n';

const MONTHS = [t('Ocak'), t('Şubat'), t('Mart'), t('Nisan'), t('Mayıs'), t('Haziran'), t('Temmuz'), t('Ağustos'), t('Eylül'), t('Ekim'), t('Kasım'), t('Aralık')];
const fmt = (n) => n.toLocaleString(LOCALE);
const GAP = space.sm;
const ON_ART = 'rgba(247,243,234,0.82)'; // afiş scrim'i üstünde ikincil metin (≥ 7:1)

// Veri ikon adı Lucide'da yoksa (Icon eski adları da çevirir) burada eşlenir
const GAME_ICON = { 'silverware-spoon': 'utensils', 'layers-triple-outline': 'layers', 'rocket-launch-outline': 'rocket', 'view-grid-outline': 'layout-grid', 'vector-polyline': 'route', 'ghost-outline': 'ghost' };
const iconFor = (g) => GAME_ICON[g.icon] || g.icon;

// Ayın oyunu: her ay sırayla bir oyun öne çıkar
function useFeatured() {
  const { games } = useCatalog();
  const m = new Date().getMonth();
  return { game: games.length ? games[m % games.length] : null, month: MONTHS[m] };
}

// Ay sonuna kalan gün (Türkiye saati yaklaşık; ödüller ayın ilk günü dağıtılır)
function daysLeftInMonth() {
  const now = new Date();
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  return Math.max(1, Math.ceil((end - now) / 86400000));
}

// Afiş görseli; afiş yoksa oyun rengi + ikonla sakin bir yer tutucu
function PosterArt({ g, source: builtIn, style, scrim = true }) {
  const source = useGameLobby().artFor(g.id) || builtIn; // panelden yüklenen lobi görseli önce
  return (
    <View style={[styles.art, style, !source && { backgroundColor: g.colors?.[0] || colors.surfaceInverse }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {source ? (
        <>
          <Image source={source} style={styles.img} resizeMode="cover" accessible={false} />
          {scrim ? <Scrim /> : null}
        </>
      ) : (
        <View style={styles.fallbackMark}>
          <Icon name={iconFor(g)} size={32} color={colors.textOnInverse} strokeWidth={1.5} />
        </View>
      )}
    </View>
  );
}

// Ödül rozeti: bu oyunda ayın 1.'si ücretsiz ödül ürünü kazanır (GAMES[].prize)
function PrizeBadge({ style }) {
  const tx = useItemText();
  return (
    <View style={[styles.badge, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Icon name="coffee" size={12} color={colors.forest} strokeWidth={2.2} />
      <T v="caption" numberOfLines={1} maxFontSizeMultiplier={1.2} style={styles.badgeText}>
        {tx(t("1.'ye ücretsiz {urun}"))}
      </T>
    </View>
  );
}
const prizeA11y = (g) => (g.prize ? ` ${fillItem(t('Bu oyunda ayın birincisi ücretsiz {urun} kazanır.'))}` : '');

function FeaturedHero({ bestScore }) {
  const { game: g, month } = useFeatured();
  if (!g) return null;
  return (
    <PressableScale
      onPress={() => router.push(`/game/${g.id}`)}
      scaleTo={0.98}
      accessibilityLabel={`${t('{month} ayının oyunu', { month })}: ${g.name}, ${g.genre}. ${g.tagline}. ${bestScore ? t('En iyi skorun {score}', { score: fmt(bestScore) }) : t('Henüz oynamadın')}.${prizeA11y(g)}`}
      accessibilityHint={t('Oyunu açar')}
      style={styles.hero}
    >
      <PosterArt g={g} source={GAME_POSTER_ART_WIDE[g.id]} style={styles.heroArt} />
      {g.prize ? <PrizeBadge style={styles.badgeHero} /> : null}
      <View style={styles.heroBody} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={styles.heroKicker}>
          <Icon name="sparkles" size={14} color={colors.accentOnInverse} strokeWidth={2} />
          <T v="overline" style={{ color: colors.accentOnInverse }}>
            {t('Ayın oyunu · {month}', { month })}
          </T>
        </View>
        <View style={styles.heroRow}>
          <View style={{ flex: 1 }}>
            <T v="title" numberOfLines={1} style={styles.heroTitle}>
              {g.name}
            </T>
            <T v="footnote" numberOfLines={2} style={{ color: ON_ART }}>
              {`${g.tagline} · ${bestScore ? t('En iyi {score}', { score: fmt(bestScore) }) : g.genre}`}
            </T>
          </View>
          <View style={styles.playBtn}>
            <Icon name="play" size={20} color={colors.forest} fill={colors.forest} strokeWidth={2} />
          </View>
        </View>
      </View>
    </PressableScale>
  );
}

function PosterTile({ g, width, bestScore }) {
  return (
    <PressableScale
      onPress={() => router.push(`/game/${g.id}`)}
      scaleTo={0.97}
      accessibilityLabel={`${g.name}, ${g.genre}. ${g.tagline}. ${bestScore ? t('En iyi skorun {score}', { score: fmt(bestScore) }) : t('Henüz oynamadın')}.${prizeA11y(g)}`}
      accessibilityHint={t('Oyunu açar')}
      containerStyle={{ width }}
    >
      <View style={styles.tileCard}>
        <PosterArt g={g} source={GAME_POSTER_ART[g.id]} style={styles.tileArt} />
        {g.prize ? <PrizeBadge style={styles.badgeTile} /> : null}
        <View style={styles.tileBody} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <T v="overline" numberOfLines={1} style={{ color: colors.accentOnInverse }}>
            {g.genre}
          </T>
          <T v="headline" numberOfLines={2} style={styles.tileName}>
            {g.name}
          </T>
        </View>
      </View>
      <View style={styles.tileMeta} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Icon name={bestScore ? 'trophy' : 'play'} size={14} color={bestScore ? colors.primary : colors.textSecondary} strokeWidth={2} />
        <T v="caption" numberOfLines={1} style={[styles.tileBest, !bestScore && { color: colors.textSecondary, fontFamily: fonts.medium }]}>
          {bestScore ? t('En iyi: {score}', { score: fmt(bestScore) }) : t('Henüz oynamadın')}
        </T>
      </View>
    </PressableScale>
  );
}

// Sayfanın en üstündeki yatay ödül kartı: 6 oyunun her birinde ayın 1.'si ödül ürününü kazanır
function PrizeCard() {
  const { games, prize } = useCatalog();
  const tx = useItemText();
  const month = MONTHS[new Date().getMonth()];
  const n = games.filter((g) => g.prize).length;
  const lobby = useGameLobby(); // panelde ayarlanan ödül zamanı (game_award_schedule)
  const daysLeft = lobby.daysLeft ?? daysLeftInMonth();
  const now = new Date();
  const total = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const elapsed = lobby.elapsed ?? Math.max(0, Math.min(1, (total - daysLeft) / total));
  if (!n) return null;
  return (
    <PressableScale
      onPress={() => router.push('/leaderboard')}
      scaleTo={0.98}
      accessibilityLabel={`${tx(t('{month} ödülü: {n} oyunun her birinde ayın birincisi ücretsiz {urun} kazanır.', { month, n }))} ${tp(daysLeft, 'Ödüllerin dağıtımına {n} gün kaldı.', '{n} day left until prizes are awarded.', '{n} days left until prizes are awarded.')}`}
      accessibilityHint={t('Liderlik tablosunu açar')}
      style={styles.prize}
    >
      <LaurelSprig size={140} color={colors.accent} opacity={0.14} style={styles.sprig} />
      <View style={styles.prizeRow}>
        <View style={styles.medal}>
          <Icon name="coffee" size={24} color={colors.forest} strokeWidth={2} />
          <View style={styles.medalNo}>
            <T v="caption" maxFontSizeMultiplier={1} style={styles.medalNoText}>1</T>
          </View>
        </View>
        <View style={{ flex: 1 }}>
          <T v="overline" numberOfLines={1} style={{ color: colors.accentOnInverse }}>
            {`${t('{month} ödülü', { month })} · ${tp(daysLeft, '{n} gün kaldı', '{n} day left', '{n} days left')}`}
          </T>
          <T v="headline" style={styles.prizeTitle}>
            {tx(t('{n} oyunda 1. olan {urun} kazanır', { n }))}
          </T>
          <T v="footnote" style={{ color: colors.textOnInverseSecondary }}>
            {prize?.sub || prize?.title}
          </T>
        </View>
        <Icon name="chevron-right" size={20} color={colors.textOnInverseSecondary} />
      </View>
      <ProgressBar value={elapsed} color={colors.accent} track={colors.hairlineInverse} height={3} style={{ marginTop: space.md }} />
    </PressableScale>
  );
}

// Kullanıcının en iyi skoru olan (yoksa ilk) oyunun kısa tablosu
function LeaderPreview() {
  const { best } = useApp();
  const { games } = useCatalog();
  const featured = useMemo(() => {
    const played = games.filter((g) => (best[g.id] || 0) > 0);
    return (played[0] || games[0])?.id || null;
  }, [best, games]);
  const { loading, rows, me, error } = useLeaderboard(featured, 10);
  const game = games.find((g) => g.id === featured);
  if (!game) return null;
  const top = rows.slice(0, 3);
  const shown = me && me.rank > 3 ? [...top, me] : top;
  const gap = me && me.rank > 1 && rows[0] ? rows[0].score - me.score : 0;

  return (
    <View style={styles.sectionTight}>
      <SectionHeader eyebrow={game.name} title={t('Bu ayın liderleri')} action={t('Tümü')} onAction={() => router.push(`/leaderboard?game=${featured}`)} />
      {loading && !rows.length ? (
        <View style={styles.skelGroup} accessibilityRole="progressbar" accessibilityLabel={t('Sıralama yükleniyor')}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={styles.skelRow}>
              <Skeleton width={20} height={14} />
              <Skeleton width={36} height={36} radius={radius.pill} />
              <Skeleton width="40%" height={14} />
              <View style={{ flex: 1 }} />
              <Skeleton width={40} height={14} />
            </View>
          ))}
        </View>
      ) : (
        <ListGroup>
          {shown.map((r) => (
            <RankRow key={`${r.rank}-${r.name}-${r.me ? 'me' : ''}`} r={r} />
          ))}
          <ListRow
            title={
              error
                ? t('Sıralama şu an yüklenemedi')
                : me
                  ? me.rank === 1
                    ? t('Zirvedesin, yerini koru')
                    : t('Birinciye {n} puan kaldı', { n: fmt(gap) })
                  : rows.length
                    ? t('{game} oyna, tabloya gir', { game: game.name })
                    : t('Bu ay ilk skoru sen bırak')
            }
            subtitle={t('Tüm sıralamayı gör')}
            icon="trophy"
            onPress={() => router.push(`/leaderboard?game=${featured}`)}
            accessibilityHint={t('Liderlik tablosunu açar')}
          />
        </ListGroup>
      )}
    </View>
  );
}

export default function Games() {
  const { best } = useApp();
  const { games } = useCatalog();
  const { isTablet, contentWidth } = useResponsive();
  const { game: featured } = useFeatured();
  const cols = isTablet ? 3 : 2;
  const tileW = Math.floor((contentWidth - GAP * (cols - 1)) / cols);

  return (
    <>
      {/* Oyun motorunu önceden ısıt: oyuna girişte yeşil ekran beklemesi kısalır */}
      <WebViewWarmup />
      <Screen tabBar>
      <PageTitle
        kicker={t('Oyna, kazan, keyfini çıkar')}
        title="Serenity Arcade"
        right={<IconButton name="trophy" label={t('Liderlik tablosu')} variant="outline" onPress={() => router.push('/leaderboard')} />}
      />

      <PrizeCard />

      <View style={styles.sectionTight}>
        <FeaturedHero bestScore={featured ? best[featured.id] || 0 : 0} />
      </View>

      <View style={styles.section}>
        <SectionHeader eyebrow={tp(games.length, '{n} oyun', '{n} game', '{n} games')} title={t('Tüm oyunlar')} />
        <View style={styles.grid}>
          {games.map((g) => (
            <PosterTile key={g.id} g={g} width={tileW} bestScore={best[g.id] || 0} />
          ))}
        </View>
      </View>

      <LeaderPreview />

      {/* Fal & günlük görev (Koordinat oyun lobisi girişi) */}
      <FalPromo style={{ marginTop: space.xxl }} />
      <DailyQuests style={{ marginTop: space.md }} />

      <View style={styles.note}>
        <Icon name="info" size={16} color={colors.textSecondary} />
        <T v="footnote" style={{ flex: 1 }}>
          {t('Skorların dönem tablosuna otomatik işlenir. Ödül zamanı geldiğinde tablo sıfırlanır, ödül kazananın kartına tanımlanır.')}
        </T>
      </View>
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  // ayın oyunu
  hero: { borderRadius: radius.xl, overflow: 'hidden', backgroundColor: colors.surfaceInverse, ...elevation.soft },
  heroArt: { aspectRatio: 16 / 9, borderRadius: 0, borderWidth: 0 },
  heroBody: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: space.md, paddingTop: space.xl },
  heroKicker: { flexDirection: 'row', alignItems: 'center', gap: space.xxs, marginBottom: space.xxs },
  heroRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  heroTitle: { color: colors.textOnInverse, fontSize: 26, lineHeight: 32 },
  playBtn: { width: 44, height: 44, borderRadius: radius.pill, backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center', paddingLeft: 2 },

  // afiş ızgarası
  section: { marginTop: space.xxl },
  sectionTight: { marginTop: space.xl },
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: GAP, rowGap: space.lg },
  tileCard: { borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.surfaceInverse, ...elevation.soft },
  tileArt: { aspectRatio: 3 / 4 },
  tileBody: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.sm, paddingBottom: space.sm, gap: 2 },
  tileName: { color: colors.textOnInverse, lineHeight: 21 },
  tileMeta: { flexDirection: 'row', alignItems: 'center', gap: space.xxs + 2, marginTop: space.xs, paddingHorizontal: space.xxs },
  tileBest: { color: colors.primary, fontFamily: fonts.semibold, flexShrink: 1 },

  art: { width: '100%', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  // web'de kaynak boyutu stili ezmesin diye genişlik/yükseklik açıkça verilir
  img: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  fallbackMark: { width: 72, height: 72, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.hairlineInverse, alignItems: 'center', justifyContent: 'center' },

  // üstteki yatay ödül kartı
  prize: { backgroundColor: colors.surfaceInverse, borderRadius: radius.xl, padding: space.md, paddingVertical: space.md + 2, overflow: 'hidden', ...elevation.soft },
  sprig: { position: 'absolute', right: -space.xl, top: -space.md },
  prizeRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  medal: { width: 56, height: 56, borderRadius: radius.pill, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: 'rgba(247,243,234,0.18)' },
  medalNo: { position: 'absolute', right: -4, top: -4, minWidth: 22, height: 22, borderRadius: 11, backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  medalNoText: { color: colors.forest, fontFamily: fonts.bold, fontSize: 12, lineHeight: 14 },
  prizeTitle: { color: colors.textOnInverse, marginVertical: 2 },

  // ödül rozeti (afiş üstünde)
  badge: { position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.accent, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 4, maxWidth: '90%' },
  badgeText: { color: colors.forest, fontFamily: fonts.bold, fontSize: 11, lineHeight: 14, letterSpacing: 0.1 },
  badgeTile: { top: space.xs, left: space.xs },
  badgeHero: { top: space.sm, left: space.sm },

  skelGroup: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, paddingVertical: space.xs },
  skelRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 56, paddingHorizontal: space.md },
  note: { flexDirection: 'row', gap: space.xs, marginTop: space.xxl, paddingHorizontal: space.xxs },
});
