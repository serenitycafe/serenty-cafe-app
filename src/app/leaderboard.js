// Liderlik tablosu: oyun seçimi (chip), sade kürsü, sıralı liste ve sabit
// "senin sıran" alt çubuğu. Oyun değişince kısa yükleme iskeleti.
import { useEffect, useMemo, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { colors, fonts, layout, radius, space } from '../theme';
import { syncUser } from '../lib/session';
import { useLeaderboard } from '../state/AppState';
import { useCatalog } from '../state/catalog';
import { Avatar, Button, Chip, EmptyState, Icon, ListGroup, Screen, ScreenHeader, Skeleton, Sticky, T } from '../components/ui';
import Podium, { RankRow } from '../components/Podium';
import { LOCALE, t, tp } from '../i18n';

const fmt = (n) => n.toLocaleString(LOCALE);

function LoadingBoard() {
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={t('Sıralama yükleniyor')}>
      <View style={styles.podiumSkel}>
        {[48, 60, 48].map((s, i) => (
          <View key={i} style={{ flex: 1, maxWidth: 140, alignItems: 'center', gap: space.xs }}>
            <Skeleton width={s} height={s} radius={radius.pill} />
            <Skeleton width={64} height={12} />
            <Skeleton height={[space.xxxl, space.huge, space.xxl][i]} radius={radius.md} />
          </View>
        ))}
      </View>
      <View style={styles.listSkel}>
        {Array.from({ length: 6 }, (_, i) => (
          <View key={i} style={styles.skelRow}>
            <Skeleton width={20} height={14} />
            <Skeleton width={36} height={36} radius={radius.pill} />
            <Skeleton width="45%" height={14} />
            <View style={{ flex: 1 }} />
            <Skeleton width={44} height={14} />
          </View>
        ))}
      </View>
    </View>
  );
}

export default function Leaderboard() {
  const { game } = useLocalSearchParams();
  const { games, prize } = useCatalog();
  const [gid, setGid] = useState(() => (games.some((g) => g.id === game) ? game : games[0]?.id));
  const { loading, rows, me, error, reload } = useLeaderboard(gid, 50);
  const [refreshing, setRefreshing] = useState(false);
  const g = games.find((x) => x.id === gid) || games[0];
  const daysLeft = useMemo(() => {
    const now = new Date();
    return Math.max(1, Math.ceil((new Date(now.getFullYear(), now.getMonth() + 1, 1) - now) / 86400000));
  }, []);

  useEffect(() => {
    if (!gid && games[0]) setGid(games[0].id);
  }, [gid, games]);

  // Seçili oyunun chip'i görünür olsun (derin bağlantıyla gelindiğinde)
  const chipsRef = useRef(null);
  const chipX = useRef({});
  const scrolled = useRef(false);
  const onChipLayout = (id, x) => {
    chipX.current[id] = x;
    if (!scrolled.current && id === gid && x > 0) {
      scrolled.current = true;
      chipsRef.current?.scrollTo({ x: Math.max(0, x - layout.gutter), animated: false });
    }
  };

  if (!g) {
    return (
      <Screen header={<ScreenHeader title={t('Liderlik tablosu')} />}>
        <EmptyState icon="gamepad-2" title={t('Oyun bulunamadı')} body={t('Şu an aktif oyun yok.')} />
      </Screen>
    );
  }

  const leaderGap = me && rows[0] ? rows[0].score - me.score : 0;
  const footer = me ? (
    <View style={styles.mine}>
      <Avatar name={me.name} size={40} tone="dark" />
      <View style={{ flex: 1 }} accessible accessibilityLabel={`${t('Senin sıran {rank}.', { rank: me.rank })} ${me.rank === 1 ? t('Zirvedesin') : t('Birinciye {n} puan', { n: fmt(leaderGap) })}`}>
        <T v="callout" style={{ color: colors.textStrong, fontFamily: fonts.semibold }}>
          {t('Senin sıran: {rank}.', { rank: me.rank })}
        </T>
        <T v="footnote">{me.rank === 1 ? t('Zirvedesin, yerini koru') : t('Birinciye {n} puan', { n: fmt(leaderGap) })}</T>
      </View>
      <Button title={t('Oyna')} icon="play" small onPress={() => router.push(`/game/${gid}`)} accessibilityLabel={t('{name} oyna', { name: g.name })} />
    </View>
  ) : (
    <Button title={t('{name} oyna, tabloya gir', { name: g.name })} icon="play" onPress={() => router.push(`/game/${gid}`)} />
  );

  return (
    <Screen
      title={t('Liderlik tablosu')}
      kicker={tp(daysLeft, 'Bu ay · {n} gün kaldı', 'This month · {n} day left', 'This month · {n} days left')}
      header={<ScreenHeader title={t('Liderlik tablosu')} subtitle={tp(daysLeft, 'Bu ay · {n} gün kaldı', 'This month · {n} day left', 'This month · {n} days left')} />}
      footer={footer}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          tintColor={colors.primary}
          onRefresh={async () => {
            setRefreshing(true);
            await syncUser({ force: true, quiet: true });
            reload();
            setRefreshing(false);
          }}
        />
      }
    >
      {/* Oyun seçici aşağı kaydırınca başlığın altına yapışır */}
      <Sticky line style={styles.chipsDock}>
        <ScrollView
          ref={chipsRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          accessibilityRole="tablist"
          style={styles.chips}
          contentContainerStyle={styles.chipsInner}
        >
          {games.map((x) => (
            <View key={x.id} onLayout={(e) => onChipLayout(x.id, e.nativeEvent.layout.x)}>
              <Chip label={x.name} icon={x.icon} active={gid === x.id} onPress={() => setGid(x.id)} />
            </View>
          ))}
        </ScrollView>
      </Sticky>

      <View style={styles.prize}>
        <Icon name="gift" size={16} color={colors.accentText} />
        <T v="footnote" style={{ flex: 1 }}>
          {prize?.title}
        </T>
      </View>
      <T v="caption" style={styles.prizeNote}>
        {t('Katılım ücretsizdir; satın alma gerekmez. Ödülleri Serenity Cafe verir. Apple Inc. ve Google LLC bu yarışmanın sponsoru değildir ve yarışmayla hiçbir şekilde ilişkili değildir.')}{' '}
        <T v="caption" style={styles.prizeLink} onPress={() => router.push('/legal/kullanim-kosullari')} accessibilityRole="link">
          {t('Kurallar')}
        </T>
      </T>

      {loading && !rows.length ? (
        <LoadingBoard />
      ) : error && !rows.length ? (
        <EmptyState icon="wifi-off" title={t('Sıralama yüklenemedi')} body={t('İnternet bağlantını kontrol edip tekrar dene.')} action={t('Tekrar dene')} onAction={() => reload()} />
      ) : rows.length === 0 ? (
        <EmptyState icon="trophy" title={t('Henüz skor yok')} body={t('Bu ay ilk oynayan sen ol, tablonun zirvesine yerleş.')} action={t('Oyna')} onAction={() => router.push(`/game/${gid}`)} />
      ) : (
        <>
          <View style={styles.podium}>
            <Podium rows={rows} />
          </View>
          {rows.length > 3 ? (
            <ListGroup>
              {rows.slice(3).map((r) => (
                <RankRow key={`${r.rank}-${r.name}`} r={r} />
              ))}
              {me && !rows.some((r) => r.me) ? <RankRow r={me} /> : null}
            </ListGroup>
          ) : null}
          <T v="footnote" style={styles.note}>
            {t('Tablo her ayın ilk günü sıfırlanır. Ödül, kazananın Huzur Kartına tanımlanır.')}
          </T>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  chipsDock: { paddingVertical: space.xs },
  chips: { marginHorizontal: -layout.gutter, flexGrow: 0 },
  chipsInner: { paddingHorizontal: layout.gutter, gap: space.xs, paddingVertical: space.xxs },
  prizeNote: { marginTop: space.xxs, paddingHorizontal: space.xxs, color: colors.textTertiary },
  prizeLink: { fontFamily: fonts.bold, color: colors.primary, textDecorationLine: 'underline' },
  prize: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: space.md, paddingHorizontal: space.xxs },
  podium: { marginTop: space.xl, marginBottom: space.xl },
  podiumSkel: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: space.sm, marginTop: space.xl, marginBottom: space.xl },
  listSkel: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, paddingVertical: space.xs },
  skelRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 56, paddingHorizontal: space.md },
  mine: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  note: { marginTop: space.md, paddingHorizontal: space.xxs },
});
