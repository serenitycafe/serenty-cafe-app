// Fal yorumu (Koordinat app/fal/[type]/result.js): tür + tarih, (tarot) açılan kartlar, özet puanlar,
// çarpıcı cümle, yorum metni, dikkat / günün görevi kartları, paylaş ve yeni fal.
import { useCallback, useEffect, useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { colors, fonts, radius, space } from '../../theme';
import { FAL_TYPES, SUMMARY_AXES, TAROT_POSITIONS, falDate, fetchFalReading, tarotByKey, tarotByName } from '../../lib/fal';
import { errorMessage } from '../../lib/api';
import { Button, Card, EmptyState, Icon, IconButton, Screen, ScreenHeader, Skeleton, T, useResponsive } from '../../components/ui';
import { CardFace, Stars } from '../../components/FalParts';
import Markdown from '../../components/Markdown';
import { t, upper } from '../../i18n';

const TYPE_LABEL = { coffee: t('Kahve falı'), tarot: 'Tarot' };

function plain(md) {
  return String(md || '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/^#+\s*/gm, '')
    .replace(/^---+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function Cards({ cards }) {
  const { contentWidth } = useResponsive();
  const list = (Array.isArray(cards) ? cards : []).slice(0, 3);
  // Kayıtlı konum Türkçe kaynak metindir (Geçmiş / Şimdi / Gelecek) → etkin dile çevrilir.
  const posLabel = (c, i) => {
  // kayıtlı pozisyon Türkçe ('Geçmiş' · 'Şimdi' · 'Gelecek'): etkin dildeki etikete çevir
  const p = c?.position ? TAROT_POSITIONS.find((x) => x.trLabel === c.position || x.label === c.position) : null;
  return p?.label || (c?.position ? t(c.position) : TAROT_POSITIONS[i]?.label || '');
};
  if (!list.length) return null;
  const w = Math.min(150, Math.floor((contentWidth - space.sm * 2) / 3));
  return (
    <View style={styles.cards}>
      {list.map((c, i) => {
        const card = tarotByKey(c?.key) || tarotByName(c?.name) || { key: '', no: '', name: c?.name || '', icon: 'sparkles' };
        return (
          <View key={`${c?.key || c?.name}-${i}`} style={{ alignItems: 'center', width: w }} accessible accessibilityLabel={`${posLabel(c, i)}: ${card.name}`}>
            <CardFace card={card} width={w} />
            <T v="caption" style={styles.cardPos}>{upper(posLabel(c, i))}</T>
            <T v="subhead" numberOfLines={1} style={styles.cardName}>{card.name}</T>
          </View>
        );
      })}
    </View>
  );
}

function Note({ icon, title, text, tone }) {
  if (!text) return null;
  return (
    <View style={[styles.note, tone === 'warn' ? styles.noteWarn : styles.noteGold]}>
      <Icon name={icon} size={20} color={tone === 'warn' ? colors.danger : colors.accentText} />
      <View style={{ flex: 1 }}>
        <T v="overline" style={{ color: tone === 'warn' ? colors.danger : colors.accentText }}>{title}</T>
        <T v="callout" style={{ marginTop: 2 }}>{text}</T>
      </View>
    </View>
  );
}

export default function FalReading() {
  const { id } = useLocalSearchParams();
  const [state, setState] = useState({ loading: true, data: null, error: null });

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await fetchFalReading(String(id));
      setState({ loading: false, data, error: null });
    } catch (e) {
      setState({ loading: false, data: null, error: e });
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const r = state.data;
  const s = r?.summary || {};
  const newPath = FAL_TYPES[r?.fal_type]?.path || '/fal';

  async function share() {
    try {
      const head = `${TYPE_LABEL[r.fal_type] || t('Fal')} · Serenity`;
      const body = [s.insight ? `“${s.insight}”` : '', plain(r.content)].filter(Boolean).join('\n\n');
      await Share.share({ message: `${head}\n\n${body}`.slice(0, 4000) });
    } catch {
      // paylaşım iptal edildi
    }
  }

  let body;
  if (state.loading && !r) {
    body = (
      <View style={{ gap: space.md, paddingTop: space.md }}>
        <Skeleton height={120} radius={radius.lg} />
        <Skeleton height={18} width="70%" />
        <Skeleton height={260} radius={radius.lg} />
      </View>
    );
  } else if (state.error) {
    body = <EmptyState icon="wifi-off" title={t('Fal yüklenemedi')} body={errorMessage(state.error)} action={t('Tekrar dene')} onAction={load} />;
  } else if (!r) {
    body = <EmptyState icon="moon" title={t('Fal bulunamadı')} body={t('Bu fal silinmiş ya da henüz hazır değil.')} action={t('Fallarıma dön')} onAction={() => router.replace('/fal')} />;
  } else {
    body = (
      <View style={{ gap: space.lg, paddingTop: space.sm }}>
        <View>
          <T v="overline" style={{ color: colors.accentText }}>{TYPE_LABEL[r.fal_type] || t('Fal')}</T>
          <T v="footnote" style={{ color: colors.textSecondary, marginTop: 2 }}>{falDate(r.created_at)}</T>
        </View>

        {r.fal_type === 'tarot' ? <Cards cards={r.cards} /> : null}

        {s.insight ? <T v="quote" style={styles.insight}>“{s.insight}”</T> : null}

        <Card style={styles.axes}>
          {SUMMARY_AXES.map((a) => (
            <View key={a.key} style={styles.axis}>
              <Icon name={a.icon} size={18} color={colors.textTertiary} />
              <T v="subhead" style={{ flex: 1 }}>{a.label}</T>
              <Stars value={s[a.key]} />
            </View>
          ))}
        </Card>

        <Card style={{ padding: space.lg }}>
          <Markdown source={r.content} />
        </Card>

        <Note icon="triangle-alert" title={t('Dikkat')} text={s.warning} tone="warn" />
        <Note icon="sparkles" title={t('Günün görevi')} text={s.dailyMessage} />

        <View style={{ gap: space.sm }}>
          <Button title={t('Yeni fal bak')} icon="sparkles" onPress={() => router.replace(newPath)} />
          <Button title={t('Fallarıma dön')} variant="secondary" onPress={() => router.replace('/fal')} />
        </View>
        <T v="caption" style={styles.disclaimer}>{t('Fal eğlence amaçlıdır; kararlarını yalnızca ona dayandırma.')}</T>
      </View>
    );
  }

  return (
    <Screen
      header={
        <ScreenHeader
          title={t('Falın')}
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/fal'))}
          right={r ? <IconButton name="share-2" label={t('Falı paylaş')} onPress={share} variant="chip" size={40} iconSize={20} /> : null}
        />
      }
    >
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  cards: { flexDirection: 'row', justifyContent: 'space-between', gap: space.sm },
  cardPos: { color: colors.accentText, marginTop: space.sm, letterSpacing: 1 },
  cardName: { color: colors.textStrong, fontFamily: fonts.serif, marginTop: 2 },
  insight: { color: colors.textStrong, textAlign: 'center', paddingHorizontal: space.sm },
  axes: { paddingVertical: space.sm, paddingHorizontal: space.lg, gap: space.xs },
  axis: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 6 },
  note: { flexDirection: 'row', gap: space.sm, padding: space.md, borderRadius: radius.lg },
  noteWarn: { backgroundColor: colors.dangerSoft },
  noteGold: { backgroundColor: colors.accentSoft },
  disclaimer: { color: colors.textSecondary, textAlign: 'center' },
});
