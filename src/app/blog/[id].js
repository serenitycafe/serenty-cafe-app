// Serenity Journal yazısı: tam genişlik kapak fotoğrafı, editoryal tipografi,
// okunabilir satır genişliği, alıntı, liste, metin içi görsel, yazı sonu soru +
// yorumlar ve etiketlerle seçilen ilgili yazılar. Gradient yalnızca kapak
// üstündeki yüzen düğmenin okunurluğu için (Scrim).
// Okuma ölçümü (Analiz → Journal): açılış, kaydırma derinliği, sonuna kadar okuma
// ve okuma oturumu (src/lib/journal.js).
import { useEffect, useRef } from 'react';
import { Image, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import ScreenStatusBar from '../../components/ScreenStatusBar';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, layout, radius, space } from '../../theme';
import { imageSource } from '../../lib/images';
import { useCatalog } from '../../state/catalog';
import { track } from '../../lib/analytics';
import { DEFAULT_QUESTION, EVT, parseInline, relatedPosts, useJournalReadSession } from '../../lib/journal';
import Comments from '../../components/journal/Comments';
import { Avatar, EmptyState, Icon, IconButton, LaurelSprig, Photo, PressableScale, Screen, ScreenHeader, Scrim, T, Wordmark, useResponsive } from '../../components/ui';
import { t, tp } from '../../i18n';

const READ_WIDTH = 600;
const SEP = StyleSheet.hairlineWidth * 2;

// Satır içi **kalın**.
const Inline = ({ text }) =>
  parseInline(text).map((sp, i) =>
    sp.bold ? (
      <Text key={i} style={styles.bold}>
        {sp.text}
      </Text>
    ) : (
      sp.text
    ),
  );

function Block({ b, width }) {
  if (typeof b === 'string')
    return (
      <T v="article" style={styles.p}>
        <Inline text={b} />
      </T>
    );
  if (!b || typeof b !== 'object') return null;
  if (b.h) return <T v="headline" accessibilityRole="header" style={styles.h}>{b.h}</T>;
  if (b.quote)
    return (
      <View style={styles.quote} accessible accessibilityLabel={t('Alıntı: {quote}', { quote: b.quote })}>
        <T v="quote">“{b.quote}”</T>
      </View>
    );
  if (Array.isArray(b.list))
    return (
      <View style={styles.list}>
        {b.list.map((item, i) => (
          <View key={i} style={styles.li}>
            <View style={styles.bullet} />
            <T v="article" style={{ flex: 1 }}>
              <Inline text={item} />
            </T>
          </View>
        ))}
      </View>
    );
  if (typeof b.img === 'string' && /^https:\/\//.test(b.img)) {
    // Panel ölçüyü kaydeder → yer tutucu doğru oranda açılır, metin zıplamaz.
    const ratio = b.w > 0 && b.h > 0 ? b.w / b.h : 4 / 5;
    return <Image source={{ uri: b.img }} resizeMode="cover" accessibilityIgnoresInvertColors style={[styles.img, { width, aspectRatio: ratio }]} />;
  }
  return null;
}

function Related({ p }) {
  return (
    <PressableScale
      onPress={() => router.replace({ pathname: '/blog/[id]', params: { id: p.id, from: 'related' } })}
      scaleTo={0.99}
      hapticKind="select"
      accessibilityLabel={`${p.category}. ${p.title}. ${tp(p.minutes, '{n} dakikalık okuma.', '{n}-minute read.', '{n}-minute read.')}`}
      accessibilityHint={t('Yazıyı açar')}
      style={styles.related}
    >
      <Photo source={imageSource(p)} rounded="sm" style={styles.relatedThumb} />
      <View style={{ flex: 1 }}>
        <T v="overline" style={{ color: colors.accentText }}>{p.category}</T>
        <T v="callout" numberOfLines={2} style={{ fontFamily: fonts.semibold, color: colors.textStrong, marginTop: 2 }}>{p.title}</T>
        <T v="caption" style={{ marginTop: 2 }}>{t('{n} dk okuma', { n: p.minutes })}</T>
      </View>
    </PressableScale>
  );
}

export default function BlogPost() {
  const { id, from } = useLocalSearchParams();
  const insets = useSafeAreaInsets();
  const { isTablet, width } = useResponsive();
  const { height: winH } = useWindowDimensions();
  const { posts, business } = useCatalog();
  const p = posts.find((x) => x.id === id);

  // Açılış olayı (yazı başına bir kez) + okuma oturumu.
  const viewed = useRef(null);
  useEffect(() => {
    if (!p?.id || viewed.current === p.id) return;
    viewed.current = p.id;
    track(EVT.POST_VIEWED, { post_id: p.id, category: p.category, from: from ? String(from) : 'link' });
  }, [p?.id, p?.category, from]);
  const reportDepth = useJournalReadSession(p);
  // Gövdenin içerikteki konumu: body (Screen içi) + paragraflar (body içi).
  const bodyY = useRef(0);
  const parasY = useRef(0);
  const parasH = useRef(0);
  const depthAt = (scrollY, viewportH) => {
    if (!parasH.current) return;
    const seen = scrollY + viewportH - (bodyY.current + parasY.current);
    reportDepth(Math.max(0, Math.min(100, (seen / parasH.current) * 100)));
  };

  if (!p) {
    return (
      <Screen header={<ScreenHeader title="Serenity Journal" />}>
        <EmptyState icon="file-text" title={t('Yazı bulunamadı')} body={t('Bu yazı yayından kaldırılmış olabilir.')} action={t('Ana sayfaya dön')} onAction={() => router.replace('/')} />
      </Screen>
    );
  }

  const related = relatedPosts(posts, p, 2);
  const readW = Math.min(isTablet ? READ_WIDTH : width - 40, READ_WIDTH);
  // telefonda kapak ekran kenarına taşar; tablette okuma sütununa oturur
  const heroH = isTablet ? 420 : Math.round(Math.min(width * 1.05, 480));
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {!isTablet ? <ScreenStatusBar style="light" /> : null}
      <Screen
        topInset={false}
        contentStyle={isTablet ? { paddingTop: insets.top + space.huge } : null}
        keyboard
        onScroll={(e) => depthAt(e.nativeEvent.contentOffset.y, e.nativeEvent.layoutMeasurement.height)}
      >
        <Photo
          source={imageSource(p)}
          accessibilityLabel={t('Kapak fotoğrafı: {title}', { title: p.title })}
          style={[isTablet ? styles.heroTablet : styles.hero, { height: heroH }]}
        >
          {!isTablet ? <Scrim position="top" /> : null}
        </Photo>

        <View style={[styles.body, !isTablet && styles.sheet]} onLayout={(e) => (bodyY.current = e.nativeEvent.layout.y)}>
          <View style={styles.meta}>
            <T v="overline" style={{ color: colors.accentText }}>{p.category}</T>
            <View style={styles.metaDot} />
            <Icon name="clock" size={13} color={colors.textSecondary} />
            <T v="caption">{t('{n} dk okuma', { n: p.minutes })}</T>
          </View>
          <T v="largeTitle" accessibilityRole="header" style={styles.title}>{p.title}</T>
          <T v="body" style={styles.lede}>{p.excerpt}</T>

          <View style={styles.byline} accessible accessibilityLabel={`${t('Yazan: {author}', { author: p.author })}${p.role ? `, ${p.role}` : ''}. ${p.date || ''}`}>
            <Avatar name={p.author} size={40} />
            <View style={{ flex: 1 }}>
              <T v="subhead" style={{ color: colors.textStrong }}>{p.author}</T>
              <T v="caption">{[p.role, p.date].filter(Boolean).join(' · ')}</T>
            </View>
          </View>

          <View
            onLayout={(e) => {
              parasY.current = e.nativeEvent.layout.y;
              parasH.current = e.nativeEvent.layout.height;
              depthAt(0, winH); // kısa yazı ilk ekranda bitiyorsa
            }}
          >
            {(p.paragraphs || []).map((b, i) => (
              <Block key={i} b={b} width={readW} />
            ))}
          </View>

          <View style={styles.signoff} accessible accessibilityLabel={`${business.name}. ${business.slogan}`}>
            <LaurelSprig size={26} color={colors.sage} />
            <Wordmark size="xs" align="center" />
            <T v="caption" style={{ textAlign: 'center' }}>{business.slogan}</T>
          </View>

          {/* Yazı sonu soru + yorumlar */}
          <View style={styles.comments}>
            <Comments postId={p.id} question={p.question?.trim() || DEFAULT_QUESTION} />
          </View>

          {related.length ? <T v="overline" accessibilityRole="header" style={styles.moreTitle}>{t("Journal'dan")}</T> : null}
          {related.map((r) => (
            <Related key={r.id} p={r} />
          ))}
        </View>
      </Screen>

      <View style={[styles.float, { top: insets.top + space.xs }]} pointerEvents="box-none">
        <IconButton name="chevron-left" label={t('Geri')} variant="glass" iconSize={24} onPress={back} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { marginHorizontal: -layout.gutter, marginTop: -space.xs },
  heroTablet: { width: '100%', maxWidth: READ_WIDTH + 80, alignSelf: 'center', borderRadius: radius.xl },
  sheet: { marginTop: -space.xl, marginHorizontal: -layout.gutter, paddingHorizontal: layout.gutter, paddingTop: space.xl, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, backgroundColor: colors.bg },
  body: { width: '100%', maxWidth: READ_WIDTH, alignSelf: 'center', paddingTop: space.xl },
  meta: { flexDirection: 'row', alignItems: 'center', gap: space.xxs },
  metaDot: { width: 3, height: 3, borderRadius: 2, backgroundColor: colors.textTertiary, marginHorizontal: space.xxs },
  title: { marginTop: space.xs },
  lede: { marginTop: space.sm, color: colors.textSecondary, fontSize: 18, lineHeight: 27 },
  byline: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.xl, marginBottom: space.xs, paddingVertical: space.md, borderTopWidth: SEP, borderBottomWidth: SEP, borderColor: colors.hairline },
  p: { marginTop: space.lg },
  h: { marginTop: space.xxl, color: colors.textStrong, fontSize: 19, lineHeight: 26 },
  quote: { marginTop: space.xl, marginBottom: space.xs, paddingLeft: space.lg, borderLeftWidth: 3, borderLeftColor: colors.accent },
  bold: { fontFamily: fonts.bold, color: colors.textStrong },
  list: { marginTop: space.md, gap: space.xs },
  li: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  bullet: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent, marginTop: 12 },
  img: { marginTop: space.lg, alignSelf: 'center', maxWidth: '100%', borderRadius: radius.lg, backgroundColor: colors.surfaceOat },
  comments: { marginTop: space.huge, paddingTop: space.xl, borderTopWidth: SEP, borderTopColor: colors.hairline },
  signoff: { alignItems: 'center', gap: space.xs, marginTop: space.huge },
  moreTitle: { marginTop: space.huge, marginBottom: space.xs },
  related: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, minHeight: 88, borderTopWidth: SEP, borderTopColor: colors.hairline },
  relatedThumb: { width: 84, height: 72 },
  float: { position: 'absolute', left: space.sm },
});
