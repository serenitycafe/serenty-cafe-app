// Ana sayfa: marka başlığı → Huzur Kartı → kişisel fırsatlar → denemediklerin →
// Serenity'den hikâyeler → Arcade → Serenity Journal → üyelik ve ziyaret.
// Bölümler bilerek farklı kurgulanır (tam genişlik carousel, asimetrik ızgara,
// dikey hikâyeler, editoryal liste) — her şey aynı beyaz kart değildir.
import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Linking, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { colors, elevation, fonts, layout, radius, ratio, space, type } from '../../theme';
import { imageSource } from '../../lib/images';
import { useLoyaltyItem } from '../../lib/loyaltyItem';
import { syncUser } from '../../lib/session';
import { useApp, useLeaderboard } from '../../state/AppState';
import { personalize, useCatalog, useCatalogStore } from '../../state/catalog';
import { GAME_POSTER_ART_WIDE } from '../../games/posters';
import { GAME_PREVIEWS } from '../../games/previews';
import { Icon, IconButton, LaurelSprig, PageDots, Photo, PressableScale, ProgressBar, Screen, Scrim, SectionHeader, T, Wordmark, useResponsive } from '../../components/ui';
import WheelPromo from '../../components/WheelPromo';
import { FalPromo } from '../../components/FalParts';
import DailyQuests from '../../components/DailyQuests';
import { useHomePerf } from '../../lib/health/telemetry';
import LoyaltyCard from '../../components/LoyaltyCard';
import Announcements from '../../components/home/Announcements';
import HowItWorks from '../../components/home/HowItWorks';
import { useHomeContentStore } from '../../state/homeContent';
import HomeSettingsCards from '../../components/HomeSettingsCards';
import SmartHomeSection from '../../components/SmartHomeSection';


const SEP = StyleSheet.hairlineWidth * 2;

function greeting() {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return 'Günaydın';
  if (h >= 12 && h < 18) return 'Tünaydın';
  if (h >= 18 && h < 23) return 'İyi akşamlar';
  return 'İyi geceler';
}

// Açık/kapalı bilgisi: hafta içi 08–24, hafta sonu 09–01
function openStatus(now = new Date()) {
  const d = now.getDay();
  const h = now.getHours() + now.getMinutes() / 60;
  const weekend = d === 0 || d === 6;
  const prevWeekend = d === 0 || d === 1; // gece 00–01 arası önceki günün saatleri
  if (prevWeekend && h < 1) return { open: true, text: "Açık · 01:00'e kadar" };
  const [o, c] = weekend ? [9, 25] : [8, 24];
  if (h >= o && h < c) return { open: true, text: `Açık · ${c === 25 ? '01:00' : '00:00'}'a kadar` };
  return { open: false, text: `Kapalı · ${weekend ? '09:00' : '08:00'}'de açılır` };
}

const QUICK = [
  { icon: 'gift', label: 'Ödüllerim', href: '/rewards' },
  { icon: 'user-plus', label: 'Davet et', href: '/invite' },
  { icon: 'award', label: 'Rozetler', href: '/achievements' },
  { icon: 'message-square-text', label: 'Görüş bildir', href: '/feedback' },
];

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
      accessibilityLabel={`${o.personal ? 'Sana özel. ' : ''}${o.title}. ${o.text}. ${o.expires || ''}`}
      accessibilityHint="Fırsatın ayrıntılarını açar"
      style={[styles.offer, { width }]}
    >
      <Photo source={imageSource(o)} style={[StyleSheet.absoluteFill, { borderRadius: radius.xl }]} />
      <Scrim />
      <View style={[styles.offerInner, { minHeight }]}>
        {o.personal ? (
          <View style={styles.personal}>
            <Icon name="sparkle" size={12} color={colors.accentText} strokeWidth={2} />
            <Text maxFontSizeMultiplier={1.3} style={styles.personalText}>Sana özel</Text>
          </View>
        ) : (
          <View />
        )}
        <View>
          <Text maxFontSizeMultiplier={1.4} style={styles.offerEyebrow}>{(o.eyebrow || '').toLocaleUpperCase('tr-TR')}</Text>
          <Text maxFontSizeMultiplier={1.4} style={styles.offerTitle}>{o.title}</Text>
          <View style={styles.offerMeta}>
            {o.expires ? <Icon name="clock" size={14} color={colors.textOnPhotoSecondary} /> : null}
            <Text maxFontSizeMultiplier={1.4} numberOfLines={1} style={styles.offerMetaText}>{o.expires || ''}</Text>
            <View style={styles.offerCta}>
              <Text maxFontSizeMultiplier={1.4} style={styles.offerCtaText}>Fırsatı gör</Text>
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
  const h = Math.round(w / (isTablet ? 1.9 : ratio.banner));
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
        accessibilityLabel={`Fırsatlar, ${offers.length} fırsat`}
      >
        {offers.map((o) => (
          <OfferBanner key={o.id} o={o} width={w} minHeight={h} />
        ))}
      </Animated.ScrollView>
      <PageDots count={offers.length} x={x} step={w + gap} style={styles.dots} />
    </View>
  );
}

/* ---------------------------------- denediniz mi? (16:9 otomatik dönen afişler) */

const TRY_INTERVAL = 4500; // ms

function TryBanner({ item, width, products }) {
  const p = products.find((x) => x.id === item.productId);
  if (!p) return null;
  return (
    <PressableScale
      onPress={() => router.push(`/product/${p.id}`)}
      scaleTo={0.985}
      accessibilityLabel={`${p.name}, ${item.reason}. ${item.note || ''} ${p.price} lira.`}
      accessibilityHint="Ürün ayrıntılarını açar"
      style={[styles.tryBanner, { width, height: Math.round(width / ratio.wide) }]}
    >
      <Photo source={imageSource({ image: p.image ?? p.id, imageUrl: p.imageUrl })} style={StyleSheet.absoluteFill} />
      <Scrim />
      <View style={styles.tryText}>
        <Text maxFontSizeMultiplier={1.3} style={styles.tryReason}>{item.reason.toLocaleUpperCase('tr-TR')}</Text>
        <Text maxFontSizeMultiplier={1.3} style={styles.tryName} numberOfLines={1}>{p.name}</Text>
        {item.note ? (
          <Text maxFontSizeMultiplier={1.3} style={styles.tryNote} numberOfLines={1}>{item.note}</Text>
        ) : null}
        <View style={styles.tryMeta}>
          <Text maxFontSizeMultiplier={1.3} style={styles.tryPrice}>₺{p.price}</Text>
          <View style={styles.offerCta}>
            <Text maxFontSizeMultiplier={1.3} style={styles.offerCtaText}>Keşfet</Text>
            <Icon name="arrow-right" size={16} color={colors.accentOnInverse} strokeWidth={2} />
          </View>
        </View>
      </View>
    </PressableScale>
  );
}

// Tam genişlik 16:9 afişler; ekran odaktayken birkaç saniyede bir kendiliğinden ilerler.
// Kullanıcı kaydırınca bir tur bekler; ekran okuyucu açıkken otomatik geçiş yapmaz (WCAG 2.2.2).
function TryNext({ items, products, contentWidth, side }) {
  const x = useRef(new Animated.Value(0)).current;
  const ref = useRef(null);
  const idx = useRef(0);
  const holdUntil = useRef(0);
  const gap = space.sm;
  const w = contentWidth;
  const step = w + gap;
  const n = items.length;

  useFocusEffect(
    useCallback(() => {
      let sr = false;
      let reduce = false;
      // react-native-web bu değeri her zaman true döndürüyor; web'de yalnızca native'de dikkate al
      if (Platform.OS !== 'web') AccessibilityInfo.isScreenReaderEnabled().then((v) => (sr = v)).catch(() => {});
      AccessibilityInfo.isReduceMotionEnabled().then((v) => (reduce = v)).catch(() => {});
      const t = setInterval(() => {
        if (sr || n < 2 || Date.now() < holdUntil.current) return;
        idx.current = (idx.current + 1) % n;
        ref.current?.scrollTo({ x: idx.current * step, animated: !reduce });
      }, TRY_INTERVAL);
      return () => clearInterval(t);
    }, [n, step])
  );

  const hold = () => {
    holdUntil.current = Date.now() + TRY_INTERVAL * 1.5;
  };

  return (
    <View>
      <Animated.ScrollView
        ref={ref}
        horizontal
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        snapToInterval={step}
        snapToAlignment="start"
        disableIntervalMomentum
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x } } }], { useNativeDriver: false })}
        onScrollBeginDrag={hold}
        onTouchStart={hold}
        onMomentumScrollEnd={(e) => {
          idx.current = Math.max(0, Math.min(n - 1, Math.round(e.nativeEvent.contentOffset.x / step)));
          hold();
        }}
        style={{ marginHorizontal: -side }}
        contentContainerStyle={{ paddingHorizontal: side, gap }}
        accessibilityLabel={`Serenity'de denediniz mi, ${n} öneri`}
      >
        {items.map((it) => (
          <TryBanner key={it.productId} item={it} width={w} products={products} />
        ))}
      </Animated.ScrollView>
      <PageDots count={n} x={x} step={step} style={styles.dots} />
    </View>
  );
}

/* ------------------------------------------------------ Serenity'den */

function StoryCard({ s, width }) {
  return (
    <PressableScale
      onPress={() => (s.postId ? router.push({ pathname: '/blog/[id]', params: { id: s.postId, from: 'story' } }) : null)}
      scaleTo={0.97}
      accessibilityLabel={`${s.eyebrow}: ${s.title}`}
      accessibilityHint="Hikâyeyi açar"
      style={[styles.story, { width }]}
    >
      <Photo source={imageSource(s)} ratio={ratio.portrait} />
      <Scrim />
      <View style={styles.storyText}>
        <Text maxFontSizeMultiplier={1.3} style={styles.storyEyebrow}>{(s.eyebrow || '').toLocaleUpperCase('tr-TR')}</Text>
        <Text maxFontSizeMultiplier={1.4} style={styles.storyTitle}>{s.title}</Text>
      </View>
    </PressableScale>
  );
}

/* ------------------------------------------------------------- Journal */

function FeaturedPost({ p, style }) {
  return (
    <PressableScale
      onPress={() => router.push({ pathname: '/blog/[id]', params: { id: p.id, from: 'home' } })}
      scaleTo={0.985}
      accessibilityLabel={`${p.category}. ${p.title}. ${p.minutes} dakikalık okuma. ${p.author}.`}
      accessibilityHint="Yazıyı açar"
      containerStyle={style}
    >
      <Photo source={imageSource(p)} ratio={ratio.landscape} rounded="lg" style={elevation.soft} />
      <View style={styles.metaRow}>
        <T v="overline" style={{ color: colors.accentText }}>{p.category}</T>
        <T v="caption">· {p.minutes} dk okuma</T>
      </View>
      <T v="title" style={{ marginTop: space.xxs }}>{p.title}</T>
      <T v="footnote" numberOfLines={2} style={{ marginTop: space.xxs }}>{p.excerpt}</T>
      <T v="caption" style={{ marginTop: space.xs, color: colors.text }}>{p.author} · {p.date}</T>
    </PressableScale>
  );
}

function PostRow({ p, first }) {
  return (
    <PressableScale
      onPress={() => router.push({ pathname: '/blog/[id]', params: { id: p.id, from: 'home' } })}
      scaleTo={0.99}
      hapticKind="select"
      accessibilityLabel={`${p.category}. ${p.title}. ${p.minutes} dakikalık okuma.`}
      accessibilityHint="Yazıyı açar"
      style={[styles.postRow, !first && styles.postRowSep]}
    >
      <View style={{ flex: 1 }}>
        <T v="overline" style={{ color: colors.accentText }}>{p.category}</T>
        <T v="callout" numberOfLines={2} style={styles.postTitle}>{p.title}</T>
        <T v="caption" style={{ marginTop: space.xxs }}>{p.minutes} dk okuma</T>
      </View>
      <Photo source={imageSource(p)} rounded="sm" style={styles.postThumb} />
    </PressableScale>
  );
}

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
  const { unread, totalCoffees, freeCoffees, tier, nextTier, user } = useApp();
  const { offers: allOffers, tiers, tryNext, products, stories, posts, journal, business, prize, games } = useCatalog();
  const { publicSettings, stampGoal } = useCatalog();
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
  const tierProgress = nextTier ? (totalCoffees - tier.min) / (nextTier.min - tier.min) : 1;
  const status = openStatus();
  const storyW = isTablet ? 180 : 140;
  const postById = (id) => posts.find((p) => p.id === id);
  const featured = postById(journal.featured);
  const list = journal.list.map(postById).filter(Boolean);
  const arcadeImg = GAME_POSTER_ART_WIDE?.stack || GAME_PREVIEWS.stack;
  const daysLeft = daysLeftInMonth();
  const hoursLabel = (business.hours || []).map((h) => `${h.day} ${h.time}`).join(' · ');

  // Seviye kısıtı (minTier) ve kişiye özel teklifler için pazarlama izni (KVKK/ETK: profilleme açık rızaya bağlı).
  const offers = useMemo(() => {
    const order = [...tiers].sort((a, b) => a.min - b.min).map((t) => t.id);
    const mine = order.indexOf(tier?.id);
    return allOffers
      .filter((o) => !o.minTier || order.indexOf(o.minTier) <= mine)
      .filter((o) => !o.personal || user.marketing)
      .map((o) => ({ ...o, title: personalize(o.title, user.firstName) }));
  }, [allOffers, tiers, tier, user.marketing, user.firstName]);
  const tryItems = useMemo(() => tryNext.filter((t) => products.some((p) => p.id === t.productId && p.available !== false)), [tryNext, products]);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([syncUser({ force: true }), useCatalogStore.getState().refresh({ force: true }), useHomeContentStore.getState().refresh({ force: true })]).catch(() => {});
    setRefreshing(false);
  };

  return (
    <Screen tabBar refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} />}>
      {/* Marka + karşılama */}
      <View style={styles.header}>
        <Wordmark size="sm" />
        <IconButton
          name="bell"
          variant="outline"
          label={unread ? `Bildirimler, ${unread} okunmamış` : 'Bildirimler'}
          badge={unread > 0}
          onPress={() => router.push('/notifications')}
        />
      </View>
      <View style={styles.greet}>
        <T v="largeTitle" accessibilityRole="header">
          {greeting()}{user.firstName ? `, ${user.firstName}` : ''}
        </T>
        <View style={styles.status} accessible accessibilityLabel={`Serenity Cafe şu an ${status.text}`}>
          <View style={[styles.dot, { backgroundColor: status.open ? colors.primary : colors.danger }]} />
          <T v="footnote">{status.text} · {business.region?.split(',')[0] || 'Harbiye'}</T>
        </View>
      </View>

      <LoyaltyCard onPress={() => router.push('/scan')} />

      {freeCoffees > 0 ? (
        <PressableScale
          onPress={() => router.push({ pathname: '/scan', params: { mode: 'redeem' } })}
          accessibilityLabel={`${freeCoffees} ücretsiz ${item.poss2} hazır. Kullanmak için dokun, kasadaki QR'ı okut`}
          scaleTo={0.98}
          style={styles.free}
        >
          <Icon name="gift" size={20} color={colors.accentText} />
          <View style={{ flex: 1 }}>
            <T v="subhead">{freeCoffees} ücretsiz {item.poss2} hazır</T>
            <T v="footnote">{`Kasadaki QR'ı okut, ${item.poss2} bizden`}</T>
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

      {/* Akıllı Modüller: hava fırsatı · seni özledik (panelde modül kapalıyken null) */}
      <SmartHomeSection style={{ marginTop: space.xl }} />

      {belowFold ? (
      <>
      {/* Günün Çarkı: 24 saatte bir indirim kuponu */}
      <WheelPromo style={{ marginTop: space.xl }} />
      <FalPromo style={{ marginTop: space.xl }} />
      <DailyQuests style={{ marginTop: space.md }} />

      {/* Sana özel fırsatlar */}
      {offers.length ? (
        <>
          <SectionHeader serif eyebrow={user.firstName ? `${user.firstName} için seçtik` : 'Bu hafta'} title="Fırsatlar" style={styles.section} />
          <Offers offers={offers} isTablet={isTablet} contentWidth={contentWidth} side={side} />
        </>
      ) : null}

      {/* Denemediklerin */}
      {tryItems.length ? (
        <>
          <SectionHeader serif eyebrow="Henüz tatmadıkların" title="Serenity'de denediniz mi?" style={styles.section} />
          <TryNext items={tryItems} products={products} contentWidth={contentWidth} side={side} />
        </>
      ) : null}

      {/* Serenity'den: sıcak latte bandı üzerinde dikey hikâyeler */}
      {stories.length ? (
      <View style={[styles.band, { marginHorizontal: -side }]}>
        <SectionHeader serif eyebrow="Hikâyeler ve haberler" title="Serenity'den" style={{ paddingHorizontal: side }} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: side, gap: space.sm }} decelerationRate="fast" snapToInterval={storyW + space.sm}>
          {stories.map((s) => (
            <StoryCard key={s.id} s={s} width={storyW} />
          ))}
        </ScrollView>
      </View>
      ) : null}

      {/* Duyurular (panel: Anasayfa İçeriği → Duyurular) */}
      <Announcements stampGoal={stampGoal} freePerCard={freePerCard} style={styles.section} />

      {/* Arcade */}
      <PressableScale
        onPress={() => router.navigate('/games')}
        accessibilityLabel={`Serenity Arcade, ${games.length} oyun. ${prize.title}. Ödüllere ${daysLeft} gün kaldı.${myRank ? ` Latte Kulesi'nde ${myRank}. sıradasın.` : ''}`}
        accessibilityHint="Oyunlar sekmesini açar"
        scaleTo={0.985}
        style={[styles.arcade, elevation.soft]}
      >
        <Photo source={arcadeImg} style={StyleSheet.absoluteFill} />
        <Scrim />
        <View style={styles.arcadeInner}>
          <View style={{ flex: 1 }}>
            <Text maxFontSizeMultiplier={1.3} style={styles.offerEyebrow}>SERENITY ARCADE · {games.length} OYUN</Text>
            <Text maxFontSizeMultiplier={1.4} style={styles.arcadeTitle}>{prize.title}</Text>
            <Text maxFontSizeMultiplier={1.4} style={styles.offerMetaText}>
              {myRank ? `Latte Kulesi'nde ${myRank}. sıradasın · ` : ''}
              {daysLeft} gün kaldı
            </Text>
          </View>
          <View style={styles.play}>
            <Icon name="play" size={20} color={colors.forest} fill={colors.forest} />
          </View>
        </View>
      </PressableScale>

      {/* Serenity Journal */}
      {featured ? <SectionHeader serif eyebrow="Kahve notları" title="Serenity Journal" style={styles.section} /> : null}
      <View style={isTablet ? styles.journalWide : null}>
        {featured ? <FeaturedPost p={featured} style={isTablet ? { flex: 1.15 } : null} /> : null}
        <View style={isTablet ? { flex: 1 } : featured ? { marginTop: space.lg } : null}>
          {list.map((p, i) => (
            <PostRow key={p.id} p={p} first={i === 0} />
          ))}
        </View>
      </View>

      {/* Huzur Kartı Nasıl Çalışır? (panel: Anasayfa İçeriği → Nasıl Çalışır) */}
      <HowItWorks config={publicSettings?.['home.how_it_works']} stampGoal={stampGoal} freePerCard={freePerCard} width={contentWidth} style={styles.section} />

      {/* Üyelik */}
      <View style={styles.tier} accessible accessibilityLabel={`${tier.name} üye. ${nextTier ? `${nextTier.name} seviyesine ${nextTier.min - totalCoffees} ${item.name} kaldı. ${nextTier.perk}` : 'En yüksek seviyedesin.'}`}>
        <View style={styles.tierRow}>
          <View style={{ flex: 1 }}>
            <T v="overline">Üyelik seviyen</T>
            <T v="title" style={{ marginTop: 2 }}>{tier.name}</T>
          </View>
          <Pressable onPress={() => router.push('/achievements')} accessibilityRole="link" accessibilityLabel="Rozetler ve seviyeler" hitSlop={8} style={styles.tierLink}>
            <T v="subhead" style={{ color: colors.primary }}>Rozetler</T>
            <Icon name="chevron-right" size={16} color={colors.primary} strokeWidth={2} />
          </Pressable>
        </View>
        <ProgressBar value={tierProgress} color={colors.accent} track={colors.bg} style={{ marginTop: space.md }} />
        <View style={[styles.tierRow, { marginTop: space.xs }]}>
          <T v="caption">{totalCoffees} {item.name}</T>
          {nextTier ? <T v="caption">{nextTier.name} · {nextTier.min}</T> : null}
        </View>
        <T v="footnote" style={{ marginTop: space.sm, color: colors.text }}>
          {nextTier ? (
            <>
              <Text style={{ fontFamily: fonts.bold }}>{nextTier.min - totalCoffees} {item.name}</Text> sonra {nextTier.name}: {(nextTier.perk || '').toLocaleLowerCase('tr-TR')}.
            </>
          ) : (
            'En yüksek seviyedesin. Teşekkürler!'
          )}
        </T>
      </View>

      {/* Ziyaret */}
      <SectionHeader title="Bizi ziyaret et" style={styles.section} />
      <View style={styles.visit}>
        <VisitRow icon="map-pin" title={business.address} subtitle="Yol tarifi al" onPress={() => Linking.openURL(business.mapsUrl).catch(() => {})} label={`${business.address}, yol tarifi al`} hint="Haritalarda açılır" />
        <VisitRow icon="clock" title={hoursLabel || 'Çalışma saatleri'} subtitle={status.text} />
        <VisitRow icon="phone" title={business.phone} subtitle="Rezervasyon ve bilgi" onPress={() => Linking.openURL(business.phoneTel).catch(() => {})} label={`Ara: ${business.phone}`} hint="Telefon uygulamasında arama başlatır" />
        <VisitRow icon="instagram" title={`@${business.instagram}`} subtitle="Instagram" onPress={() => Linking.openURL(business.instagramUrl).catch(() => {})} label={`Instagram, @${business.instagram}`} hint="Instagram'da açılır" />
      </View>

      {/* İmza */}
      <View style={styles.footer} accessible accessibilityLabel={`${business.name}. ${business.slogan} ${business.region}`}>
        <LaurelSprig size={28} color={colors.sage} />
        <Text maxFontSizeMultiplier={1.4} style={styles.slogan}>{business.slogan}</Text>
        <Wordmark size="xs" align="center" mark={false} style={{ marginTop: space.sm }} />
        <T v="caption" style={{ marginTop: space.xxs }}>{business.region}</T>
      </View>
      </>
      ) : null}
    </Screen>
  );
}


const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: space.xxs },
  greet: { paddingTop: space.lg, paddingBottom: space.lg },
  status: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: space.xxs },
  dot: { width: 8, height: 8, borderRadius: 4 },
  section: { marginTop: space.xxxl },
  dots: { marginTop: space.md, alignSelf: 'center' },

  free: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.sm, paddingVertical: space.sm, paddingHorizontal: space.md, minHeight: 56, backgroundColor: colors.accentSoft, borderRadius: radius.lg },
  quick: { flexDirection: 'row', marginTop: space.xl },
  quickItem: { alignItems: 'center', gap: space.xs, minHeight: 44 },
  quickIcon: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.surfaceOat, alignItems: 'center', justifyContent: 'center' },
  quickLabel: { fontFamily: fonts.semibold, fontSize: 12, color: colors.text },

  offer: { borderRadius: radius.xl, overflow: 'hidden', backgroundColor: colors.surfaceOat },
  offerInner: { flex: 1, justifyContent: 'space-between', padding: space.lg },
  personal: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', height: 26, paddingHorizontal: space.sm, borderRadius: radius.pill, backgroundColor: colors.cream },
  personalText: { fontFamily: fonts.bold, fontSize: 12, color: colors.accentText },
  offerEyebrow: { ...type.overline, color: colors.accentOnInverse },
  offerTitle: { fontFamily: fonts.serif, fontSize: 25, lineHeight: 31, color: colors.textOnPhoto, marginTop: space.xxs, maxWidth: 420 },
  offerMeta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: space.sm },
  offerMetaText: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18, color: colors.textOnPhotoSecondary },
  offerCta: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32, paddingLeft: space.sm },
  offerCtaText: { fontFamily: fonts.bold, fontSize: 14, color: colors.accentOnInverse },

  tryBanner: { borderRadius: radius.xl, overflow: 'hidden', backgroundColor: colors.surfaceOat, justifyContent: 'flex-end' },
  tryText: { padding: space.md, paddingTop: space.xl },
  tryReason: { ...type.overline, color: colors.accentOnInverse },
  tryName: { fontFamily: fonts.serif, fontSize: 24, lineHeight: 30, color: colors.textOnPhoto, marginTop: 2 },
  tryNote: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: colors.textOnPhotoSecondary, marginTop: 2 },
  tryMeta: { flexDirection: 'row', alignItems: 'center', marginTop: space.xxs },
  tryPrice: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 18, color: colors.textOnPhoto },

  band: { marginTop: space.xxxl, paddingTop: space.xl, paddingBottom: space.xl, backgroundColor: colors.surfaceOat },
  story: { borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.bg },
  storyText: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: space.sm },
  storyEyebrow: { fontFamily: fonts.bold, fontSize: 10, lineHeight: 14, letterSpacing: 1, color: colors.accentOnInverse },
  storyTitle: { fontFamily: fonts.serif, fontSize: 17, lineHeight: 22, color: colors.textOnPhoto, marginTop: 2 },

  arcade: { marginTop: space.xxxl, borderRadius: radius.xl, overflow: 'hidden', backgroundColor: colors.surfaceInverse, minHeight: 200, justifyContent: 'flex-end' },
  arcadeInner: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md, padding: space.lg, paddingTop: space.huge },
  arcadeTitle: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 24, color: colors.textOnPhoto, marginTop: space.xxs, marginBottom: 2 },
  play: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', paddingLeft: 3 },

  metaRow: { flexDirection: 'row', alignItems: 'center', gap: space.xxs, marginTop: space.md },
  journalWide: { flexDirection: 'row', gap: space.xl, alignItems: 'flex-start' },
  postRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, minHeight: 88 },
  postRowSep: { borderTopWidth: SEP, borderTopColor: colors.hairline },
  postTitle: { fontFamily: fonts.semibold, color: colors.textStrong, marginTop: 2 },
  postThumb: { width: 84, height: 72 },

  tier: { marginTop: space.xxxl, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surfaceOat },
  tierRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  tierLink: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 44, paddingLeft: space.sm },

  visit: { borderTopWidth: SEP, borderTopColor: colors.hairline },
  visitRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 60, paddingVertical: space.sm, borderBottomWidth: SEP, borderBottomColor: colors.hairline },

  footer: { alignItems: 'center', marginTop: space.huge, gap: space.xxs },
  slogan: { fontFamily: fonts.serifItalic, fontSize: 20, lineHeight: 26, color: colors.primary, marginTop: space.xxs },
});
