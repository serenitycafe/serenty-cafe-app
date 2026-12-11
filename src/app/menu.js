// Menü: gerçek bir kafe menüsü gibi okunur — arama, kategori filtresi ve
// kategoriye göre gruplanmış ürün/fiyat listesi. Tablette iki sütun.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Image, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { colors, fonts, layout, motion, radius, space } from '../theme';
import { useCatalog, useCatalogReady } from '../state/catalog';
import { useLoyaltyItem } from '../lib/loyaltyItem';
import { Chip, EmptyState, Icon, IconButton, PressableScale, Screen, ScreenHeader, Skeleton, SkeletonGroup, Sticky, T, Tag, TextField, useResponsive } from '../components/ui';
import ProductImage from '../components/ProductImage';
import { LOCALE, t, tp } from '../i18n';

const THUMB = 72;
const LOGO = require('../../assets/images/logo.jpg');
const SEP = StyleSheet.hairlineWidth * 2;
const ND = Platform.OS !== 'web';

// Türkçe karakterlerden bağımsız arama: "cay" → "Çay", "kahvalti" → "Kahvaltı"
const norm = (s) =>
  s
    .toLocaleLowerCase('tr')
    .replace(/ı/g, 'i')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

const tl = (n) => `₺${Number(n).toLocaleString(LOCALE, { maximumFractionDigits: 2 })}`;

function ProductRow({ p }) {
  return (
    <PressableScale
      onPress={() => router.push(`/product/${p.id}`)}
      scaleTo={1}
      hapticKind="select"
      accessibilityLabel={`${t('{name}, {price} lira', { name: p.name, price: p.price })}${p.available === false ? t(', şu an yok') : p.popular ? t(', sevilen') : ''}. ${p.desc}`}
      accessibilityHint={t('Ürün ayrıntılarını açar')}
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
          {p.available === false ? <Tag label={t('Şu an yok')} /> : p.popular ? <Tag label={t('Sevilen')} /> : null}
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
        {showCount ? <T v="caption">{tp(items.length, '{n} ürün', '{n} item', '{n} items')}</T> : null}
      </View>
      <Grid items={items} cols={cols} render={(p) => <ProductRow p={p} />} />
    </View>
  );
}

/** İlk yüklemede menü: iki kategori, ürün satırları aynı ölçülerde. */
function MenuSkeleton() {
  return (
    <SkeletonGroup>
      {[4, 3].map((n, si) => (
        <View key={si} style={styles.section}>
          <View style={[styles.sectionHead, { justifyContent: 'space-between', alignItems: 'center' }]}>
            <Skeleton width={150} height={20} />
            <Skeleton width={48} height={12} />
          </View>
          <View style={styles.group}>
            {Array.from({ length: n }, (_, i) => (
              <View key={i}>
                {i ? <View style={styles.sep} /> : null}
                <View style={styles.row}>
                  <Skeleton width={THUMB} height={THUMB} radius={radius.md} />
                  <View style={[styles.rowText, { gap: 8 }]}>
                    <Skeleton width="62%" height={15} />
                    <Skeleton width="85%" height={12} />
                  </View>
                  <Skeleton width={46} height={15} />
                </View>
              </View>
            ))}
          </View>
        </View>
      ))}
    </SkeletonGroup>
  );
}

export default function Menu() {
  const item = useLoyaltyItem();
  const { isTablet } = useResponsive();
  const { categories, products, business } = useCatalog();
  const ready = useCatalogReady();
  const [cat, setCat] = useState('all');
  const [q, setQ] = useState('');
  const cols = isTablet ? 2 : 1;

  const sections = useMemo(() => {
    const qn = norm(q.trim());
    const list = products.filter((p) => (cat === 'all' || p.cat === cat) && (!qn || norm(`${p.name} ${p.desc}`).includes(qn)));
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
    <Screen
      keyboard
      contentStyle={isTablet ? styles.wide : null}
      header={<ScreenHeader title={t('Menü')} />}
      kicker={`${business.name} · ${business.region?.split(",")[0] || "Harbiye"}`}
      title={t('Menü')}
      lead={t('Her gün taze demlenir, taze pişer.')}
      titleRight={<Image source={LOGO} style={styles.logo} accessibilityLabel={t('Serenity Cafe logosu')} accessibilityIgnoresInvertColors />}
    >

      <TextField
        icon="search"
        value={q}
        onChangeText={setQ}
        placeholder={t('Kahve, tatlı, kahvaltı ara')}
        accessibilityLabel={t('Menüde ara')}
        returnKeyType="search"
        autoCorrect={false}
        autoCapitalize="none"
        right={q ? <IconButton name="circle-x" label={t('Aramayı temizle')} iconSize={18} color={colors.textTertiary} onPress={() => setQ('')} style={{ marginRight: -space.sm }} /> : null}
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

      {!ready ? (
        <MenuSkeleton />
      ) : total === 0 ? (
        <EmptyState
          icon="search"
          title={t('Sonuç bulunamadı')}
          body={q.trim() ? (cat === 'all' ? t('“{q}” için menüde bir ürün yok. Farklı bir kelime dene.', { q: q.trim() }) : t('“{q}” için {cat} içinde bir ürün yok. Farklı bir kelime dene.', { q: q.trim(), cat: activeCat?.name || t('bu kategori') })) : t('Bu kategoride şu an ürün yok.')}
          action={q ? t('Aramayı temizle') : undefined}
          onAction={() => setQ('')}
        />
      ) : (
        <Animated.View style={{ opacity: fade }}>
          {q.trim() ? (
            <T v="footnote" accessibilityLiveRegion="polite" style={styles.resultCount}>
              {tp(total, '{n} sonuç', '{n} result', '{n} results')}
            </T>
          ) : null}
          {sections.map((s) => (
            <Section key={s.id} title={s.name} items={s.items} cols={cols} showCount={!q.trim()} />
          ))}
          <View style={styles.note}>
            <Icon name="leaf" size={16} color={colors.textTertiary} />
            <T v="footnote" style={{ flex: 1 }}>
              {t("Fiyatlara KDV dahildir. Her {name} siparişinde kasadaki QR'ı okut, kartına 1 yaprak eklensin.", { name: item.name })}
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
