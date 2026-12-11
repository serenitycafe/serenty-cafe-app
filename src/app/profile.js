// Profil: üstte krem üyelik kartı (avatar + ad + seviye, sağ altta sonraki seviye ve segmentli çubuk,
// sağ şeritte marka motifi) → altında iOS Ayarlar tarzı gruplu satırlar → sürüm altlığı.
// Karta dokunmak profil düzenlemeyi açar. Kart ilk karede çizilir; kullanıcı verisi gelene kadar
// dinamik alanlar iskelet gösterir (satır yükseklikleri sabit, veri gelince hiçbir şey kaymaz).
import { useMemo, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { colors, fonts } from '../theme';
import { useApp, useUserReady } from '../state/AppState';
import { useCatalog, useCatalogStore } from '../state/catalog';
import { useLevel } from '../state/level';
import { capTr, useLoyaltyItem } from '../lib/loyaltyItem';
import { Icon, IconButton, LaurelSprig, PressableScale, Screen, ScreenHeader, Skeleton } from '../components/ui';
import { isEN, LOCALE, t, tp } from '../i18n';

const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';

function open(url) {
  if (url) Linking.openURL(url).catch(() => {});
}

// --- Kart paleti (sabit: kart her temada krem kalır) -----------------------------------
const K = {
  bg: '#FBF6EE',
  border: '#EFE3D2',
  green: '#3A7428',
  greenDeep: '#24451A',
  gold: '#E8A93A',
  goldSoft: '#F6E3B4',
  ink: '#2B1A10',
  muted: '#7C6A5B',
  track: 'rgba(58,116,40,0.14)',
  bone: 'rgba(58,116,40,0.12)',
  shadow: '#3A2412',
};

// --- Ölçüler (sabit satırlar) ----------------------------------------------------------
const PAD = 22;
const GAP = 26;
const ROW_MID = 52; // avatar çapı
const ROW_BOTTOM = 58;
const CARD_H = PAD * 2 + ROW_MID + GAP + ROW_BOTTOM;
const MAX_W = 400;
const CARD_RADIUS = 22;
const SEGMENTS = 10;
const DECOR_W = 78; // sağdaki marka şeridi

const SUB_TEXT = '#6B7280';
const SECTION_TEXT = '#78716C';

/**
 * Sağ şerit — Serenity motifi: üstte altın disk üzerinde marka defne yaprağı (Wordmark'taki BrandLeaf
 * çizimi), altta karttan taşan yuvarlak tepeli yeşil şerit ve içinde krem yaprak (yaprak damgası).
 */
function BrandShapes({ width, height }) {
  const r = 30;
  const cx = width - DECOR_W / 2 + 4;
  const cy = PAD + r - 2;
  // BrandLeaf (24×24) diskin içine ölçeklenir
  const s = (r * 1.5) / 24;
  const lx = cx - 12 * s;
  const ly = cy - 12 * s;
  const barW = 34;
  const barX = width - barW - 14;
  const barTop = cy + r + 14;
  const leafS = (barW * 0.62) / 24;
  const leafX = barX + barW / 2 - 12 * leafS;
  const leafY = height - 22 - 12 * leafS;
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Circle cx={cx} cy={cy} r={r} fill={K.goldSoft} />
      <Circle cx={cx} cy={cy} r={r - 5} fill="none" stroke={K.gold} strokeWidth={1.2} strokeDasharray="2 4" />
      <G transform={`translate(${lx} ${ly}) scale(${s})`}>
        <Path d="M4 22C8.5 17 12.5 11.5 19.5 3.5" stroke={K.green} strokeWidth={1.4} strokeLinecap="round" fill="none" />
        <Path d="M19.5 3.5C12.6 3.6 9.6 8.6 11.2 14.2 16.6 13 19.8 8.9 19.5 3.5Z" fill={K.green} />
        <Path d="M8.6 17C3.9 16.4 1.8 12.6 2.6 8.9 6.6 9.6 9 12.6 8.6 17Z" fill={K.greenDeep} />
      </G>
      <Path
        d={`M ${barX} ${height} L ${barX} ${barTop + barW / 2} A ${barW / 2} ${barW / 2} 0 0 1 ${barX + barW} ${barTop + barW / 2} L ${barX + barW} ${height} Z`}
        fill={K.green}
      />
      <G transform={`translate(${leafX} ${leafY}) scale(${leafS})`}>
        <Path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14z" fill={K.bg} />
        <Path d="M5 19 13 11" stroke={K.green} strokeWidth={1.8} strokeLinecap="round" />
      </G>
    </Svg>
  );
}

/** Segmentli ilerleme çubuğu — dolu: yeşil, boş: açık yeşil. */
function SegmentBar({ width, progress, empty }) {
  const h = 6;
  const gap = 3;
  const seg = (width - gap * (SEGMENTS - 1)) / SEGMENTS;
  const filled = empty ? 0 : Math.round(progress * SEGMENTS);
  return (
    <Svg width={width} height={h}>
      {Array.from({ length: SEGMENTS }, (_, i) => (
        <Rect key={i} x={i * (seg + gap)} y={0} width={seg} height={h} rx={h / 2} fill={i < filled ? K.green : K.track} />
      ))}
    </Svg>
  );
}

const Bone = ({ width, height, radius: r = 6, style }) => <Skeleton width={width} height={height} radius={r} style={[{ backgroundColor: K.bone }, style]} />;

function MemberCard({ loading, name, tierLabel, isStudent, studentDiscount, nextLabel, progress, accessibilityLabel }) {
  // Kart genişliği ölçülür: SVG şekilleri ve çubuk gerçek genişliğe göre çizilir.
  const [width, setWidth] = useState(0);
  const innerW = Math.max(0, width - PAD - DECOR_W);
  const barW = Math.round(innerW * 0.52);
  const initial = String(name || '').trim().charAt(0).toLocaleUpperCase(LOCALE);
  return (
    <PressableScale
      onPress={() => router.push('/edit-profile')}
      disabled={loading}
      hapticKind="select"
      scaleTo={0.98}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ busy: loading }}
      containerStyle={styles.cardWrap}
    >
      <View style={styles.cardShell} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        <View style={styles.cardClip}>
          {width > 0 ? <BrandShapes width={width} height={CARD_H} /> : null}
          <View style={{ flex: 1, paddingVertical: PAD, paddingLeft: PAD, paddingRight: DECOR_W, rowGap: GAP }}>
            {/* Üst: avatar + ad / seviye */}
            <View style={{ height: ROW_MID, flexDirection: 'row', alignItems: 'center' }}>
              <View style={styles.avatar}>
                {loading ? (
                  <Bone width={ROW_MID} height={ROW_MID} radius={ROW_MID} />
                ) : initial ? (
                  <Text maxFontSizeMultiplier={1} style={styles.avatarText}>{initial}</Text>
                ) : (
                  <Icon name="user" size={24} color="#FFFFFF" />
                )}
              </View>
              <View style={{ flex: 1, justifyContent: 'center' }}>
                {loading ? (
                  <Bone width="70%" height={16} />
                ) : (
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Text numberOfLines={1} maxFontSizeMultiplier={1.15} style={styles.name}>{name}</Text>
                    <Icon name="chevron-right" size={16} color={K.muted} style={{ marginLeft: 4 }} />
                  </View>
                )}
                <View style={{ height: 16, marginTop: 4, justifyContent: 'center' }}>
                  {loading ? (
                    <Bone width={90} height={11} />
                  ) : isStudent ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <View style={styles.check}>
                        <Icon name="check" size={10} color="#FFFFFF" strokeWidth={3} />
                      </View>
                      <Text numberOfLines={1} maxFontSizeMultiplier={1.1} style={styles.studentText}>{t('Doğrulanmış öğrenci')}</Text>
                    </View>
                  ) : tierLabel ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      <Icon name="coffee" size={12} color={K.green} strokeWidth={2.2} />
                      <Text numberOfLines={1} maxFontSizeMultiplier={1.1} style={styles.tierText}>{tierLabel}</Text>
                    </View>
                  ) : null}
                </View>
              </View>
            </View>

            {/* Alt: öğrenci indirimi (sol, yalnız öğrencide) + sonraki seviye ve çubuk (sağ) */}
            <View style={{ height: ROW_BOTTOM, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
              {studentDiscount && !loading ? (
                <View>
                  <Text numberOfLines={1} maxFontSizeMultiplier={1.1} style={styles.discount}>%{studentDiscount}</Text>
                  <Text numberOfLines={1} maxFontSizeMultiplier={1.1} style={styles.discountLabel}>{t('Öğrenci İndirimi')}</Text>
                </View>
              ) : (
                <View />
              )}
              <View style={{ width: barW, paddingBottom: 8 }}>
                <View style={{ height: 28, justifyContent: 'flex-end' }}>
                  {loading ? <Bone width={barW * 0.85} height={10} /> : <Text numberOfLines={2} maxFontSizeMultiplier={1.1} style={styles.nextText}>{nextLabel}</Text>}
                </View>
                <View style={{ marginTop: 6 }}>{barW > 0 ? <SegmentBar width={barW} progress={progress} empty={loading} /> : null}</View>
              </View>
            </View>
          </View>
        </View>
      </View>
    </PressableScale>
  );
}

/** iOS Ayarlar tarzı satır: ikon çipi + başlık + alt açıklama + chevron. */
function Row({ icon, label, sublabel, value, onPress, last, external }) {
  return (
    <PressableScale onPress={onPress} hapticKind="select" scaleTo={0.99} accessibilityLabel={label} accessibilityHint={sublabel} style={[styles.row, !last && styles.rowSep]}>
      <View style={styles.rowIcon}>
        <Icon name={icon} size={19} color={colors.textStrong} />
      </View>
      <View style={{ flex: 1 }}>
        <Text maxFontSizeMultiplier={1.3} style={styles.rowLabel}>{label}</Text>
        {sublabel ? <Text maxFontSizeMultiplier={1.3} style={styles.rowSub}>{sublabel}</Text> : null}
      </View>
      {value ? (
        <View style={styles.rowBadge}>
          <Text maxFontSizeMultiplier={1.2} style={styles.rowBadgeText}>{value}</Text>
        </View>
      ) : null}
      <Icon name={external ? 'arrow-up-right' : 'chevron-right'} size={18} color="#C7CDD6" />
    </PressableScale>
  );
}

function Group({ title, children }) {
  return (
    <View style={{ marginTop: 28 }}>
      {title ? <Text maxFontSizeMultiplier={1.3} style={styles.groupTitle}>{title}</Text> : null}
      <View style={styles.groupCard}>{children}</View>
    </View>
  );
}

export default function Profile() {
  const { user, tier, nextTier, totalCoffees, freeCoffees, metrics, unread, unreadFeedback } = useApp();
  const { business, achievements, referral } = useCatalog();
  const item = useLoyaltyItem();
  // İngilizcede sayıya göre tekil/çoğul ürün adı (Türkçede hep yalın)
  const itemN = (n) => (isEN && Number(n) !== 1 ? item.plural : item.name);
  const level = useLevel();
  const giftEnabled = useCatalogStore((c) => c.giftEnabled);
  const ready = useUserReady();
  const fullName = user.fullName || t('Serenity üyesi');
  const earned = useMemo(
    () => achievements.filter((a) => (Number(metrics?.[a.metric]) || 0) >= Math.max(1, Number(a.target) || 1)).length,
    [achievements, metrics],
  );
  const toNext = nextTier ? Math.max(0, nextTier.min - totalCoffees) : 0;
  const progress = nextTier ? Math.min(1, Math.max(0, (totalCoffees - tier.min) / Math.max(1, nextTier.min - tier.min))) : 1;
  const tierLabel = `${tier.name}${level.discount > 0 ? t(' · %{n} indirim', { n: level.discount }) : ''}`;
  const studentStatus = level.isStudent ? t('Onaylı') : { pending: t('İnceleniyor'), rejected: t('Reddedildi') }[level.verification?.status];
  const nextLabel = nextTier ? (
    <>
      {t('Sonraki seviyeye')} <Text style={{ fontFamily: fonts.bold, color: K.ink }}>{toNext} {itemN(toNext)}</Text>
    </>
  ) : (
    t('En üst seviyedesin ✨')
  );
  const brand = business.name || 'Serenity Cafe';

  return (
    <Screen
      header={
        <ScreenHeader
          title={t('Profil')}
          right={<IconButton name="settings" label={t('Ayarlar')} variant="chip" size={40} iconSize={20} onPress={() => router.push('/settings')} />}
        />
      }
    >
      <View style={{ marginTop: 16, marginBottom: 14 }}>
        <MemberCard
          loading={!ready}
          name={fullName}
          tierLabel={tierLabel}
          isStudent={level.isStudent}
          studentDiscount={level.isStudent && level.discount > 0 ? level.discount : 0}
          nextLabel={nextLabel}
          progress={progress}
          accessibilityLabel={
            ready
              ? `${fullName}, ${t('{tier} üye', { tier: tier.name })}, ${t('Toplam {item}', { item: itemN(2) })}: ${totalCoffees}${nextTier ? `, ${t('{tier} seviyesine {n} {item} kaldı.', { tier: nextTier.name, n: toNext, item: itemN(toNext) })}` : ''} ${t('Profili düzenle')}`
              : t('Yükleniyor')
          }
        />
      </View>

      <Group title={t('Profil')}>
        <Row
          icon="user-plus"
          label={t('Arkadaşını Davet Et')}
          sublabel={referral?.rewardStamps ? t('İlk {loc} ikinize {leaves} hediye.', { loc: item.loc, leaves: tp(referral.rewardStamps, '{n} yaprak', '{n} leaf', '{n} leaves') }) : t('Kodunu paylaş, Serenity’de buluşun.')}
          onPress={() => router.push('/invite')}
        />
        <Row
          icon="gift"
          label={t('Ödüllerim')}
          sublabel={freeCoffees > 0 ? t('{n} ücretsiz {item}', { n: freeCoffees, item: itemN(freeCoffees) }) : t('Kartın ve kuponların')}
          value={freeCoffees > 0 ? String(freeCoffees) : null}
          onPress={() => router.push('/rewards')}
        />
        {giftEnabled ? (
          <Row
            icon="hand-heart"
            label={t('Arkadaşına Hediye Et')}
            sublabel={freeCoffees > 0 ? t('Ücretsiz {item} hakkını üye numarasıyla gönder', { item: item.name }) : t('Ücretsiz hakkın olunca arkadaşına gönderebilirsin')}
            onPress={() => router.push('/gift')}
          />
        ) : null}
        <Row icon="trophy" label={t('Rozetler')} sublabel={t('{n}/{total} açıldı', { n: earned, total: achievements.length })} onPress={() => router.push('/achievements')} />
        <Row icon="history" label={t('{item} geçmişi', { item: capTr(item.name) })} sublabel={t('Ziyaretlerin')} onPress={() => router.push('/history')} />
        <Row icon="badge-check" label={t('Öğrenci Doğrulama')} sublabel={studentStatus || t('İndirimini doğrula')} onPress={() => router.push('/student')} last />
      </Group>

      <Group title={t('Bildirimler')}>
        <Row
          icon="bell"
          label={t('Bildirimler')}
          sublabel={unread > 0 ? t('{n} yeni', { n: unread }) : t('Kampanya ve duyurular')}
          value={unread > 0 ? String(unread) : null}
          onPress={() => router.push('/notifications')}
          last
        />
      </Group>

      <Group title={t('Destek & Topluluk')}>
        <Row
          icon="message-square-text"
          label={t('Görüş & öneri')}
          sublabel={unreadFeedback > 0 ? tp(unreadFeedback, '{n} yanıt', '{n} reply', '{n} replies') : t('Bize yaz, ekibimiz yanıtlasın')}
          value={unreadFeedback > 0 ? String(unreadFeedback) : null}
          onPress={() => router.push('/feedback')}
          last={!business.phone && !business.instagramUrl && !business.mapsUrl}
        />
        {business.phone ? (
          <Row icon="phone" label={t('Bize ulaş')} sublabel={business.phone} external onPress={() => open(business.phoneTel)} last={!business.instagramUrl && !business.mapsUrl} />
        ) : null}
        {business.instagramUrl ? (
          <Row icon="at-sign" label="Instagram" sublabel={business.instagram ? `@${business.instagram}` : undefined} external onPress={() => open(business.instagramUrl)} last={!business.mapsUrl} />
        ) : null}
        {business.mapsUrl ? <Row icon="navigation" label={t('Yol tarifi')} sublabel={business.region} external onPress={() => open(business.mapsUrl)} last /> : null}
      </Group>

      <Group title={t('Hesap')}>
        <Row icon="settings" label={t('Ayarlar')} sublabel={t('Profil, bildirim tercihleri, gizlilik, hesap')} onPress={() => router.push('/settings')} last />
      </Group>

      <View style={styles.footer}>
        <LaurelSprig size={22} color={colors.sage} />
        <Text maxFontSizeMultiplier={1.3} style={styles.footerText}>
          {brand} · v{APP_VERSION}
        </Text>
        <Text maxFontSizeMultiplier={1.3} style={styles.footerSmall}>
          © {new Date().getFullYear()} {brand}
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  // üyelik kartı
  cardWrap: { alignSelf: 'center', width: '100%', maxWidth: MAX_W },
  cardShell: {
    height: CARD_H,
    borderRadius: CARD_RADIUS,
    backgroundColor: K.bg,
    shadowColor: K.shadow,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 6,
  },
  cardClip: { flex: 1, borderRadius: CARD_RADIUS, overflow: 'hidden', borderWidth: 1, borderColor: K.border },
  avatar: { width: ROW_MID, height: ROW_MID, borderRadius: ROW_MID / 2, overflow: 'hidden', backgroundColor: K.green, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  avatarText: { fontFamily: fonts.bold, fontSize: 20, color: '#FFFFFF' },
  name: { flexShrink: 1, fontFamily: fonts.bold, fontSize: 18, lineHeight: 23, color: K.ink },
  tierText: { flexShrink: 1, fontFamily: fonts.bold, fontSize: 12, color: K.green, marginLeft: 4 },
  check: { width: 14, height: 14, borderRadius: 7, backgroundColor: K.green, alignItems: 'center', justifyContent: 'center' },
  studentText: { flexShrink: 1, fontFamily: fonts.regular, fontSize: 11.5, lineHeight: 15, color: K.muted, marginLeft: 5 },
  discount: { fontFamily: fonts.extrabold, fontSize: 32, lineHeight: 38, color: K.green, fontVariant: ['tabular-nums'] },
  discountLabel: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 15, color: K.ink },
  nextText: { fontFamily: fonts.regular, fontSize: 10.5, lineHeight: 13, color: K.muted },

  // gruplu satırlar
  groupTitle: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 0.4, textTransform: 'uppercase', color: SECTION_TEXT, paddingHorizontal: 4, marginBottom: 8 },
  groupCard: { backgroundColor: colors.surface, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: colors.hairline },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, minHeight: 44 },
  rowSep: { borderBottomWidth: 1, borderBottomColor: colors.hairline },
  rowIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginRight: 12, backgroundColor: colors.tintGoldBg },
  rowLabel: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 21, color: colors.textStrong },
  rowSub: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 16, color: SUB_TEXT, marginTop: 2 },
  rowBadge: { minWidth: 22, height: 22, paddingHorizontal: 6, borderRadius: 11, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', marginRight: 8 },
  rowBadgeText: { fontFamily: fonts.extrabold, fontSize: 12, color: '#17221B' },

  footer: { alignItems: 'center', marginTop: 32, marginBottom: 8, gap: 4 },
  footerText: { fontFamily: fonts.regular, fontSize: 12, color: SUB_TEXT },
  footerSmall: { fontFamily: fonts.regular, fontSize: 11, color: '#9CA3AF' },
});
