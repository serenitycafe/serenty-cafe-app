// Ürün detayı (modal). Uygulama sipariş almaz: "Kasada sipariş ver" kasaya ne
// söyleneceğini özetler ve kartı göstermeye yönlendirir.
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, StyleSheet, View } from 'react-native';
import ScreenStatusBar from '../../components/ScreenStatusBar';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, elevation, fonts, layout, motion, radius, space } from '../../theme';
import { imageSource } from '../../lib/images';
import { toggleFavorite, useApp } from '../../state/AppState';
import { useCatalog } from '../../state/catalog';
import { Button, EmptyState, Icon, IconButton, Photo, PressableScale, Screen, ScreenHeader, Scrim, SegmentedControl, T, haptic, useResponsive } from '../../components/ui';
import ProductArt from '../../components/ProductArt';
import ProductImage from '../../components/ProductImage';

const ND = Platform.OS !== 'web';
const SEP = StyleSheet.hairlineWidth * 2;
const tl = (n) => `₺${Number(n).toLocaleString('tr-TR', { maximumFractionDigits: 2 })}`;

// Boy seçenekleri. Menü fiyatı orta boy içindir; boy farkı kasada uygulanır (uygulama fiyat uydurmaz).
const SIZES = [
  { value: 's', label: 'Küçük', ml: 236 },
  { value: 'm', label: 'Orta', ml: 354 },
  { value: 'l', label: 'Büyük', ml: 473 },
];
// Türk kahvesi için boy yerine şeker tercihi
const SUGAR = [
  { value: 'sade', label: 'Sade', phrase: 'sade' },
  { value: 'orta', label: 'Orta', phrase: 'orta şekerli' },
  { value: 'sekerli', label: 'Şekerli', phrase: 'şekerli' },
];

function optionKind(p) {
  if (p.art === 'turkish') return 'sugar';
  if (p.cat === 'hot' || p.cat === 'cold') return 'size';
  return null;
}

function Fact({ label, value, icon }) {
  return (
    <View style={styles.fact} accessible accessibilityLabel={`${label}: ${value}`}>
      <T v="overline">{label}</T>
      <View style={styles.factValue}>
        {icon ? <Icon name={icon} size={14} color={colors.primary} strokeWidth={2} /> : null}
        <T v="subhead" numberOfLines={2} style={{ color: colors.textStrong, flexShrink: 1 }}>
          {value}
        </T>
      </View>
    </View>
  );
}

// Favori: dolu/boş kalp, kısa "pıt" ölçeği ve haptik — durum değişimini anlatan tek hareket
function FavoriteButton({ id, name }) {
  const { favorites } = useApp();
  const on = favorites.includes(id);
  const pop = useRef(new Animated.Value(1)).current;
  const toggle = () => {
    haptic(on ? 'select' : 'success');
    toggleFavorite(id);
    pop.setValue(0.7);
    Animated.spring(pop, { toValue: 1, useNativeDriver: ND, speed: 18, bounciness: 14 }).start();
    AccessibilityInfo.announceForAccessibility?.(on ? `${name} favorilerden çıkarıldı` : `${name} favorilere eklendi`);
  };
  return (
    <PressableScale
      onPress={toggle}
      hapticKind={null}
      accessibilityLabel={on ? 'Favorilerden çıkar' : 'Favorilere ekle'}
      accessibilityState={{ selected: on }}
      style={[styles.fav, elevation.soft]}
    >
      <Animated.View style={{ transform: [{ scale: pop }] }}>
        <Icon name="heart" size={22} color={on ? colors.danger : colors.textStrong} fill={on ? colors.danger : 'none'} strokeWidth={on ? 1.5 : 1.75} />
      </Animated.View>
    </PressableScale>
  );
}

function ProductDetail({ p }) {
  const { isTablet, width, contentWidth } = useResponsive();
  const simW = Math.floor((contentWidth - space.sm * 2) / 3);
  const insets = useSafeAreaInsets();
  const { categories, products } = useCatalog();
  const photoSrc = imageSource({ image: p.image ?? p.id, imageUrl: p.imageUrl });
  const hasPhoto = !!photoSrc;
  const available = p.available !== false;
  const heroH = isTablet ? 440 : Math.round(Math.min(width * 1.0, 460));
  const kind = optionKind(p);
  const [size, setSize] = useState('m');
  const [sugar, setSugar] = useState('orta');
  const [confirmed, setConfirmed] = useState(false);
  const category = categories.find((c) => c.id === p.cat);
  const similar = products.filter((x) => x.cat === p.cat && x.id !== p.id && x.available !== false).slice(0, 3);
  const isDrink = ['hot', 'cold', 'tea'].includes(p.cat);

  const s = SIZES.find((x) => x.value === size);
  const price = p.price;
  const phrase =
    kind === 'size' ? `${s.label} boy ${p.name}` : kind === 'sugar' ? `${p.name}, ${SUGAR.find((x) => x.value === sugar).phrase}` : p.name;

  // Seçim değişirse onay kartı eski kalmasın
  useEffect(() => setConfirmed(false), [size, sugar]);

  // Onay durumu kısa bir yükselme + belirme ile gelir
  const reveal = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    reveal.setValue(0);
    Animated.timing(reveal, { toValue: 1, duration: motion.base, useNativeDriver: ND }).start();
  }, [confirmed, reveal]);
  const revealStyle = {
    opacity: reveal,
    transform: [{ translateY: reveal.interpolate({ inputRange: [0, 1], outputRange: [space.xs, 0] }) }],
  };

  const footer = (
    <Animated.View style={revealStyle}>
      {confirmed ? (
        <View accessibilityLiveRegion="polite">
          <View style={styles.confirm} accessible accessibilityLabel={`Kasaya söyle: ${phrase}, ${price} lira`}>
            <View style={styles.confirmIcon}>
              <Icon name="check" size={18} color={colors.textOnPrimary} strokeWidth={2.25} />
            </View>
            <View style={{ flex: 1 }}>
              <T v="caption">Kasaya söyle</T>
              <T v="callout" style={{ fontFamily: fonts.semibold, color: colors.textStrong }}>
                {phrase}
              </T>
            </View>
            <T v="subhead" style={styles.price}>
              {tl(price)}
            </T>
          </View>
          <View style={styles.footRow}>
            <Button title="Tamam" variant="secondary" onPress={() => setConfirmed(false)} style={{ flex: 1 }} />
            <Button title="QR okut" icon="scan-qr-code" onPress={() => router.push('/scan')} style={{ flex: 2 }} accessibilityHint="Kamerayı açar; kasadaki QR'ı okutunca kartına yaprak eklenir" />
          </View>
        </View>
      ) : !available ? (
        <View style={styles.info} accessibilityLiveRegion="polite">
          <Icon name="info" size={18} color={colors.textSecondary} />
          <T v="footnote" style={{ flex: 1 }}>Bu ürün şu an servis edilmiyor. Kasadan güncel durumu sorabilirsin.</T>
        </View>
      ) : (
        <View style={styles.footRow}>
          <View style={styles.total} accessible accessibilityLabel={`Toplam ${price} lira`}>
            <T v="caption">Toplam</T>
            <T v="headline" style={{ color: colors.textStrong, fontVariant: ['tabular-nums'] }}>
              {tl(price)}
            </T>
          </View>
          <Button
            title="Kasada sipariş ver"
            icon="store"
            onPress={() => {
              haptic('success');
              setConfirmed(true);
            }}
            accessibilityHint="Sipariş kasada alınır; kasaya ne söyleyeceğini gösterir"
            style={{ flex: 1 }}
          />
        </View>
      )}
    </Animated.View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {/* iOS'ta sayfa kartı: kartın üstünde koyu arka plan görünür → açık simgeler. Android tam ekran: fotoğraf varsa açık. */}
      {Platform.OS === 'ios' || (!isTablet && hasPhoto) ? <ScreenStatusBar style="light" /> : null}
      <Screen topInset={false} footer={footer} contentStyle={isTablet ? { paddingTop: insets.top + space.huge } : null}>
      {/* Telefonda kapak fotoğrafı ekran kenarına taşar, içerik üstüne krem bir yaprak gibi biner */}
      <View style={[isTablet ? styles.heroTablet : styles.hero, { height: heroH }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {hasPhoto ? (
          <Photo source={photoSrc} style={StyleSheet.absoluteFill}>
            {!isTablet ? <Scrim position="top" /> : null}
          </Photo>
        ) : (
          <View style={styles.artFallback}>
            <ProductArt type={p.art} tint={p.tint} size={isTablet ? 280 : 210} bg="transparent" round={false} />
          </View>
        )}
      </View>

      <View style={[styles.titleBlock, !isTablet && styles.sheet]}>
        <T v="overline">{available ? category?.name : `${category?.name || ''} · Şu an yok`}</T>
        <View style={styles.titleRow}>
          <T v="title" accessibilityRole="header" style={{ flex: 1 }}>
            {p.name}
          </T>
          <T v="headline" style={styles.headPrice}>
            {tl(price)}
          </T>
        </View>
        <T v="body" style={{ color: colors.textSecondary, marginTop: space.xs }}>
          {p.desc}
        </T>
      </View>

      <View style={styles.facts}>
        {p.kcal != null ? (
          <>
            <Fact label="Enerji" value={`${p.kcal} kcal`} />
            <View style={styles.vline} />
          </>
        ) : null}
        <Fact label="Kategori" value={category?.name || '—'} />
        {isDrink ? (
          <>
            <View style={styles.vline} />
            <Fact label="Sadakat" value="+1 yaprak" icon="leaf" />
          </>
        ) : null}
      </View>

      {kind === 'size' ? (
        <View style={styles.block}>
          <View style={styles.blockHead}>
            <T v="headline" accessibilityRole="header" style={{ color: colors.textStrong, flex: 1 }}>
              Boy
            </T>
            <T v="footnote">{s.ml} ml · fiyat orta boy içindir</T>
          </View>
          <SegmentedControl options={SIZES.map((x) => ({ value: x.value, label: x.label }))} value={size} onChange={setSize} />
        </View>
      ) : kind === 'sugar' ? (
        <View style={styles.block}>
          <View style={styles.blockHead}>
            <T v="headline" accessibilityRole="header" style={{ color: colors.textStrong, flex: 1 }}>
              Şeker
            </T>
            <T v="footnote">Közde, tek fincan</T>
          </View>
          <SegmentedControl options={SUGAR} value={sugar} onChange={setSugar} />
        </View>
      ) : null}

      <View style={styles.info}>
        <Icon name="info" size={18} color={colors.textSecondary} />
        <T v="footnote" style={{ flex: 1 }}>
          Sipariş ve ödeme kasada alınır. Kasadaki QR'ı okutmayı unutma{isDrink ? ', kartına 1 yaprak eklensin.' : '.'}
        </T>
      </View>

      {similar.length ? (
        <View style={styles.block}>
          <T v="headline" accessibilityRole="header" style={{ color: colors.textStrong, marginBottom: space.sm }}>
            Bunları da sevebilirsin
          </T>
          <View style={styles.simRow}>
            {similar.map((x) => (
              <PressableScale
                key={x.id}
                onPress={() => router.replace(`/product/${x.id}`)}
                scaleTo={0.97}
                hapticKind="select"
                accessibilityLabel={`${x.name}, ${x.price} lira`}
                accessibilityHint="Bu ürünün ayrıntılarını açar"
                containerStyle={{ width: simW }}
              >
                <View style={styles.simThumb} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  <ProductImage product={x} size={96} />
                </View>
                <T v="subhead" numberOfLines={2} style={{ color: colors.textStrong, marginTop: space.xs }}>
                  {x.name}
                </T>
                <T v="footnote" style={styles.price}>
                  {tl(x.price)}
                </T>
              </PressableScale>
            ))}
          </View>
        </View>
      ) : null}
      </Screen>

      <View style={[styles.float, { top: insets.top + space.xs }]} pointerEvents="box-none">
        <IconButton name="x" label="Kapat" variant="glass" iconSize={22} onPress={() => (router.canGoBack() ? router.back() : router.replace('/menu'))} />
        <FavoriteButton id={p.id} name={p.name} />
      </View>
    </View>
  );
}

export default function Product() {
  const { id } = useLocalSearchParams();
  const { products } = useCatalog();
  const p = products.find((x) => x.id === id);
  if (!p) {
    return (
      <Screen header={<ScreenHeader close sheet />}>
        {Platform.OS === 'ios' ? <ScreenStatusBar style="light" /> : null}
        <EmptyState icon="coffee" title="Ürün bulunamadı" body="Bu ürün menüden kaldırılmış olabilir." action="Menüye dön" onAction={() => router.replace('/menu')} />
      </Screen>
    );
  }
  // id değişince (benzer ürüne geçiş) seçimler sıfırlansın
  return <ProductDetail key={p.id} p={p} />;
}

const styles = StyleSheet.create({
  hero: { marginHorizontal: -layout.gutter, marginTop: -space.xs, backgroundColor: colors.surfaceOat, overflow: 'hidden' },
  heroTablet: { borderRadius: radius.xl, backgroundColor: colors.surfaceOat, overflow: 'hidden' },
  artFallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  sheet: { marginTop: -space.xl, marginHorizontal: -layout.gutter, paddingHorizontal: layout.gutter, paddingTop: space.xl, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, backgroundColor: colors.bg },
  float: { position: 'absolute', left: space.sm, right: space.sm, flexDirection: 'row', justifyContent: 'space-between' },
  fav: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(247,243,234,0.94)', alignItems: 'center', justifyContent: 'center' },
  titleBlock: { marginTop: space.xl },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm, marginTop: space.xxs },
  headPrice: { color: colors.primary, fontVariant: ['tabular-nums'] },
  facts: { flexDirection: 'row', marginTop: space.xl, borderTopWidth: SEP, borderBottomWidth: SEP, borderColor: colors.hairline, paddingVertical: space.sm },
  fact: { flex: 1, paddingHorizontal: space.sm, gap: space.xxs },
  factValue: { flexDirection: 'row', alignItems: 'center', gap: space.xxs },
  vline: { width: SEP, backgroundColor: colors.hairline },
  block: { marginTop: space.xxl },
  blockHead: { flexDirection: 'row', alignItems: 'baseline', marginBottom: space.sm },
  info: { flexDirection: 'row', gap: space.xs, marginTop: space.xl, padding: space.md, borderRadius: radius.md, backgroundColor: colors.surfaceMuted },
  simRow: { flexDirection: 'row', gap: space.sm },
  simThumb: { aspectRatio: 1, borderRadius: radius.lg, backgroundColor: colors.surfaceOat, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  price: { color: colors.primary, fontVariant: ['tabular-nums'] },
  footRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  total: { minWidth: 72 },
  confirm: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.sm, marginBottom: space.sm, borderRadius: radius.md, backgroundColor: colors.primarySoft },
  confirmIcon: { width: 32, height: 32, borderRadius: radius.pill, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
});
