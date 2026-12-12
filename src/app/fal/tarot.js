// Tarot (Koordinat app/fal/[type]/cards.js): karışık desteden 3 kart seç (Geçmiş / Şimdi / Gelecek),
// kartlar açılır, "Yorumla" → yorum hazırlanırken bekleme → yorum ekranı. Kartlar sunucuya ad + anlamla gider.
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import ScreenStatusBar from '../../components/ScreenStatusBar';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, gradients, space } from '../../theme';
import { DEFAULT_PERSONA, TAROT_POSITIONS, analyzeFal, ensureAiConsent, falWaitMs, loadFalPrefs, shuffledDeck, useFalStatus } from '../../lib/fal';
import { TAROT_RATIO } from '../../lib/tarotDeck';
import { useRitualStore } from '../../lib/dailyRitual';
import { errorMessage } from '../../lib/api';
import { toast } from '../../lib/toast';
import { Button, IconButton, PressableScale, T, haptic } from '../../components/ui';
import { FalAnalyzing, FlipCard, FocusPicker, Stars3, TarotCard } from '../../components/FalParts';
import { t, tp, upper } from '../../i18n';

export default function TarotFal() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { data: status } = useFalStatus();
  const persona = { ...DEFAULT_PERSONA, ...(status?.persona || {}) };
  const [deck, setDeck] = useState(shuffledDeck);
  const [picked, setPicked] = useState([]); // kart key'leri, seçim sırasıyla
  const [analyzing, setAnalyzing] = useState(false);
  const [readyAt, setReadyAt] = useState(0);
  const [ready, setReady] = useState(false);
  const focus = useRitualStore((s) => s.focus);

  const inner = Math.min(width, 600) - space.lg * 2;
  const cols = width >= 700 ? 7 : 5;
  // Yatay/kısa ekranda (iPad yatay) açılım + deste ilk bakışta sığsın diye kart boyu yüksekliğe göre de sınırlanır.
  const cardW = Math.min(Math.floor((inner - space.xs * (cols - 1)) / cols), Math.floor((height * 0.13) / TAROT_RATIO));
  const slotW = Math.min(Math.floor((inner - space.sm * 2) / 3), Math.floor((height * 0.24) / TAROT_RATIO));
  const chosen = useMemo(() => picked.map((k) => deck.find((c) => c.key === k)).filter(Boolean), [picked, deck]);
  const done = chosen.length === 3;

  const close = () => (router.canGoBack() ? router.back() : router.replace('/fal'));

  function toggle(card) {
    if (picked.includes(card.key)) {
      setPicked((p) => p.filter((k) => k !== card.key));
      return;
    }
    if (done) return;
    haptic('select');
    setPicked((p) => [...p, card.key]);
  }

  function reshuffle() {
    setPicked([]);
    setDeck(shuffledDeck());
  }

  async function read() {
    // App Store 5.1.2(i): kişisel bilgiler yapay zekâya gitmeden önce izin (ilk falda bir kez).
    if (!(await ensureAiConsent())) return;
    const until = Date.now() + (await falWaitMs());
    setReadyAt(until);
    setReady(false);
    setAnalyzing(true);
    try {
      const prefs = await loadFalPrefs();
      const cards = chosen.map((c, i) => ({ position: TAROT_POSITIONS[i].trLabel, name: c.trName, meaning: c.trMeaning, key: c.key }));
      const reading = await analyzeFal({ falType: 'tarot', cards, prefs, focus, readyAt: until });
      haptic('success');
      setReady(true);
      await new Promise((r) => setTimeout(r, 1400));
      router.replace(`/fal/${reading.id}`);
    } catch (e) {
      toast.error(t('Kartların yorumlanamadı'), errorMessage(e));
      setAnalyzing(false);
    }
  }

  if (analyzing) {
    return (
      <View style={styles.root}>
        <ScreenStatusBar style="light" />
        <FalAnalyzing type="tarot" persona={persona} readyAt={readyAt} ready={ready} />
      </View>
    );
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <ScreenStatusBar style="light" />
      <LinearGradient colors={gradients.mystic} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <Stars3 density="high" />
      <View style={styles.head}>
        <IconButton name="x" label={t('Kapat')} variant="inverse" color={colors.cream} onPress={close} />
        <T v="overline" style={{ color: colors.accentOnInverse }}>{t('Tarot · 3 kart')}</T>
        <IconButton name="rotate-cw" label={t('Desteyi yeniden karıştır')} variant="inverse" color={colors.cream} onPress={reshuffle} />
      </View>
      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + space.xl }]} showsVerticalScrollIndicator={false}>
        <T v="title" style={styles.title}>{done ? t('Kartların açıldı') : tp(3 - chosen.length, '{n} kart seç', 'Pick {n} card', 'Pick {n} cards')}</T>
        <T v="callout" style={styles.sub}>
          {done ? t('{name} kartlarını yorumlamaya hazır.', { name: persona.name }) : t('Niyetini tut ve içinden gelen kartlara dokun.')}
        </T>

        {/* Niyet: yorumun odağı */}
        {!done ? <FocusPicker dark style={styles.focus} /> : null}

        {/* Açılım: Geçmiş / Şimdi / Gelecek */}
        <View style={styles.slots}>
          {TAROT_POSITIONS.map((pos, i) => {
            const c = chosen[i];
            return (
              <View key={pos.key} style={{ width: slotW, alignItems: 'center' }}>
                {c ? (
                  <PressableScale onPress={() => toggle(c)} accessibilityLabel={`${pos.label}: ${c.name}, ${c.meaning}. ${t('Kaldırmak için dokun.')}`}>
                    <FlipCard card={c} width={slotW} flipped />
                  </PressableScale>
                ) : (
                  <View style={[styles.slot, { width: slotW, height: Math.round(slotW * TAROT_RATIO) }]}>
                    <T v="title" style={styles.slotNo}>{i + 1}</T>
                  </View>
                )}
                <T v="caption" style={styles.slotLabel}>{upper(pos.label)}</T>
                {c ? <T v="subhead" numberOfLines={1} style={styles.slotName}>{c.name}</T> : null}
                <T v="caption" numberOfLines={2} style={styles.slotDesc}>{c ? c.meaning : pos.desc}</T>
              </View>
            );
          })}
        </View>

        {done ? (
          <View style={{ gap: space.sm, marginTop: space.xl }}>
            <Button title={t('Kartlarımı yorumla')} icon="sparkles" variant="accent" onPress={read} />
            <Button title={t('Yeniden seç')} variant="inverse" onPress={reshuffle} />
          </View>
        ) : (
          <View style={styles.deck}>
            {deck.map((c) => {
              const sel = picked.includes(c.key);
              return (
                <PressableScale
                  key={c.key}
                  onPress={() => toggle(c)}
                  scaleTo={0.95}
                  accessibilityLabel={sel ? t('Seçili kart {n}', { n: picked.indexOf(c.key) + 1 }) : t('Kapalı kart')}
                  accessibilityHint={sel ? t('Seçimi kaldırır') : t('Kartı seçer')}
                  style={sel ? { opacity: 0.35 } : null}
                >
                  <TarotCard width={cardW} selected={sel} />
                </PressableScale>
              );
            })}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.forestDeep },
  focus: { justifyContent: 'center', marginTop: space.md },
  slotNo: { color: 'rgba(227,203,154,0.5)' },
  slotName: { color: colors.cream, marginTop: 2, textAlign: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.md, paddingTop: space.xs },
  scroll: { paddingHorizontal: space.lg, paddingTop: space.md, width: '100%', maxWidth: 600, alignSelf: 'center' },
  title: { color: colors.textOnInverse, textAlign: 'center' },
  sub: { color: colors.textOnInverseSecondary, textAlign: 'center', marginTop: space.xxs },
  slots: { flexDirection: 'row', justifyContent: 'space-evenly', marginTop: space.xl },
  slot: { borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(227,203,154,0.5)', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(247,243,234,0.04)' },
  slotLabel: { color: colors.accentOnInverse, marginTop: space.xs, letterSpacing: 0.6 },
  slotDesc: { color: colors.textOnInverseSecondary, textAlign: 'center', marginTop: 2 },
  deck: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.xs, marginTop: space.xl },
});
