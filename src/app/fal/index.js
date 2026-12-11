// Fal merkezi (Koordinat app/fal/index.js): falcı karşılaması + bugünkü hak, fal türleri, günlük görev,
// isteğe bağlı kişiselleştirme ve geçmiş fallar. Ayarlar panelden (fal.settings / fal.persona).
import { useEffect, useState } from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import { colors, elevation, fonts, radius, space } from '../../theme';
import { DEFAULT_PERSONA, FAL_PREFS, FAL_TYPES, SUMMARY_AXES, falDate, loadFalPrefs, saveFalPrefs, useFalHistory, useFalStatus } from '../../lib/fal';
import { errorMessage } from '../../lib/api';
import { toast } from '../../lib/toast';
import { Chip, EmptyState, Icon, LaurelSprig, ListGroup, ListRow, PressableScale, Screen, ScreenHeader, SectionHeader, Skeleton, T } from '../../components/ui';
import DailyQuests from '../../components/DailyQuests';
import { useLoyaltyItem } from '../../lib/loyaltyItem';

function rightsText(s) {
  const free = Number(s?.free_left) || 0;
  const credits = Number(s?.credits) || 0;
  if (free > 0) return `Bugün ${free} ücretsiz fal hakkın var`;
  if (credits > 0) return `Ücretsiz hakkın bitti · ${credits} fal kredin var`;
  return 'Bugünkü hakkını kullandın';
}

function Hero({ status }) {
  const persona = { ...DEFAULT_PERSONA, ...(status?.persona || {}) };
  const free = Number(status?.free_left) || 0;
  const credits = Number(status?.credits) || 0;
  return (
    <View style={styles.hero}>
      <LaurelSprig size={170} color={colors.accent} opacity={0.14} style={styles.heroSprig} />
      <T v="overline" style={{ color: colors.accentOnInverse }}>{persona.title}</T>
      <T v="largeTitle" style={styles.heroTitle}>{persona.name}</T>
      <T v="callout" style={{ color: colors.textOnInverseSecondary, marginTop: space.xxs }}>{persona.welcome}</T>
      <View style={styles.heroStats}>
        <View style={styles.stat}>
          <T v="number" style={styles.statNo}>{free}</T>
          <T v="caption" style={styles.statLabel}>ücretsiz hak</T>
        </View>
        <View style={styles.statSep} />
        <View style={styles.stat}>
          <T v="number" style={styles.statNo}>{credits}</T>
          <T v="caption" style={styles.statLabel}>fal kredisi</T>
        </View>
        <View style={styles.statSep} />
        <View style={styles.stat}>
          <T v="number" style={styles.statNo}>{Number(status?.daily_free) || 0}</T>
          <T v="caption" style={styles.statLabel}>günlük hak</T>
        </View>
      </View>
    </View>
  );
}

function TypeCard({ t, enabled, canRead, onPress }) {
  const off = !enabled;
  return (
    <PressableScale
      onPress={onPress}
      disabled={off}
      scaleTo={0.98}
      containerStyle={{ flex: 1 }}
      style={[styles.type, off && { opacity: 0.5 }]}
      accessibilityLabel={`${t.title}. ${t.desc}.${off ? ' Şu an kapalı.' : canRead ? '' : ' Bugünkü hakkın bitti.'}`}
      accessibilityHint={off ? undefined : 'Falı başlatır'}
    >
      <View style={styles.typeIcon}>
        <Icon name={t.icon} size={26} color={colors.accentOnInverse} strokeWidth={1.7} />
      </View>
      <T v="headline" style={{ color: colors.textStrong, marginTop: space.sm }}>{t.title}</T>
      <T v="footnote" style={{ marginTop: 2 }}>{off ? 'Şu an kapalı' : t.desc}</T>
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
      <T v="subhead">İlişki durumun</T>
      <View style={styles.chips}>
        {FAL_PREFS.relationship.map((o) => (
          <Chip key={o.key} label={o.label} multi active={prefs.relationship === o.key} onPress={() => set('relationship', o.key)} />
        ))}
      </View>
      <T v="subhead" style={{ marginTop: space.sm }}>En çok merak ettiğin</T>
      <View style={styles.chips}>
        {FAL_PREFS.curiousTopic.map((o) => (
          <Chip key={o.key} label={o.label} multi active={prefs.curiousTopic === o.key} onPress={() => set('curiousTopic', o.key)} />
        ))}
      </View>
      <T v="footnote" style={{ marginTop: space.xs }}>İsteğe bağlı; yalnız bu cihazda saklanır ve falını kişiselleştirir.</T>
    </View>
  );
}

function History() {
  const { data, loading, error } = useFalHistory(30);
  const rows = data || [];
  if (loading && !rows.length) {
    return (
      <View style={{ gap: space.xs }}>
        <Skeleton height={56} radius={radius.md} />
        <Skeleton height={56} radius={radius.md} />
      </View>
    );
  }
  if (error && !rows.length) return <T v="footnote">{errorMessage(error)}</T>;
  if (!rows.length) {
    return <EmptyState icon="history" title="Henüz falın yok" body="İlk falın burada saklanır; istediğin zaman yeniden okuyabilirsin." style={{ paddingVertical: space.lg }} />;
  }
  return (
    <ListGroup>
      {rows.map((r) => {
        const t = FAL_TYPES[r.fal_type] || FAL_TYPES.coffee;
        const best = SUMMARY_AXES.reduce((a, b) => ((r.summary?.[b.key] || 0) > (r.summary?.[a.key] || 0) ? b : a), SUMMARY_AXES[0]);
        const cards = Array.isArray(r.cards) ? r.cards.map((c) => c.name).filter(Boolean).join(' · ') : '';
        return (
          <ListRow
            key={r.id}
            icon={t.icon}
            title={t.title}
            subtitle={[falDate(r.created_at), cards || (r.summary ? `Öne çıkan: ${best.label}` : '')].filter(Boolean).join(' · ')}
            onPress={() => router.push(`/fal/${r.id}`)}
            accessibilityHint="Falı açar"
          />
        );
      })}
    </ListGroup>
  );
}

export default function FalHome() {
  const { data: status, loading, error, reload } = useFalStatus();
  const [prefsOpen, setPrefsOpen] = useState(false);
  const item = useLoyaltyItem();
  const canRead = (Number(status?.free_left) || 0) > 0 || (Number(status?.credits) || 0) > 0;

  const start = (t) => {
    if (!canRead) {
      toast.info('Bugünkü fal hakkın bitti', 'Günlük görevi tamamla ya da arkadaşını davet et, yeni hak kazan.');
      return;
    }
    router.push(t.route);
  };

  let body;
  if (loading && !status) {
    body = (
      <View style={{ gap: space.md }}>
        <Skeleton height={190} radius={radius.xl} />
        <Skeleton height={140} radius={radius.lg} />
      </View>
    );
  } else if (!status) {
    body = <EmptyState icon="wifi-off" title="Fal yüklenemedi" body={errorMessage(error)} action="Tekrar dene" onAction={reload} />;
  } else if (status.enabled === false) {
    body = <EmptyState icon="moon" title="Falcımız şu an dinleniyor" body="Fal bir süreliğine kapalı. Yakında yeniden buradayız." />;
  } else {
    body = (
      <>
        <Hero status={status} />
        <View style={[styles.rights, !canRead && { backgroundColor: colors.accentSoft }]}>
          <Icon name={canRead ? 'sparkles' : 'hourglass'} size={18} color={canRead ? colors.primary : colors.accentText} />
          <T v="footnote" style={{ flex: 1, color: canRead ? colors.primary : colors.accentText, fontFamily: fonts.semibold }}>
            {canRead ? rightsText(status) : 'Bugünkü hakkını kullandın. Günlük görevi tamamla ya da arkadaşını davet et, yeni hak kazan.'}
          </T>
        </View>

        <SectionHeader serif eyebrow="Ne baktıralım?" title="Fal türleri" style={styles.section} />
        <View style={styles.types}>
          {Object.values(FAL_TYPES).map((t) => (
            <TypeCard key={t.key} t={t} enabled={status.types?.[t.key] !== false} canRead={canRead} onPress={() => start(t)} />
          ))}
        </View>
        {status.busy ? (
          <T v="footnote" style={{ marginTop: space.sm }}>Önceki falın hâlâ hazırlanıyor; birazdan geçmiş fallarında görünecek.</T>
        ) : null}

        <DailyQuests style={styles.section} />

        <PressableScale onPress={() => setPrefsOpen((v) => !v)} scaleTo={1} hapticKind="select" style={styles.prefsHead} accessibilityLabel="Falını kişiselleştir" accessibilityState={{ expanded: prefsOpen }}>
          <Icon name="pen-line" size={18} color={colors.primary} />
          <T v="callout" style={{ flex: 1, fontFamily: fonts.semibold }}>Falını kişiselleştir</T>
          <Icon name={prefsOpen ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textTertiary} />
        </PressableScale>
        {prefsOpen ? <Prefs /> : null}

        <ListGroup style={{ marginTop: space.md }}>
          <ListRow icon="user-plus" title="Arkadaşını davet et" subtitle={`Arkadaşın ilk ${item.acc} alınca ikinize de ${Number(status.referral_credit) || 0} fal kredisi`} onPress={() => router.push('/invite')} />
        </ListGroup>

        <SectionHeader serif eyebrow="Saklanan yorumlar" title="Geçmiş falların" style={styles.section} />
        <History />

        <T v="footnote" style={{ marginTop: space.xl, textAlign: 'center' }}>
          Fal yorumları eğlence amaçlıdır; kesin bilgi ya da tavsiye değildir. Fincan fotoğrafın cihazından çıkmaz.
        </T>
      </>
    );
  }

  return (
    <Screen
      title="Fal"
      kicker={status?.persona?.title || DEFAULT_PERSONA.title}
      header={<ScreenHeader title="Fal" subtitle={status?.persona?.title || DEFAULT_PERSONA.title} />}
      refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={colors.primary} />}
    >
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: colors.surfaceInverse, borderRadius: radius.xl, padding: space.lg, overflow: 'hidden', marginTop: space.xs, ...elevation.soft },
  heroSprig: { position: 'absolute', right: -space.xl, top: -space.lg },
  heroTitle: { color: colors.textOnInverse, marginTop: 2 },
  heroStats: { flexDirection: 'row', alignItems: 'center', marginTop: space.lg, paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.hairlineInverse },
  stat: { flex: 1, alignItems: 'center' },
  statNo: { color: colors.accentOnInverse },
  statLabel: { color: colors.textOnInverseSecondary, marginTop: 2 },
  statSep: { width: 1, height: 32, backgroundColor: colors.hairlineInverse },
  rights: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: space.md, backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: space.sm },
  section: { marginTop: space.xxl },
  types: { flexDirection: 'row', gap: space.sm },
  type: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, padding: space.md, minHeight: 150 },
  typeIcon: { width: 52, height: 52, borderRadius: radius.pill, backgroundColor: colors.surfaceInverse, alignItems: 'center', justifyContent: 'center' },
  prefsHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 48, marginTop: space.xl, paddingHorizontal: space.xxs },
  prefs: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, padding: space.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: space.xs },
});
