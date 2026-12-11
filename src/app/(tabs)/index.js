// Ana sayfa: marka başlığı → Huzur Kartı → kişisel fırsatlar → denemediklerin →
// Serenity'den hikâyeler → Arcade → Serenity Journal → üyelik ve ziyaret.
// Bölümler bilerek farklı kurgulanır (tam genişlik carousel, asimetrik ızgara,
// dikey hikâyeler, editoryal liste) — her şey aynı beyaz kart değildir.
import { startTransition, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { colors, fonts, layout, radius, ratio, space, type } from '../../theme';
import { imageSource } from '../../lib/images';
import { useLoyaltyItem } from '../../lib/loyaltyItem';
import { syncUser } from '../../lib/session';
import { useApp, useLeaderboard } from '../../state/AppState';
import { personalize, useCatalog, useCatalogReady, useCatalogStore } from '../../state/catalog';
import { GAME_POSTER_ART_WIDE } from '../../games/posters';
import { GAME_PREVIEWS } from '../../games/previews';
import { Avatar, Icon, IconButton, PageDots, Photo, PressableScale, Screen, Scrim, SectionHeader, Skeleton, SkeletonGroup, T, Wordmark, useResponsive } from '../../components/ui';
import WheelPromo from '../../components/WheelPromo';
import { FalPromo } from '../../components/FalParts';
import { useHomePerf } from '../../lib/health/telemetry';
import LoyaltyCard from '../../components/LoyaltyCard';
import Announcements from '../../components/home/Announcements';
import HowItWorks from '../../components/home/HowItWorks';
import { useHomeContentStore } from '../../state/homeContent';
import HomeSettingsCards from '../../components/HomeSettingsCards';
import SmartHomeSection from '../../components/SmartHomeSection';
import { LOCALE, t, tp } from '../../i18n';


const SEP = StyleSheet.hairlineWidth * 2;

function greeting() {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return t('Günaydın');
  if (h >= 12 && h < 18) return t('İyi günler');
  return t('İyi akşamlar');
}

// Açık/kapalı bilgisi: her gün 09:00–23:00
const OPEN_H = 9;
const CLOSE_H = 23;
function openStatus(now = new Date()) {
  const h = now.getHours() + now.getMinutes() / 60;
  if (h >= OPEN_H && h < CLOSE_H) return { open: true, text: t("Açık · {time}'e kadar", { time: '23:00' }) };
  return { open: false, text: t("Kapalı · {time}'da açılır", { time: '09:00' }) };
}

// Çalışma saatleri tek satır: hepsi aynıysa "Her gün 09:00–23:00"
function hoursSummary(hours) {
  const list = (hours || []).filter((h) => h && h.time);
  const norm = (x) => String(x).replace(/\s*[-–]\s*/, '–').trim();
  if (!list.length) return t('Her gün {time}', { time: '09:00–23:00' });
  const times = [...new Set(list.map((h) => norm(h.time)))];
  if (times.length === 1) return t('Her gün {time}', { time: times[0] });
  return list.map((h) => `${h.day} ${norm(h.time)}`).join(' · ');
}

const QUICK = [
  { icon: 'gift', label: t('Ödüllerim'), href: '/rewards' },
  { icon: 'history', label: t('Geçmiş'), href: '/history' },
  { icon: 'user-plus', label: t('Davet et'), href: '/invite' },
  { icon: 'award', label: t('Rozetler'), href: '/achievements' },
];
const MENU_IMG = require('../../../assets/home/s1.jpg');

// Ay sonuna kalan gün (oyun ödülleri ay sonunda verilir)
function daysLeftInMonth(now = new Date()) {
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  return Math.max(1, Math.ceil((end - now) / 86400000));
}

/* ------------------------------------------------------------ fırsatlar */

function OfferBanner({ o, width, minHeight }) {
  return (
    <PressableScale
      onPress={() => (o.campaignId ? router.push(`/campaign/${o.campaignId}`) : null)}
      scaleTo={0.985}
      accessibilityLabel={`${o.personal ? `${t('Sana özel')}. ` : ''}${o.title}. ${o.text}. ${o.expires || ''}`}
      accessibilityHint={t('Fırsatın ayrıntılarını açar')}
      style={[styles.offer, { width }]}
    >
      <Photo source={imageSource(o)} style={[StyleSheet.absoluteFill, { borderRadius: radius.xl }]} />
      <Scrim />
      <View style={[styles.offerInner, { minHeight }]}>
        {o.personal ? (
          <View style={styles.personal}>
            <Icon name="sparkle" size={12} color={colors.forest} strokeWidth={2} />
            <Text maxFontSizeMultiplier={1.3} style={styles.personalText}>{t('Sana özel')}</Text>
          </View>
        ) : (
          <View />
        )}
        <View>
          <Text maxFontSizeMultiplier={1.4} style={styles.offerEyebrow}>{(o.eyebrow || '').toLocaleUpperCase(LOCALE)}</Text>
          <Text maxFontSizeMultiplier={1.4} style={styles.offerTitle}>{o.title}</Text>
          <View style={styles.offerMeta}>
            {o.expires ? <Icon name="clock" size={14} color={colors.textOnPhotoSecondary} /> : null}
            <Text maxFontSizeMultiplier={1.4} numberOfLines={1} style={styles.offerMetaText}>{o.expires || ''}</Text>
            <View style={styles.offerCta}>
              <Text maxFontSizeMultiplier={1.4} style={styles.offerCtaText}>{t('Fırsatı gör')}</Text>
              <Icon name="arrow-right" size={16} color={colors.accentOnInverse} strokeWidth={2} />
            </View>
          </View>
        </View>
      </View>
    </PressableScale>
  );
}

function Offers({ offers, isTablet, contentWidth, side }) {
  const x = useRef(new Animated.Value(0)).current;
  const gap = space.sm;
  const w = isTablet ? Math.round(contentWidth * 0.86) : contentWidth - space.xl;
  const h = Math.round(w / (isTablet ? 2.6 : 2.1));
  return (
    <View>
      <Animated.ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        snapToInterval={w + gap}
        snapToAlignment="start"
        disableIntervalMomentum
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x } } }], { useNativeDriver: false })}
        style={{ marginHorizontal: -side }}
        contentContainerStyle={{ paddingHorizontal: side, gap }}
        accessibilityLabel={tp(offers.length, 'Fırsatlar, {n} fırsat', 'Offers, {n} offer', 'Offers, {n} offers')}
      >
        {offers.map((o) => (
          <OfferBanner key={o.id} o={o} width={w} minHeight={h} />
        ))}
      </Animated.ScrollView>
      <PageDots count={offers.length} x={x} step={w + gap} style={styles.dots} />
    </View>
  );
}

/** Katalog ilk kez yüklenirken: fırsat bandı, ürün ve hikâye şeritleri aynı ölçülerde iskelet. */
function OffersSkeleton({ isTablet, contentWidth, side }) {
  const w = isTablet ? Math.round(contentWidth * 0.86) : contentWidth - space.xl;
  const h = Math.round(w / (isTablet ? 2.6 : 2.1));
  return (
    <SkeletonGroup style={{ flexDirection: 'row', gap: space.sm, marginHorizontal: -side, paddingHorizontal: side, overflow: 'hidden' }}>
      <Skeleton width={w} height={h} radius={radius.lg} />
      <Skeleton width={w} height={h} radius={radius.lg} />
    </SkeletonGroup>
  );
}

function StripSkeleton({ side, itemWidth, itemHeight, caption = false, count = 4 }) {
  return (
    <SkeletonGroup style={{ flexDirection: 'row', gap: space.sm, marginHorizontal: -side, paddingHorizontal: side, overflow: 'hidden' }}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ width: itemWidth, gap: 8 }}>
          <Skeleton width={itemWidth} height={itemHeight} radius={radius.md} />
          {caption ? (
            <>
              <Skeleton width="80%" height={13} />
              <Skeleton width="40%" height={12} />
            </>
          ) : null}
        </View>
      ))}
    </SkeletonGroup>
  );
}

/* ---------------------------------- denediniz mi? (küçük ürün kartları) */

function TryCard({ item, products }) {
  const p = products.find((x) => x.id === item.productId);
  if (!p) return null;
  return (
    <PressableScale
      onPress={() => router.push(`/product/${p.id}`)}
      scaleTo={0.97}
      accessibilityLabel={`${p.name}, ${item.reason}. ₺${p.price}`}
      accessibilityHint={t('Ürün ayrıntılarını açar')}
      style={styles.tryCard}
    >
      <Photo source={imageSource({ image: p.image ?? p.id, imageUrl: p.imageUrl })} rounded="md" style={styles.tryImg} />
      <Text maxFontSizeMultiplier={1.3} style={styles.tryName} numberOfLines={1}>{p.name}</Text>
      <Text maxFontSizeMultiplier={1.3} style={styles.tryPrice}>₺{p.price}</Text>
    </PressableScale>
  );
}

function TryNext({ items, products, side }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ marginHorizontal: -side }}
      contentContainerStyle={{ paddingHorizontal: side, gap: space.sm }}
      accessibilityLabel={tp(items.length, "Serenity'de denediniz mi, {n} öneri", 'Have you tried these at Serenity? {n} suggestion', 'Have you tried these at Serenity? {n} suggestions')}
    >
      {items.map((it) => (
        <TryCard key={it.productId} item={it} products={products} />
      ))}
    </ScrollView>
  );
}

/* ------------------------------------------------------ Serenity'den */

function StoryCard({ s, width }) {
  return (
    <PressableScale
      onPress={() => (s.postId ? router.push({ pathname: '/blog/[id]', params: { id: s.postId, from: 'story' } }) : null)}
      scaleTo={0.97}
      accessibilityLabel={`${s.eyebrow}: ${s.title}`}
      accessibilityHint={t('Hikâyeyi açar')}
      style={[styles.story, { width }]}
    >
      <Photo source={imageSource(s)} ratio={ratio.portrait} />
      <Scrim />
      <View style={styles.storyText}>
        <Text maxFontSizeMultiplier={1.3} style={styles.storyEyebrow}>{(s.eyebrow || '').toLocaleUpperCase(LOCALE)}</Text>
        <Text maxFontSizeMultiplier={1.4} style={styles.storyTitle}>{s.title}</Text>
      </View>
    </PressableScale>
  );
}

/* ------------------------------------------------------------- Journal */

/* ------------------------------------------------------------- ziyaret */

function VisitRow({ icon, title, subtitle, onPress, label, hint, right }) {
  const body = (
    <View style={styles.visitRow}>
      <Icon name={icon} size={20} color={colors.primary} />
      <View style={{ flex: 1 }}>
        <T v="callout" style={{ fontFamily: fonts.semibold, color: colors.textStrong }}>{title}</T>
        {subtitle ? <T v="footnote">{subtitle}</T> : null}
      </View>
      {right}
      {onPress ? <Icon name="arrow-up-right" size={18} color={colors.textTertiary} /> : null}
    </View>
  );
  if (!onPress) return <View accessible accessibilityLabel={label || `${title}. ${subtitle || ''}`}>{body}</View>;
  return (
    <Pressable onPress={onPress} accessibilityRole="link" accessibilityLabel={label || title} accessibilityHint={hint} style={({ pressed }) => pressed && { opacity: 0.6 }}>
      {body}
    </Pressable>
  );
}

/* ----------------------------------------------------------------- ekran */

export default function Home() {
  useHomePerf(); // Uygulama Sağlığı: açılış süresi
  const { unread, freeCoffees, tier, user } = useApp();
  const { offers: allOffers, tiers, tryNext, products, stories, business, prize, games } = useCatalog();
  const { publicSettings, stampGoal } = useCatalog();
  const catalogReady = useCatalogReady();
  const freePerCard = Number(publicSettings?.['loyalty.free_per_card']) || 1;
  const item = useLoyaltyItem();
  const { isTablet, contentWidth, width } = useResponsive();
  const [refreshing, setRefreshing] = useState(false);
  // EKRAN ALTI BÖLÜMLER İLK KAREDEN SONRA (Koordinat Uygulama Sağlığı #411/#457 dersi): orta-alt
  // Android'de anasayfanın tamamını tek senkron commit'te kurmak JS'i 2+ sn kilitliyordu. Başlık,
  // kart ve hızlı işlemler hemen; geri kalanı ilk kare çizildikten sonra startTransition ile gelir
  // (geçiş render'ı dilimlenir, dokunuşlar araya girer). Bu bölümler ilk ekranın altında kalır.
  const [belowFold, setBelowFold] = useState(false);
  useEffect(() => {
    let timer = null;
    const raf = requestAnimationFrame(() => {
      timer = setTimeout(() => startTransition(() => setBelowFold(true)), 0);
    });
    return () => {
      cancelAnimationFrame(raf);
      if (timer) clearTimeout(timer);
    };
  }, []);
  // yatay şeritler ve latte bandı tablette de ekran kenarına kadar taşar
  const side = Math.max(layout.gutter, (width - contentWidth) / 2);
  const board = useLeaderboard('stack', 10);
  const myRank = board.me?.rank || board.rows.find((r) => r.me)?.rank || null;
  const status = openStatus();
  const storyW = isTablet ? 180 : 140;
  const arcadeImg = GAME_POSTER_ART_WIDE?.stack || GAME_PREVIEWS.stack;
  const daysLeft = daysLeftInMonth();

  // Seviye kısıtı (minTier) ve kişiye özel teklifler için pazarlama izni (KVKK/ETK: profilleme açık rızaya bağlı).
  const offers = useMemo(() => {
    const order = [...tiers].sort((a, b) => a.min - b.min).map((x) => x.id);
    const mine = order.indexOf(tier?.id);
    return allOffers
      .filter((o) => !o.minTier || order.indexOf(o.minTier) <= mine)
      .filter((o) => !o.personal || user.marketing)
      .map((o) => ({ ...o, title: personalize(o.title, user.firstName) }));
  }, [allOffers, tiers, tier, user.marketing, user.firstName]);
  const tryItems = useMemo(() => tryNext.filter((x) => products.some((p) => p.id === x.productId && p.available !== false)), [tryNext, products]);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([syncUser({ force: true }), useCatalogStore.getState().refresh({ force: true }), useHomeContentStore.getState().refresh({ force: true })]).catch(() => {});
    setRefreshing(false);
  };

  return (
    <Screen tabBar refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} />}>
      {/* Marka · bildirimler · profil */}
      <View style={styles.header}>
        <Wordmark size="sm" />
        <View style={styles.headerRight}>
          <IconButton
            name="bell"
            variant="outline"
            label={unread ? t('Bildirimler, {n} okunmamış', { n: unread }) : t('Bildirimler')}
            badge={unread > 0}
            onPress={() => router.push('/notifications')}
          />
          <PressableScale onPress={() => router.push('/profile')} accessibilityLabel={t('Profil')} hapticKind="select" style={styles.avatarBtn}>
            <Avatar name={user.fullName} size={44} />
          </PressableScale>
        </View>
      </View>
      <View style={styles.greet}>
        <T v="largeTitle" accessibilityRole="header">
          {greeting()}{user.firstName ? `, ${user.firstName}` : ''}
        </T>
        <View style={styles.status} accessible accessibilityLabel={t('Serenity Cafe şu an {status}', { status: status.text })}>
          <View style={[styles.dot, { backgroundColor: status.open ? colors.primary : colors.danger }]} />
          <T v="footnote">{status.text} · {business.region?.split(',')[0] || 'Harbiye'}</T>
        </View>
      </View>

      <LoyaltyCard onPress={() => router.push('/scan')} />

      {freeCoffees > 0 ? (
        <PressableScale
          onPress={() => router.push({ pathname: '/scan', params: { mode: 'redeem' } })}
          accessibilityLabel={t("{n} ücretsiz {poss2} hazır. Kullanmak için dokun, kasadaki QR'ı okut", { n: freeCoffees, poss2: item.poss2, items: freeCoffees === 1 ? item.name : item.plural })}
          scaleTo={0.98}
          style={styles.free}
        >
          <Icon name="gift" size={20} color={colors.accentText} />
          <View style={{ flex: 1 }}>
            <T v="subhead">{t('{n} ücretsiz {poss2} hazır', { n: freeCoffees, poss2: item.poss2, items: freeCoffees === 1 ? item.name : item.plural })}</T>
            <T v="footnote">{t("Kasadaki QR'ı okut, {poss2} bizden", { poss2: item.poss2 })}</T>
          </View>
          <Icon name="chevron-right" size={18} color={colors.accentText} />
        </PressableScale>
      ) : null}

      {/* Doğum günü · saatli kampanya · mekânda (panel ayarları) */}
      <HomeSettingsCards />

      {/* Hızlı erişim */}
      <View style={styles.quick}>
        {QUICK.map((q) => (
          <PressableScale key={q.label} onPress={() => router.push(q.href)} accessibilityLabel={q.label} containerStyle={{ flex: 1 }} style={styles.quickItem}>
            <View style={styles.quickIcon}>
              <Icon name={q.icon} size={21} color={colors.primary} />
            </View>
            <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={styles.quickLabel}>{q.label}</Text>
          </PressableScale>
        ))}
      </View>

      {/* Menü: sade satır kart (küçük görsel + başlık) */}
      <PressableScale
        onPress={() => router.push('/menu')}
        accessibilityLabel={t('Menü. Kahveler, tatlılar ve atıştırmalıklar')}
        accessibilityHint={t('Menüyü açar')}
        scaleTo={0.985}
        containerStyle={{ marginTop: space.lg }}
        style={styles.menuRow}
      >
        <Photo source={MENU_IMG} rounded="md" style={styles.menuThumb} />
        <View style={{ flex: 1 }}>
          <Text maxFontSizeMultiplier={1.3} style={styles.menuTitle}>{t('Menüyü keşfet')}</Text>
          <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={styles.menuSub}>{t('Kahveler, tatlılar, atıştırmalıklar')}</Text>
        </View>
        <Icon name="chevron-right" size={20} color={colors.textTertiary} />
      </PressableScale>

      {/* Akıllı Modüller: hava fırsatı · seni özledik (panelde modül kapalıyken null) */}
      <SmartHomeSection style={{ marginTop: space.lg }} />

      {belowFold ? (
      <>
      {/* Arcade: aylık oyun ödülü (yukarıda, görünür) */}
      <PressableScale
        onPress={() => router.navigate('/games')}
        accessibilityLabel={t("Serenity Arcade, {n} oyun. {prize}. Ödüllere {days} gün kaldı.{rank}", { n: games.length, prize: prize.title, days: daysLeft, rank: myRank ? t(" Latte Kulesi'nde {rank}. sıradasın.", { rank: myRank }) : '' })}
        accessibilityHint={t('Oyunlar sekmesini açar')}
        scaleTo={0.985}
        containerStyle={{ marginTop: space.xl }}
        style={styles.arcade}
      >
        <Photo source={arcadeImg} style={StyleSheet.absoluteFill} />
        <Scrim />
        <View style={styles.arcadeInner}>
          <View style={{ flex: 1 }}>
            <Text maxFontSizeMultiplier={1.3} style={styles.offerEyebrow}>{t('SERENITY ARCADE · {n} OYUN', { n: games.length })}</Text>
            <Text maxFontSizeMultiplier={1.4} style={styles.arcadeTitle}>{prize.title}</Text>
            <Text maxFontSizeMultiplier={1.4} style={styles.offerMetaText}>
              {myRank ? t("Latte Kulesi'nde {rank}. sıradasın · ", { rank: myRank }) : ''}
              {tp(daysLeft, '{n} gün kaldı', '{n} day left', '{n} days left')}
            </Text>
          </View>
          <View style={styles.play}>
            <Icon name="play" size={20} color={colors.textOnAccent} fill={colors.textOnAccent} />
          </View>
        </View>
      </PressableScale>

      {/* Sana özel fırsatlar */}
      {!catalogReady ? (
        <>
          <SectionHeader title={t('Fırsatlar')} style={styles.section} />
          <OffersSkeleton isTablet={isTablet} contentWidth={contentWidth} side={side} />
        </>
      ) : offers.length ? (
        <>
          <SectionHeader title={t('Fırsatlar')} style={styles.section} />
          <Offers offers={offers} isTablet={isTablet} contentWidth={contentWidth} side={side} />
        </>
      ) : null}

      {/* Günün Çarkı · Günün Kartı */}
      <WheelPromo style={{ marginTop: space.xl }} />
      <FalPromo style={{ marginTop: space.md }} />

      {/* Denemediklerin: küçük ürün kartları */}
      {!catalogReady ? (
        <>
          <SectionHeader title={t("Serenity'de denediniz mi?")} style={styles.section} />
          <StripSkeleton side={side} itemWidth={132} itemHeight={100} caption />
        </>
      ) : tryItems.length ? (
        <>
          <SectionHeader title={t("Serenity'de denediniz mi?")} style={styles.section} />
          <TryNext items={tryItems} products={products} side={side} />
        </>
      ) : null}

      {/* Serenity'den: dikey hikâyeler */}
      {!catalogReady ? (
        <>
          <SectionHeader title={t("Serenity'den")} style={styles.section} />
          <StripSkeleton side={side} itemWidth={storyW} itemHeight={Math.round(storyW / ratio.portrait)} />
        </>
      ) : stories.length ? (
        <>
          <SectionHeader title={t("Serenity'den")} style={styles.section} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -side }} contentContainerStyle={{ paddingHorizontal: side, gap: space.sm }} decelerationRate="fast" snapToInterval={storyW + space.sm}>
            {stories.map((st) => (
              <StoryCard key={st.id} s={st} width={storyW} />
            ))}
          </ScrollView>
        </>
      ) : null}

      {/* Duyurular (panel: Anasayfa İçeriği → Duyurular) */}
      <Announcements stampGoal={stampGoal} freePerCard={freePerCard} style={styles.section} />

      {/* Huzur Kartı Nasıl Çalışır? (panel: Anasayfa İçeriği → Nasıl Çalışır) */}
      <HowItWorks config={publicSettings?.['home.how_it_works']} stampGoal={stampGoal} freePerCard={freePerCard} width={contentWidth} style={styles.section} />

      {/* Ziyaret: kısa ve net */}
      <SectionHeader title={t('Bizi ziyaret et')} style={styles.section} />
      {!catalogReady ? (
        <SkeletonGroup style={styles.visit}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={[styles.visitRow, { alignItems: 'center' }]}>
              <Skeleton width={22} height={22} radius={11} />
              <View style={{ flex: 1, gap: 8 }}>
                <Skeleton width="70%" height={15} />
                <Skeleton width="40%" height={12} />
              </View>
            </View>
          ))}
        </SkeletonGroup>
      ) : (
      <View style={styles.visit}>
        <VisitRow icon="clock" title={hoursSummary(business.hours)} subtitle={status.text} />
        <VisitRow icon="map-pin" title={business.address} subtitle={t('Yol tarifi al')} onPress={() => Linking.openURL(business.mapsUrl).catch(() => {})} label={t('{address}, yol tarifi al', { address: business.address })} hint={t('Haritalarda açılır')} />
        <VisitRow icon="phone" title={business.phone} subtitle={t('Rezervasyon ve bilgi')} onPress={() => Linking.openURL(business.phoneTel).catch(() => {})} label={t('Ara: {phone}', { phone: business.phone })} hint={t('Telefon uygulamasında arama başlatır')} />
      </View>
      )}
      </>
      ) : null}
    </Screen>
  );
}


const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: space.xxs },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  avatarBtn: { borderRadius: 22 },

  menuRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.sm, paddingRight: space.md, borderRadius: radius.lg, backgroundColor: colors.surface },
  menuThumb: { width: 56, height: 56 },
  menuTitle: { fontFamily: fonts.bold, fontSize: 16, lineHeight: 22, color: colors.textStrong },
  menuSub: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: colors.textSecondary, marginTop: 2 },

  tryCard: { width: 132 },
  tryImg: { width: 132, height: 100 },
  tryName: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 19, color: colors.textStrong, marginTop: space.xs },
  tryPrice: { fontFamily: fonts.bold, fontSize: 13, lineHeight: 18, color: colors.primary, marginTop: 1 },
  greet: { paddingTop: space.lg, paddingBottom: space.lg },
  status: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: space.xxs },
  dot: { width: 8, height: 8, borderRadius: 4 },
  section: { marginTop: space.xxl },
  dots: { marginTop: space.md, alignSelf: 'center' },

  free: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm, paddingVertical: space.sm, paddingHorizontal: space.md, minHeight: 56, backgroundColor: colors.accentSoft, borderRadius: radius.lg },
  quick: { flexDirection: 'row', marginTop: space.xl },
  quickItem: { alignItems: 'center', gap: space.xs, minHeight: 44 },
  quickIcon: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.surfaceOat, alignItems: 'center', justifyContent: 'center' },
  quickLabel: { fontFamily: fonts.semibold, fontSize: 12, color: colors.text },

  offer: { borderRadius: radius.xl, overflow: 'hidden', backgroundColor: colors.surfaceOat },
  offerInner: { flex: 1, justifyContent: 'space-between', padding: space.lg },
  personal: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', height: 26, paddingHorizontal: space.sm, borderRadius: radius.pill, backgroundColor: colors.cream },
  personalText: { fontFamily: fonts.bold, fontSize: 12, color: colors.forest },
  offerEyebrow: { ...type.overline, color: colors.accentOnInverse },
  offerTitle: { fontFamily: fonts.serif, fontSize: 25, lineHeight: 31, color: colors.textOnPhoto, marginTop: space.xxs, maxWidth: 420 },
  offerMeta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: space.sm },
  offerMetaText: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18, color: colors.textOnPhotoSecondary },
  offerCta: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32, paddingLeft: space.sm },
  offerCtaText: { fontFamily: fonts.bold, fontSize: 14, color: colors.accentOnInverse },


  story: { borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.bg },
  storyText: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: space.sm },
  storyEyebrow: { fontFamily: fonts.bold, fontSize: 10, lineHeight: 14, letterSpacing: 1, color: colors.accentOnInverse },
  storyTitle: { fontFamily: fonts.serif, fontSize: 17, lineHeight: 22, color: colors.textOnPhoto, marginTop: 2 },


  arcade: { borderRadius: radius.xl, overflow: 'hidden', backgroundColor: colors.surfaceInverse, minHeight: 168, justifyContent: 'flex-end' },
  arcadeInner: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md, padding: space.lg, paddingTop: space.xxl },
  arcadeTitle: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 24, color: colors.textOnPhoto, marginTop: space.xxs, marginBottom: 2 },
  play: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', paddingLeft: 3 },



  visit: { borderTopWidth: SEP, borderTopColor: colors.hairline },
  visitRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 60, paddingVertical: space.sm, borderBottomWidth: SEP, borderBottomColor: colors.hairline },

});
