// Kampanya detayı: editoryal düzen — üst etiket, başlık, tek bir öne çıkan
// rakam, açıklama, adımlar ve koşullar. Gradient yok, tek vurgu.
import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { colors, elevation, fonts, radius, space } from '../../theme';
import { imageSource } from '../../lib/images';
import { useCatalog, useCatalogReady } from '../../state/catalog';
import { Button, EmptyState, Icon, IconBadge, ListGroup, ListRow, Photo, Screen, ScreenHeader, SectionHeader, SkeletonDetail, T, useResponsive } from '../../components/ui';
import { t } from '../../i18n';

const SEP = 2 * StyleSheet.hairlineWidth;

// Kampanya metinleri panelden yönetilir (campaigns: eyebrow, title, text, detail, badge, görsel).
// İndirim kasada uygulanır; uygulama yalnız bilgilendirir ve yaprak için QR okutmayı hatırlatır.
const STEPS = [t('Ödeme sırasında kasada kampanyayı belirt'), t('İndirim kasada uygulanır'), t("Kasadaki QR'ı okut, kartına yaprağın eklensin")];

export default function Campaign() {
  const { id } = useLocalSearchParams();
  const { isTablet } = useResponsive();
  const { campaigns, business } = useCatalog();
  const c = campaigns.find((x) => x.id === id);
  const ready = useCatalogReady();

  if (!c) {
    return (
      <Screen header={<ScreenHeader title={t('Kampanya')} />}>
        {!ready ? (
          <SkeletonDetail imageHeight={220} />
        ) : (
          <EmptyState icon="ticket" title={t('Kampanya sona erdi')} body={t('Bu kampanya artık geçerli değil. Güncel fırsatlar ana sayfada.')} action={t('Ana sayfaya dön')} onAction={() => router.replace('/')} />
        )}
      </Screen>
    );
  }
  const img = imageSource(c);
  const info = { figure: c.badge || null, figureLabel: c.text, when: c.eyebrow || t('Kampanya süresince'), steps: STEPS };

  return (
    <Screen
      header={<ScreenHeader title={t('Kampanya')} />}
      footer={<Button title={t("Kasadaki QR'ı okut")} icon="scan-qr-code" onPress={() => router.push('/scan')} accessibilityHint={t("Kamerayı açar; kasadaki QR'ı okutunca kartına yaprak eklenir")} />}
    >
      <View style={styles.top}>
        {img ? (
          <Photo source={img} ratio={isTablet ? 2 : 1.45} rounded="xl" style={elevation.soft} accessibilityLabel={t('{title} kampanya görseli', { title: c.title })}>
            {c.personal ? (
              <View style={styles.personal}>
                <Icon name="sparkle" size={12} color={colors.forest} strokeWidth={2} />
                <T v="caption" style={{ color: colors.forest, fontFamily: fonts.bold }}>{t('Sana özel')}</T>
              </View>
            ) : null}
          </Photo>
        ) : (
          <IconBadge name={c.icon || 'ticket-percent'} size={48} radiusV={radius.md} />
        )}
        <T v="overline" style={{ marginTop: space.lg }}>
          {c.eyebrow}
        </T>
        <T v="largeTitle" accessibilityRole="header" style={{ marginTop: space.xxs }}>
          {c.title}
        </T>
        {info.figure ? null : (
          <T v="body" style={styles.lede}>
            {c.text}
          </T>
        )}
      </View>

      {info.figure ? (
        <View style={styles.figure} accessible accessibilityLabel={`${info.figure}, ${info.figureLabel}`}>
          <T v="display" style={styles.figureText}>
            {info.figure}
          </T>
          <T v="subhead" style={styles.figureLabel}>
            {info.figureLabel}
          </T>
        </View>
      ) : null}

      <T v="body" style={styles.detail}>
        {c.detail || c.text}
      </T>

      <SectionHeader title={t('Nasıl yararlanırım?')} style={{ marginTop: space.xxl }} />
      <View accessibilityRole="list">
        {info.steps.map((s, i) => (
          <View key={s} style={[styles.step, i > 0 && styles.stepBorder]} accessible accessibilityLabel={t('Adım {n}: {step}', { n: i + 1, step: s })}>
            <View style={styles.stepNum}>
              <T v="subhead" style={{ color: colors.primary }}>
                {i + 1}
              </T>
            </View>
            <T v="callout" style={{ flex: 1 }}>
              {s}
            </T>
          </View>
        ))}
      </View>

      <ListGroup tint="coffee" title={t('Koşullar')} style={{ marginTop: space.xxl }} footer={t('Kampanyalar diğer indirimlerle birleştirilemez. Serenity Cafe kampanya koşullarını değiştirme hakkını saklı tutar.')}>
        <ListRow icon="clock" title={t('Geçerlilik')} subtitle={info.when} />
        <ListRow icon="map-pin" title={t('Şube')} subtitle={business.region} />
        <ListRow icon="id-card" title={t('Gerekli')} subtitle={t('Uygulamadaki Huzur Kartın')} />
      </ListGroup>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { paddingTop: space.xs },
  personal: { position: 'absolute', top: space.md, left: space.md, flexDirection: 'row', alignItems: 'center', gap: 4, height: 26, paddingHorizontal: space.sm, borderRadius: radius.pill, backgroundColor: colors.cream },
  lede: { marginTop: space.xs, color: colors.textSecondary, fontSize: 17, lineHeight: 26 },
  figure: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.xl, paddingVertical: space.md, borderTopWidth: SEP, borderBottomWidth: SEP, borderColor: colors.hairline },
  // Playfair eski stil rakam kullanır; büyük rakam Manrope ile daha net okunur
  figureText: { fontFamily: fonts.bold, color: colors.primary, letterSpacing: -0.8 },
  figureLabel: { flex: 1, color: colors.textStrong, fontFamily: fonts.semibold },
  detail: { marginTop: space.xl },
  step: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 56, paddingVertical: space.xs },
  stepBorder: { borderTopWidth: SEP, borderTopColor: colors.hairline },
  stepNum: { width: 32, height: 32, borderRadius: radius.pill, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
});
