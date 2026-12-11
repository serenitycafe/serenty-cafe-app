// Fal merkezi — her gün geri dönülen küçük bir ritüel:
//   mistik karşılama (falcı + bugünkü hak + seri) → Günün Kartı (her gün ücretsiz, dönen kart, aşk/iş/tavsiye,
//   olumlama, sabah hatırlatması) → Ay bugün + burç → "Bugün neyi merak ediyorsun?" niyeti → fal türleri
//   (görselli büyük kartlar) → günlük görev → kişiselleştirme → davet → geçmiş fallar (kart küçük resimleriyle).
// Ayarlar panelden (fal.settings / fal.persona). Günlük ritüel cihazda (lib/dailyRitual), hak harcamaz.
import { useEffect, useState } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';

import { colors, elevation, fonts, gradients, radius, space } from '../../theme';
import { DEFAULT_PERSONA, FAL_PREFS, FAL_TYPES, SUMMARY_AXES, falDate, loadFalPrefs, saveFalPrefs, tarotByKey, tarotByName, useFalHistory, useFalStatus } from '../../lib/fal';
import { useDailyRitual } from '../../lib/dailyRitual';
import { errorMessage } from '../../lib/api';
import { toast } from '../../lib/toast';
import { useApp } from '../../state/AppState';
import { Chip, EmptyState, Icon, ListGroup, ListRow, PressableScale, Screen, SectionHeader, Skeleton, T } from '../../components/ui';
import { CardBack, CardFace, DailyCard, FocusPicker, MoonCard, Stars3 } from '../../components/FalParts';
import DailyQuests from '../../components/DailyQuests';
import { useLoyaltyItem } from '../../lib/loyaltyItem';
import { t, tp } from '../../i18n';

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return t('İyi geceler');
  if (h < 12) return t('Günaydın');
  if (h < 18) return t('Tünaydın');
  return t('İyi akşamlar');
}

function Pill({ icon, text, strong }) {
  return (
    <View style={[styles.pill, strong && styles.pillStrong]}>
      <Icon name={icon} size={13} color={strong ? colors.forest : colors.accentOnInverse} fill={icon === 'flame' ? (strong ? colors.forest : colors.accentOnInverse) : 'none'} strokeWidth={2} />
      <Text maxFontSizeMultiplier={1.3} style={[styles.pillText, strong && { color: colors.forest }]}>{text}</Text>
    </View>
  );
}

function Hero({ status, firstName, streak }) {
  const persona = { ...DEFAULT_PERSONA, ...(status?.persona || {}) };
  const free = Number(status?.free_left) || 0;
  const credits = Number(status?.credits) || 0;
  return (
    <View style={styles.hero}>
      <LinearGradient pointerEvents="none" colors={gradients.mystic} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <Stars3 density="high" />
      <View pointerEvents="none" style={styles.heroOrb} />
      <View style={styles.heroFan} pointerEvents="none">
        <View style={{ transform: [{ rotate: '-14deg' }, { translateX: 18 }] }}>
          <CardBack width={50} />
        </View>
        <View style={{ transform: [{ rotate: '6deg' }, { translateY: -6 }] }}>
          <CardBack width={56} />
        </View>
      </View>
      <Text maxFontSizeMultiplier={1.3} style={styles.heroKicker}>{`${greeting()}${firstName ? `, ${firstName}` : ''}`}</Text>
      <Text maxFontSizeMultiplier={1.3} style={styles.heroTitle}>{t('{name} seni bekliyor', { name: persona.name })}</Text>
      <T v="callout" style={styles.heroWelcome}>{persona.welcome}</T>
      <View style={styles.pills}>
        <Pill icon="sparkles" text={free > 0 ? tp(free, '{n} ücretsiz fal', '{n} free reading', '{n} free readings') : t('Ücretsiz hak yarın')} strong={free > 0} />
        {credits > 0 ? <Pill icon="gem" text={tp(credits, '{n} kredi', '{n} credit', '{n} credits')} /> : null}
        {streak > 0 ? <Pill icon="flame" text={tp(streak, '{n} gün seri', '{n}-day streak', '{n}-day streak')} /> : null}
      </View>
    </View>
  );
}

/** Büyük fal türü kartı: tarot (açılmış üç kart görseli) / kahve (espresso + fincan). */
function TypeCard({ ft, enabled, onPress }) {
  const off = !enabled;
  const tarot = ft.key === 'tarot';
  return (
    <PressableScale
      onPress={onPress}
      disabled={off}
      scaleTo={0.97}
      containerStyle={{ flex: 1 }}
      style={[styles.type, elevation.soft, off && { opacity: 0.5 }]}
      accessibilityLabel={`${ft.title}. ${ft.desc}.${off ? ` ${t('Şu an kapalı.')}` : ''}`}
      accessibilityHint={off ? undefined : t('Falı başlatır')}
    >
      <LinearGradient colors={tarot ? gradients.mystic : gradients.espresso} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <Stars3 />
      <View style={styles.typeArt} pointerEvents="none">
        {tarot ? (
          <>
            <View style={{ position: 'absolute', transform: [{ rotate: '-16deg' }, { translateX: -30 }, { translateY: 6 }] }}>
              <CardFace card={tarotByKey('star')} width={52} />
            </View>
            <View style={{ position: 'absolute', transform: [{ rotate: '16deg' }, { translateX: 30 }, { translateY: 6 }] }}>
              <CardFace card={tarotByKey('sun')} width={52} />
            </View>
            <View style={{ position: 'absolute' }}>
              <CardFace card={tarotByKey('lovers')} width={58} />
            </View>
          </>
        ) : (
          <View style={styles.cup}>
            <View style={styles.cupRing}>
              <Icon name="coffee" size={46} color={colors.accentOnInverse} strokeWidth={1.3} />
            </View>
          </View>
        )}
      </View>
      <View style={styles.typeText}>
        <Text maxFontSizeMultiplier={1.3} style={styles.typeTitle}>{ft.title}</Text>
        <Text maxFontSizeMultiplier={1.3} numberOfLines={2} style={styles.typeDesc}>{off ? t('Şu an kapalı') : ft.desc}</Text>
        <View style={styles.typeGo}>
          <Text maxFontSizeMultiplier={1.2} style={styles.typeGoText}>{t('Başla')}</Text>
          <Icon name="arrow-right" size={14} color={colors.forest} strokeWidth={2.2} />
        </View>
      </View>
    </PressableScale>
  );
}

function Prefs() {
  const [prefs, setPrefs] = useState(null);
  useEffect(() => {
    loadFalPrefs().then(setPrefs);
  }, []);
  if (!prefs) return null;
  const set = (k, v) => {
    const next = { ...prefs, [k]: prefs[k] === v ? undefined : v };
    setPrefs(next);
    saveFalPrefs(next);
  };
  return (
    <View style={styles.prefs}>
      <T v="subhead">{t('İlişki durumun')}</T>
      <View style={styles.chips}>
        {FAL_PREFS.relationship.map((o) => (
          <Chip key={o.key} label={o.label} multi active={prefs.relationship === o.key} onPress={() => set('relationship', o.key)} />
        ))}
      </View>
      <T v="footnote" style={{ marginTop: space.xs }}>{t('İsteğe bağlı; yalnız bu cihazda saklanır ve falını kişiselleştirir. Doğum tarihin (profil) burcunu belirler.')}</T>
    </View>
  );
}

/** Geçmiş fal satırı: tarot için üç kartın küçük resmi, kahve için fincan. */
function HistoryItem({ r }) {
  const ft = FAL_TYPES[r.fal_type] || FAL_TYPES.coffee;
  const best = SUMMARY_AXES.reduce((a, b) => ((r.summary?.[b.key] || 0) > (r.summary?.[a.key] || 0) ? b : a), SUMMARY_AXES[0]);
  const cards = (Array.isArray(r.cards) ? r.cards : []).slice(0, 3).map((c) => tarotByKey(c?.key) || tarotByName(c?.name)).filter(Boolean);
  return (
    <PressableScale onPress={() => router.push(`/fal/${r.id}`)} scaleTo={0.98} hapticKind="select" style={styles.hist} accessibilityLabel={`${ft.title}, ${falDate(r.created_at)}${cards.length ? `, ${cards.map((c) => c.name).join(', ')}` : ''}`} accessibilityHint={t('Falı açar')}>
      <View style={styles.histArt}>
        {cards.length ? (
          cards.map((c, i) => (
            <View key={c.key} style={{ position: 'absolute', left: i * 12, transform: [{ rotate: `${(i - 1) * 8}deg` }] }}>
              <CardFace card={c} width={28} />
            </View>
          ))
        ) : (
          <View style={styles.histCup}>
            <Icon name="coffee" size={20} color={colors.accentOnInverse} />
          </View>
        )}
      </View>
      <View style={{ flex: 1 }}>
        <T v="callout" style={{ fontFamily: fonts.semibold, color: colors.textStrong }}>{ft.title}</T>
        <T v="footnote" numberOfLines={1} style={{ marginTop: 2 }}>
          {cards.length ? cards.map((c) => c.name).join(' · ') : r.summary ? t('Öne çıkan: {label}', { label: best.label }) : t('Fincan yorumu')}
        </T>
        <T v="caption" style={{ marginTop: 2 }}>{falDate(r.created_at)}</T>
      </View>
      <Icon name="chevron-right" size={18} color={colors.textTertiary} />
    </PressableScale>
  );
}

function History() {
  const { data, loading, error } = useFalHistory(30);
  const rows = data || [];
  if (loading && !rows.length) {
    return (
      <View style={{ gap: space.xs }}>
        <Skeleton height={72} radius={radius.lg} />
        <Skeleton height={72} radius={radius.lg} />
      </View>
    );
  }
  if (error && !rows.length) return <T v="footnote">{errorMessage(error)}</T>;
  if (!rows.length) {
    return <EmptyState icon="history" title={t('Henüz falın yok')} body={t('İlk falın burada saklanır; istediğin zaman yeniden okuyabilirsin.')} style={{ paddingVertical: space.lg }} />;
  }
  return (
    <View style={{ gap: space.xs }}>
      {rows.map((r) => (
        <HistoryItem key={r.id} r={r} />
      ))}
    </View>
  );
}

export default function FalHome() {
  const { data: status, loading, error, reload } = useFalStatus();
  const { user } = useApp();
  const ritual = useDailyRitual();
  const [prefsOpen, setPrefsOpen] = useState(false);
  const item = useLoyaltyItem();
  const canRead = (Number(status?.free_left) || 0) > 0 || (Number(status?.credits) || 0) > 0;

  const start = (ft) => {
    if (!canRead) {
      toast.info(t('Bugünkü fal hakkın bitti'), t('Günlük görevi tamamla ya da arkadaşını davet et, yeni hak kazan. Günün kartı her gün ücretsiz.'));
      return;
    }
    router.push(ft.route);
  };

  let body;
  if (loading && !status) {
    body = (
      <View style={{ gap: space.md }}>
        <Skeleton height={210} radius={radius.xl} />
        <Skeleton height={260} radius={radius.xl} />
      </View>
    );
  } else if (!status) {
    body = <EmptyState icon="wifi-off" title={t('Fal yüklenemedi')} body={errorMessage(error)} action={t('Tekrar dene')} onAction={reload} />;
  } else if (status.enabled === false) {
    body = <EmptyState icon="moon" title={t('Falcımız şu an dinleniyor')} body={t('Fal bir süreliğine kapalı. Yakında yeniden buradayız.')} />;
  } else {
    body = (
      <>
        <Hero status={status} firstName={user?.firstName} streak={ritual.streak} />

        <DailyCard userId={user?.id} style={{ marginTop: space.lg }} />

        <MoonCard birthDate={user?.birthDate} style={{ marginTop: space.md }} />

        <SectionHeader serif eyebrow={t('Niyetini seç')} title={t('Bugün neyi merak ediyorsun?')} style={styles.section} />
        <FocusPicker />
        <T v="footnote" style={{ marginTop: space.xs }}>{t('Seçtiğin konu falının odağı olur. Seçmezsen fal kendi hikâyesini anlatır.')}</T>

        <SectionHeader serif eyebrow={t('Ne baktıralım?')} title={t('Fal türleri')} style={styles.section} />
        <View style={styles.types}>
          {[FAL_TYPES.tarot, FAL_TYPES.coffee].map((ft) => (
            <TypeCard key={ft.key} ft={ft} enabled={status.types?.[ft.key] !== false} onPress={() => start(ft)} />
          ))}
        </View>
        {!canRead ? (
          <View style={styles.rights}>
            <Icon name="hourglass" size={18} color={colors.accentText} />
            <T v="footnote" style={{ flex: 1, color: colors.accentText, fontFamily: fonts.semibold }}>
              {t('Bugünkü fal hakkını kullandın. Günlük görevi tamamla ya da arkadaşını davet et, yeni hak kazan.')}
            </T>
          </View>
        ) : null}
        {status.busy ? <T v="footnote" style={{ marginTop: space.sm }}>{t('Önceki falın hâlâ hazırlanıyor; birazdan geçmiş fallarında görünecek.')}</T> : null}

        <DailyQuests style={styles.section} />

        <PressableScale onPress={() => setPrefsOpen((v) => !v)} scaleTo={1} hapticKind="select" style={styles.prefsHead} accessibilityLabel={t('Falını kişiselleştir')} accessibilityState={{ expanded: prefsOpen }}>
          <Icon name="pen-line" size={18} color={colors.primary} />
          <T v="callout" style={{ flex: 1, fontFamily: fonts.semibold }}>{t('Falını kişiselleştir')}</T>
          <Icon name={prefsOpen ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textTertiary} />
        </PressableScale>
        {prefsOpen ? <Prefs /> : null}

        <ListGroup style={{ marginTop: space.md }}>
          <ListRow icon="user-plus" tint="gold" title={t('Arkadaşını davet et')} subtitle={tp(Number(status.referral_credit) || 0, 'Arkadaşın ilk {acc} alınca ikinize de {n} fal kredisi', 'When your friend gets their first {acc}, you both get {n} fortune credit', 'When your friend gets their first {acc}, you both get {n} fortune credits').replace('{acc}', item.acc)} onPress={() => router.push('/invite')} />
        </ListGroup>

        <SectionHeader serif eyebrow={t('Saklanan yorumlar')} title={t('Geçmiş falların')} style={styles.section} />
        <History />

        <T v="footnote" style={{ marginTop: space.xl, textAlign: 'center' }}>
          {t('Fal yorumları eğlence amaçlıdır; kesin bilgi ya da tavsiye değildir. Fincan fotoğrafın cihazından çıkmaz.')}
        </T>
      </>
    );
  }

  return (
    <Screen
      tabBar
      kicker={status?.persona?.title || DEFAULT_PERSONA.title}
      title={t('Fal')}
      refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={colors.primary} />}
    >
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: radius.xl, padding: space.xl, overflow: 'hidden', marginTop: space.xs },
  heroOrb: { position: 'absolute', width: 240, height: 240, borderRadius: 120, top: -120, right: -90, backgroundColor: 'rgba(197,164,109,0.12)' },
  heroFan: { position: 'absolute', right: space.lg, top: space.lg, flexDirection: 'row', alignItems: 'flex-end' },
  heroKicker: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, color: colors.accentOnInverse },
  heroTitle: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 34, color: colors.cream, marginTop: space.xxs, maxWidth: '70%' },
  heroWelcome: { color: colors.textOnInverseSecondary, marginTop: space.xs, maxWidth: '82%' },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: space.lg },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: 'rgba(227,203,154,0.12)', borderWidth: StyleSheet.hairlineWidth * 2, borderColor: 'rgba(227,203,154,0.3)' },
  pillStrong: { backgroundColor: colors.accentOnInverse, borderColor: colors.accentOnInverse },
  pillText: { fontFamily: fonts.bold, fontSize: 12, color: colors.accentOnInverse },

  section: { marginTop: space.xxl },
  types: { flexDirection: 'row', gap: space.sm },
  type: { borderRadius: radius.xl, overflow: 'hidden', minHeight: 236 },
  typeArt: { height: 120, alignItems: 'center', justifyContent: 'center', marginTop: space.sm },
  cup: { alignItems: 'center', justifyContent: 'center' },
  cupRing: { width: 92, height: 92, borderRadius: 46, borderWidth: 1, borderColor: 'rgba(227,203,154,0.45)', backgroundColor: 'rgba(247,243,234,0.06)', alignItems: 'center', justifyContent: 'center' },
  typeText: { padding: space.md, paddingTop: space.xs },
  typeTitle: { fontFamily: fonts.serif, fontSize: 20, lineHeight: 26, color: colors.cream },
  typeDesc: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 16, color: colors.textOnInverseSecondary, marginTop: 2, minHeight: 32 },
  typeGo: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', marginTop: space.sm, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.accentOnInverse },
  typeGoText: { fontFamily: fonts.bold, fontSize: 12, color: colors.forest },
  rights: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: space.md, backgroundColor: colors.accentSoft, borderRadius: radius.md, padding: space.sm },

  prefsHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 48, marginTop: space.xl, paddingHorizontal: space.xxs },
  prefs: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, padding: space.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: space.xs },

  hist: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, padding: space.sm, paddingRight: space.md, ...elevation.card },
  histArt: { width: 58, height: 52, justifyContent: 'center' },
  histCup: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.mocha, alignItems: 'center', justifyContent: 'center', marginLeft: 4 },
});
