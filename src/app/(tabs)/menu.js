// Menü: gerçek bir kafe menüsü gibi okunur — arama, kategori filtresi ve
// kategoriye göre gruplanmış ürün/fiyat listesi. Tablette iki sütun.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Image, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { colors, fonts, layout, motion, radius, space } from '../../theme';
import { useCatalog } from '../../state/catalog';
import { useLoyaltyItem } from '../../lib/loyaltyItem';
import { Chip, EmptyState, Icon, IconButton, PageTitle, PressableScale, Screen, Sticky, T, Tag, TextField, useResponsive } from '../../components/ui';
import ProductImage from '../../components/ProductImage';

const THUMB = 72;
const LOGO = require('../../../assets/images/logo.jpg');
const SEP = StyleSheet.hairlineWidth * 2;
const ND = Platform.OS !== 'web';

// Türkçe karakterlerden bağımsız arama: "cay" → "Çay", "kahvalti" → "Kahvaltı"
const norm = (s) =>
  s
    .toLocaleLowerCase('tr')
    .replace(/ı/g, 'i')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

const tl = (n) => `₺${Number(n).toLocaleString('tr-TR', { maximumFractionDigits: 2 })}`;

function ProductRow({ p }) {
  return (
    <PressableScale
      onPress={() => router.push(`/product/${p.id}`)}
      scaleTo={1}
      hapticKind="select"
      accessibilityLabel={`${p.name}, ${p.price} lira${p.available === false ? ', şu an yok' : p.popular ? ', sevilen' : ''}. ${p.desc}`}
      accessibilityHint="Ürün ayrıntılarını açar"
      style={[styles.row, p.available === false && styles.unavailable]}
    >
      <View style={styles.thumb} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <ProductImage product={p} size={THUMB + space.xs} />
      </View>
      <View style={styles.rowText}>
        <View style={styles.nameLine}>
          <T v="callout" numberOfLines={1} style={styles.name}>
            {p.name}
          </T>
          {p.available === false ? <Tag label="Şu an yok" /> : p.popular ? <Tag label="Sevilen" /> : null}
        </View>
        <T v="footnote" numberOfLines={1} style={{ marginTop: 2 }}>
          {p.desc}
        </T>
      </View>
      <T v="subhead" style={styles.price}>
        {tl(p.price)}
      </T>
    </PressableScale>
  );
}

// Ürünler beyaz bir liste grubunda; telefonda tek, tablette iki sütun
function Grid({ items, cols, render }) {
  return (
    <View style={styles.group}>
      <View style={styles.wrap}>
        {items.map((item, i) => (
          <View key={item.id ?? i} style={[{ width: cols === 2 ? '50%' : '100%' }, cols === 2 && i % 2 === 1 && styles.colDivider]}>
            {i >= cols ? <View style={styles.sep} /> : null}
            {render(item)}
          </View>
        ))}
      </View>
    </View>
  );
}

function Section({ title, items, cols, showCount }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <T v="headline" accessibilityRole="header" style={{ color: colors.textStrong, flex: 1 }}>
          {title}
        </T>
        {showCount ? <T v="caption">{items.length} ürün</T> : null}
      </View>
      <Grid items={items} cols={cols} render={(p) => <ProductRow p={p} />} />
    </View>
  );
}

export default function Menu() {
  const item = useLoyaltyItem();
  const { isTablet } = useResponsive();
  const { categories, products, business } = useCatalog();
  const [cat, setCat] = useState('all');
  const [q, setQ] = useState('');
  const cols = isTablet ? 2 : 1;

  const sections = useMemo(() => {
    const t = norm(q.trim());
    const list = products.filter((p) => (cat === 'all' || p.cat === cat) && (!t || norm(`${p.name} ${p.desc}`).includes(t)));
    return categories.filter((c) => c.id !== 'all')
      .map((c) => ({ ...c, items: list.filter((p) => p.cat === c.id) }))
      .filter((s) => s.items.length);
  }, [cat, q, products, categories]);
  const total = sections.reduce((n, s) => n + s.items.length, 0);

  // Kategori ya da arama değişince liste yumuşakça yenilenir (durum değişimini anlatır)
  const fade = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    fade.setValue(0.25);
    Animated.timing(fade, { toValue: 1, duration: motion.base, useNativeDriver: ND }).start();
  }, [cat, fade]);

  const activeCat = categories.find((c) => c.id === cat);
  // Seçili kategori panelden kaldırılırsa "Tümü"ne dön
  useEffect(() => {
    if (cat !== 'all' && !categories.some((c) => c.id === cat)) setCat('all');
  }, [cat, categories]);

  return (
    // Tablette iki sütunlu liste için içerik alanı genişler (telefon: standart 640)
    <Screen tabBar keyboard contentStyle={isTablet ? styles.wide : null}>
      <PageTitle
        kicker={`${business.name} · ${business.region?.split(",")[0] || "Harbiye"}`}
        title="Menü"
        subtitle="Her gün taze demlenir, taze pişer."
        right={<Image source={LOGO} style={styles.logo} accessibilityLabel="Serenity Cafe logosu" accessibilityIgnoresInvertColors />}
      />

      <TextField
        icon="search"
        value={q}
        onChangeText={setQ}
        placeholder="Kahve, tatlı, kahvaltı ara"
        accessibilityLabel="Menüde ara"
        returnKeyType="search"
        autoCorrect={false}
        autoCapitalize="none"
        right={q ? <IconButton name="circle-x" label="Aramayı temizle" iconSize={18} color={colors.textTertiary} onPress={() => setQ('')} style={{ marginRight: -space.sm }} /> : null}
      />

      {/* Kategori şeridi aşağı kaydırınca üste yapışır */}
      <Sticky line style={styles.chipsDock}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          accessibilityRole="tablist"
          style={styles.chips}
          contentContainerStyle={styles.chipsInner}
        >
          {categories.map((c) => (
            <Chip key={c.id} label={c.name} active={cat === c.id} onPress={() => setCat(c.id)} />
          ))}
        </ScrollView>
      </Sticky>

      {total === 0 ? (
        <EmptyState
          icon="search"
          title="Sonuç bulunamadı"
          body={q.trim() ? `“${q.trim()}” için ${cat === 'all' ? 'menüde' : `${activeCat?.name || 'bu kategori'} içinde`} bir ürün yok. Farklı bir kelime dene.` : 'Bu kategoride şu an ürün yok.'}
          action={q ? 'Aramayı temizle' : undefined}
          onAction={() => setQ('')}
        />
      ) : (
        <Animated.View style={{ opacity: fade }}>
          {q.trim() ? (
            <T v="footnote" accessibilityLiveRegion="polite" style={styles.resultCount}>
              {total} sonuç
            </T>
          ) : null}
          {sections.map((s) => (
            <Section key={s.id} title={s.name} items={s.items} cols={cols} showCount={!q.trim()} />
          ))}
          <View style={styles.note}>
            <Icon name="leaf" size={16} color={colors.textTertiary} />
            <T v="footnote" style={{ flex: 1 }}>
              {`Fiyatlara KDV dahildir. Her ${item.name} siparişinde kasadaki QR'ı okut, kartına 1 yaprak eklensin.`}
            </T>
          </View>
        </Animated.View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  logo: { width: 52, height: 52, borderRadius: 26 },
  wide: { maxWidth: layout.maxWidth * 1.5 + layout.gutter * 2 },
  chipsDock: { paddingTop: space.sm, paddingBottom: space.xs },
  chips: { marginHorizontal: -layout.gutter, flexGrow: 0 },
  chipsInner: { paddingHorizontal: layout.gutter, gap: space.xs, paddingVertical: space.xxs },
  resultCount: { marginTop: space.lg },
  section: { marginTop: space.xl },
  sectionHead: { flexDirection: 'row', alignItems: 'baseline', marginBottom: space.xs, paddingHorizontal: space.xxs },
  group: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, overflow: 'hidden' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap' },
  colDivider: { borderLeftWidth: SEP, borderLeftColor: colors.hairline },
  sep: { height: SEP, backgroundColor: colors.hairline, marginLeft: space.md + THUMB + space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm, minHeight: THUMB + space.sm * 2 },
  thumb: { width: THUMB, height: THUMB, borderRadius: radius.md, backgroundColor: colors.surfaceOat, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, minWidth: 0 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  name: { fontFamily: fonts.semibold, color: colors.textStrong, flexShrink: 1 },
  price: { color: colors.primary, fontVariant: ['tabular-nums'], minWidth: 44, textAlign: 'right' },
  unavailable: { opacity: 0.5 },
  note: { flexDirection: 'row', gap: space.xs, marginTop: space.xl, paddingHorizontal: space.xxs },
});
