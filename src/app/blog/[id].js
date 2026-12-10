// Serenity Journal yazısı: tam genişlik kapak fotoğrafı, editoryal tipografi,
// okunabilir satır genişliği, alıntı ve ilgili yazılar. Gradient yalnızca
// kapak üstündeki yüzen düğmenin okunurluğu için (Scrim).
import { StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, layout, radius, space } from '../../theme';
import { imageSource } from '../../lib/images';
import { useCatalog } from '../../state/catalog';
import { Avatar, EmptyState, Icon, IconButton, LaurelSprig, Photo, PressableScale, Screen, ScreenHeader, Scrim, T, Wordmark, useResponsive } from '../../components/ui';

const READ_WIDTH = 600;
const SEP = StyleSheet.hairlineWidth * 2;

function Block({ b }) {
  if (typeof b === 'string') return <T v="article" style={styles.p}>{b}</T>;
  if (b.h) return <T v="headline" accessibilityRole="header" style={styles.h}>{b.h}</T>;
  if (b.quote)
    return (
      <View style={styles.quote} accessible accessibilityLabel={`Alıntı: ${b.quote}`}>
        <T v="quote">“{b.quote}”</T>
      </View>
    );
  return null;
}

function Related({ p }) {
  return (
    <PressableScale
      onPress={() => router.replace(`/blog/${p.id}`)}
      scaleTo={0.99}
      hapticKind="select"
      accessibilityLabel={`${p.category}. ${p.title}. ${p.minutes} dakikalık okuma.`}
      accessibilityHint="Yazıyı açar"
      style={styles.related}
    >
      <Photo source={imageSource(p)} rounded="sm" style={styles.relatedThumb} />
      <View style={{ flex: 1 }}>
        <T v="overline" style={{ color: colors.accentText }}>{p.category}</T>
        <T v="callout" numberOfLines={2} style={{ fontFamily: fonts.semibold, color: colors.textStrong, marginTop: 2 }}>{p.title}</T>
        <T v="caption" style={{ marginTop: 2 }}>{p.minutes} dk okuma</T>
      </View>
    </PressableScale>
  );
}

export default function BlogPost() {
  const { id } = useLocalSearchParams();
  const insets = useSafeAreaInsets();
  const { isTablet, width } = useResponsive();
  const { posts, business } = useCatalog();
  const p = posts.find((x) => x.id === id);

  if (!p) {
    return (
      <Screen header={<ScreenHeader title="Serenity Journal" />}>
        <EmptyState icon="file-text" title="Yazı bulunamadı" body="Bu yazı yayından kaldırılmış olabilir." action="Ana sayfaya dön" onAction={() => router.replace('/')} />
      </Screen>
    );
  }

  const others = posts.filter((x) => x.id !== p.id);
  const related = others.slice(0, 2);
  // telefonda kapak ekran kenarına taşar; tablette okuma sütununa oturur
  const heroH = isTablet ? 420 : Math.round(Math.min(width * 1.05, 480));
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {!isTablet ? <StatusBar style="light" /> : null}
      <Screen topInset={false} contentStyle={isTablet ? { paddingTop: insets.top + space.huge } : null}>
        <Photo
          source={imageSource(p)}
          accessibilityLabel={`Kapak fotoğrafı: ${p.title}`}
          style={[isTablet ? styles.heroTablet : styles.hero, { height: heroH }]}
        >
          {!isTablet ? <Scrim position="top" /> : null}
        </Photo>

        <View style={[styles.body, !isTablet && styles.sheet]}>
          <View style={styles.meta}>
            <T v="overline" style={{ color: colors.accentText }}>{p.category}</T>
            <View style={styles.metaDot} />
            <Icon name="clock" size={13} color={colors.textSecondary} />
            <T v="caption">{p.minutes} dk okuma</T>
          </View>
          <T v="largeTitle" accessibilityRole="header" style={styles.title}>{p.title}</T>
          <T v="body" style={styles.lede}>{p.excerpt}</T>

          <View style={styles.byline} accessible accessibilityLabel={`Yazan: ${p.author}${p.role ? `, ${p.role}` : ''}. ${p.date || ''}`}>
            <Avatar name={p.author} size={40} />
            <View style={{ flex: 1 }}>
              <T v="subhead" style={{ color: colors.textStrong }}>{p.author}</T>
              <T v="caption">{[p.role, p.date].filter(Boolean).join(' · ')}</T>
            </View>
          </View>

          {(p.paragraphs || []).map((b, i) => (
            <Block key={i} b={b} />
          ))}

          <View style={styles.signoff} accessible accessibilityLabel={`${business.name}. ${business.slogan}`}>
            <LaurelSprig size={26} color={colors.sage} />
            <Wordmark size="xs" align="center" />
            <T v="caption" style={{ textAlign: 'center' }}>{business.slogan}</T>
          </View>

          {related.length ? <T v="overline" accessibilityRole="header" style={styles.moreTitle}>Journal'dan</T> : null}
          {related.map((r) => (
            <Related key={r.id} p={r} />
          ))}
        </View>
      </Screen>

      <View style={[styles.float, { top: insets.top + space.xs }]} pointerEvents="box-none">
        <IconButton name="chevron-left" label="Geri" variant="glass" iconSize={24} onPress={back} />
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
  signoff: { alignItems: 'center', gap: space.xs, marginTop: space.huge },
  moreTitle: { marginTop: space.huge, marginBottom: space.xs },
  related: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, minHeight: 88, borderTopWidth: SEP, borderTopColor: colors.hairline },
  relatedThumb: { width: 84, height: 72 },
  float: { position: 'absolute', left: space.sm },
});
