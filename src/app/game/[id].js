import { useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import ScreenStatusBar from '../../components/ScreenStatusBar';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GAME_HTML } from '../../games/html';
import GameView from '../../components/GameView';
import { beginGameSession } from '../../lib/health/healthOps';
import { getLoyaltyItem } from '../../lib/loyaltyItem';
import { toast } from '../../lib/toast';
import { noteGameRound, useGameSession } from '../../lib/gameSession';
import { submitScore, useApp, useAppStore } from '../../state/AppState';
import { useCatalog } from '../../state/catalog';
import { colors, space } from '../../theme';
import { Button, T, haptic } from '../../components/ui';

const escapeHtml = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export default function GameScreen() {
  const { id } = useLocalSearchParams();
  const insets = useSafeAreaInsets();
  const { best, muted, haptics } = useApp();
  const { games } = useCatalog();
  // Panelden kapatılan oyun açılmaz.
  const active = games.some((g) => g.id === id);
  const raw = active ? GAME_HTML[id] : null;

  // Uygulama Sağlığı: oyun oturumu (yükleme süresi/hatası, süre, skor sonucu).
  const session = useRef(null);
  useEffect(() => {
    if (!raw || typeof id !== 'string') return undefined;
    const s = beginGameSession(id);
    session.current = s;
    return () => s.end();
  }, [raw, id]);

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
      if (r?.ok) {
        if (r.improved) toast.success('Yeni ay rekorun!', r.rank ? `Bu ay ${r.rank}. sıradasın.` : 'Skorun tabloya işlendi.');
      } else if (r?.code === 'rate_limited') {
        toast.info('Biraz mola', 'Kısa sürede çok fazla skor gönderildi. Birazdan tekrar oyna.');
      } else if (r?.code === 'invalid_score') {
        toast.error('Skor kaydedilmedi', 'Bu skor geçerli sayılmadı.');
      }
    } catch {
      toast.error('Skor kaydedilemedi', 'İnternet bağlantını kontrol et.');
    }
  };

  const onMessage = (m) => {
    if (!m) return;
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
        <T v="title" accessibilityRole="header" style={{ color: colors.textOnInverse }}>Oyun bulunamadı</T>
        <T v="footnote" style={{ color: colors.textOnInverseSecondary, marginTop: space.xs, textAlign: 'center' }}>Bu oyun şu an kullanılamıyor.</T>
        <Button title="Oyunlara dön" variant="inverse" small onPress={() => router.replace('/games')} style={{ marginTop: space.lg }} />
      </View>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: colors.forest }}>
      <ScreenStatusBar style="light" hidden />
      <GameView
        html={html}
        onMessage={onMessage}
        onLoad={() => session.current?.loaded(true)}
        onLoadError={(reason) => session.current?.loaded(false, reason)}
      />
    </View>
  );
}
