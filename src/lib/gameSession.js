/**
 * Oyun ölçümü (panel: Analiz → Oyunlar → oyun detayı; Koordinat app/games/_session.js karşılığı).
 *
 * İki olay app_events'e yazılır (src/lib/analytics.js kuyruğu, kişisel veri yok):
 *   game_round         { game, score, duration_s }  — her tur bitişinde (oyun "score" mesajı)
 *   game_session_ended { game, duration_s, rounds, exit: back|background, hour }
 *     ekran ODAKLANINCA başlar; ekrandan çıkılınca ya da uygulama arka plana atılınca biter.
 * Kararlar (Koordinat ile aynı): arka plan = çıkış (öne dönülürse yeni oturum), 2 sn'den kısa ve
 * 4 saatten uzun oturumlar yazılmaz, rounds = bu oturumdaki tur sayısı (0 = oynamadan çıktı).
 * Tur süresi: oturum başından ya da önceki turun bitişinden bu yana geçen süre.
 */
import { useCallback } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';

import { flushAnalytics, track } from './analytics';

const MIN_SESSION_MS = 2000;
const MAX_SESSION_MS = 4 * 60 * 60 * 1000;
const MAX_ROUND_S = 2 * 60 * 60;

let current = null; // { game, startedAt, roundStart, rounds }

/** Bir tur bitti (oyun skor gönderdi). */
export function noteGameRound(game, score) {
  const now = Date.now();
  const s = current && current.game === game ? current : null;
  const from = s ? s.roundStart : now;
  const duration = Math.round((now - from) / 1000);
  if (s) {
    s.rounds += 1;
    s.roundStart = now;
  }
  const n = Math.floor(Number(score));
  track('game_round', {
    game: String(game).slice(0, 40),
    score: Number.isFinite(n) && n >= 0 ? n : 0,
    ...(duration > 0 && duration <= MAX_ROUND_S ? { duration_s: duration } : null),
  });
}

/** Oyun ekranında çağrılır: ekran oturumunu ölçer. */
export function useGameSession(game) {
  useFocusEffect(
    useCallback(() => {
      if (typeof game !== 'string' || !game) return undefined;
      const begin = () => {
        const now = Date.now();
        current = { game, startedAt: now, roundStart: now, rounds: 0 };
      };
      const end = (exit) => {
        const s = current;
        if (!s || s.game !== game) return;
        current = null;
        const ms = Date.now() - s.startedAt;
        if (ms < MIN_SESSION_MS || ms > MAX_SESSION_MS) return;
        track('game_session_ended', {
          game: game.slice(0, 40),
          duration_s: Math.round(ms / 1000),
          rounds: s.rounds,
          exit,
          hour: new Date(s.startedAt).getHours(),
        });
        // Arka planda zamanlayıcılar durur — kuyruğu şimdi gönder.
        if (exit === 'background') flushAnalytics();
      };
      begin();
      const sub = AppState.addEventListener('change', (st) => {
        if (st === 'background') end('background');
        else if (st === 'active' && !current) begin();
      });
      return () => {
        sub.remove();
        end('back');
      };
    }, [game]),
  );
}
