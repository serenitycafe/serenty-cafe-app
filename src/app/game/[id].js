import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, AppState, Platform, StyleSheet, View } from 'react-native';
import ScreenStatusBar from '../../components/ScreenStatusBar';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GAME_HTML } from '../../games/html';
import GameView from '../../components/GameView';
import { beginGameSession, reportGameError, reportGameFreeze } from '../../lib/health/healthOps';
import { getLoyaltyItem } from '../../lib/loyaltyItem';
import { toast } from '../../lib/toast';
import { noteGameRound, useGameSession } from '../../lib/gameSession';
import { flushScoreQueue, submitScore, useApp, useAppStore } from '../../state/AppState';
import { useCatalog } from '../../state/catalog';
import { colors, fonts, space } from '../../theme';
import { Button, Ornament, T, haptic } from '../../components/ui';
import { t } from '../../i18n';

const ND = Platform.OS !== 'web';

// Oyun motoru hazır olana kadar (WebView 'ready' mesajı) markalı bir kapak gösterilir;
// düz yeşil ekran yerine oyunun adı ve sakin bir yükleniyor durumu görünür.
function LoadingCover({ title, visible }) {
  const op = useRef(new Animated.Value(1)).current;
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (visible) return;
    Animated.timing(op, { toValue: 0, duration: 220, useNativeDriver: ND }).start(() => setGone(true));
  }, [visible, op]);
  if (gone) return null;
  return (
    <Animated.View pointerEvents={visible ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, styles.cover, { opacity: op }]} accessibilityLabel={t('{title} yükleniyor', { title: title || t('Oyun') })} accessibilityLiveRegion="polite">
      <T v="caption" style={styles.coverEyebrow}>SERENITY ARCADE</T>
      <T v="title" style={styles.coverTitle} numberOfLines={2}>{title || t('Oyun')}</T>
      <Ornament light style={{ marginVertical: space.md }} />
      <ActivityIndicator color={colors.gilt} />
    </Animated.View>
  );
}

const escapeHtml = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export default function GameScreen() {
  const { id } = useLocalSearchParams();
  const insets = useSafeAreaInsets();
  const { best, muted, haptics } = useApp();
  const { games } = useCatalog();
  // Panelden kapatılan oyun açılmaz.
  const meta = games.find((g) => g.id === id);
  const active = !!meta;
  const [ready, setReady] = useState(false);
  const markReady = useCallback(() => setReady(true), []);
  // Yedek: 'ready' mesajı bir sebeple gelmezse, sayfa yüklendikten kısa süre sonra kapak kalkar.
  const fallback = useRef(null);
  useEffect(() => () => clearTimeout(fallback.current), []);
  const raw = active ? GAME_HTML[id] : null;

  // Uygulama Sağlığı: oyun oturumu (yükleme süresi/hatası, süre, skor sonucu).
  // Kare istatistiği (fps, kare süresi, takılma, donma) oyun kabuğundan 'frames' mesajıyla gelir.
  const session = useRef(null);
  const frames = useRef(null);
  useEffect(() => {
    if (!raw || typeof id !== 'string') return undefined;
    const s = beginGameSession(id);
    session.current = s;
    return () => s.end(frames.current || undefined);
  }, [raw, id]);

  // Arka plan: oyun döngüsü + ses tamamen durur (Android arka planda aşırı CPU'da uygulamayı öldürür).
  const view = useRef(null);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'background' || st === 'inactive') view.current?.send({ type: 'bg' });
      else if (st === 'active') view.current?.send({ type: 'fg' });
    });
    return () => sub.remove();
  }, []);

  // Daha önce çevrimdışı biten turların skorları
  useEffect(() => {
    flushScoreQueue().catch(() => {});
  }, []);

  // Oyun yalnızca açılışta bir kez kurulur (skor değişince yeniden yüklenmesin)
  const html = useMemo(() => {
    if (!raw) return null;
    const init = { id, best: best[id] || 0, muted, insetTop: insets.top, insetBottom: insets.bottom };
    // Oyun sonu ödül şeridi gömülü HTML'de "kahve" yazar; panelde seçilen ödül ürünüyle değiştirilir.
    const prize = escapeHtml(getLoyaltyItem().name);
    return raw
      .replace('<!--INIT-->', `<script>window.__INIT=${JSON.stringify(init)};</script>`)
      .split('<b>1. olan ücretsiz kahve</b>')
      .join(`<b>1. olan ücretsiz ${prize}</b>`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raw, id]);
  // Ekran oturumu ölçümü (Analiz → Oyunlar): ne kadar kalındı, kaç tur, nasıl çıkıldı.
  useGameSession(html ? id : null);

  // Oyun bitince skor sunucuya gönderilir (aylık en iyi + sıralama).
  const sendScore = async (score) => {
    const n = Math.floor(Number(score));
    if (!Number.isFinite(n) || n <= 0 || typeof id !== 'string') return;
    try {
      const r = await submitScore(id, n);
      if (r?.code === 'queued') {
        toast.info(t('Skorun kaydedildi'), t('Bağlantı gelince liderlik tablosuna işlenecek.'));
      } else if (r?.ok) {
        if (r.improved) toast.success(t('Yeni ay rekorun!'), r.rank ? t('Bu ay {rank}. sıradasın.', { rank: r.rank }) : t('Skorun tabloya işlendi.'));
      } else if (r?.code === 'rate_limited') {
        toast.info(t('Biraz mola'), t('Kısa sürede çok fazla skor gönderildi. Birazdan tekrar oyna.'));
      } else if (r?.code === 'invalid_score') {
        toast.error(t('Skor kaydedilmedi'), t('Bu skor geçerli sayılmadı.'));
      }
    } catch {
      toast.error(t('Skor kaydedilemedi'), t('İnternet bağlantını kontrol et.'));
    }
  };

  const onMessage = (m) => {
    if (!m) return;
    if (m.type === 'ready') {
      markReady();
      return;
    }
    if (m.type === 'frames') {
      frames.current = { fps: m.fps, frames: m.frames, ft_p50: m.ft_p50, ft_p95: m.ft_p95, jank: m.jank, freezes: m.freezes };
      return;
    }
    if (m.type === 'freeze') {
      reportGameFreeze(id, m.ms);
      return;
    }
    if (m.type === 'error') {
      reportGameError(id, m.message);
      return;
    }
    if (m.type === 'exit') {
      if (router.canGoBack()) router.back();
      else router.replace('/games');
    }
    else if (m.type === 'score') {
      noteGameRound(id, m.score);
      sendScore(m.score);
    }
    else if (m.type === 'haptic' && haptics) haptic(m.style);
    else if (m.type === 'muted') useAppStore.getState().setPrefs({ muted: !!m.muted });
  };

  if (!html) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, backgroundColor: colors.surfaceInverse }}>
        <T v="title" accessibilityRole="header" style={{ color: colors.textOnInverse }}>{t('Oyun bulunamadı')}</T>
        <T v="footnote" style={{ color: colors.textOnInverseSecondary, marginTop: space.xs, textAlign: 'center' }}>{t('Bu oyun şu an kullanılamıyor.')}</T>
        <Button title={t('Oyunlara dön')} variant="inverse" small onPress={() => router.replace('/games')} style={{ marginTop: space.lg }} />
      </View>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: colors.forest }}>
      <ScreenStatusBar style="light" hidden />
      <GameView
        ref={view}
        html={html}
        onMessage={onMessage}
        onLoad={() => {
          session.current?.loaded(true);
          clearTimeout(fallback.current);
          fallback.current = setTimeout(markReady, 1200);
        }}
        onLoadError={(reason) => session.current?.loaded(false, reason)}
      />
      <LoadingCover title={meta?.title || meta?.name} visible={!ready} />
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { backgroundColor: colors.forest, alignItems: 'center', justifyContent: 'center', padding: space.xl },
  coverEyebrow: { color: colors.gilt, letterSpacing: 2.4, marginBottom: space.xs },
  coverTitle: { color: colors.textOnInverse, fontFamily: fonts.serif, textAlign: 'center' },
});
