/**
 * Oyun lobisi: panelden yüklenen görseller ve ödül dönemi (Koordinat app/games/index.js → artUrl,
 * game_award_period). Sunucu: supabase/migrations/20261212100100_fal_quests.sql.
 *
 *   app_settings 'games.art'  { reward, <oyun id> } → görsel adresi (yoksa gömülü afiş)
 *   game_award_period()       { period_start, next_run_at } → ödülün dağıtılacağı an (geri sayım)
 *
 * Son değer cihazda saklanır; ekran ilk karede önbellekle çizilir, ağ arkada tazeler.
 */
import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';

import { isSupabaseConfigured, supabase } from './supabase';

const CACHE_KEY = 'serenity_game_lobby_v1';
let cache = null; // { art, period, at }
const listeners = new Set();

function publish(next) {
  cache = next;
  listeners.forEach((fn) => fn(next));
  AsyncStorage.setItem(CACHE_KEY, JSON.stringify(next)).catch(() => {});
}

async function hydrate() {
  if (cache) return;
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    if (raw && !cache) publish(JSON.parse(raw));
  } catch {
    // bozuk önbellek
  }
}

let inflight = null;
export function refreshGameLobby({ force = false } = {}) {
  if (!isSupabaseConfigured) return Promise.resolve(cache);
  if (!force && cache?.at && Date.now() - cache.at < 60_000) return Promise.resolve(cache);
  if (inflight) return inflight;
  inflight = Promise.all([
    supabase.from('app_settings').select('value').eq('key', 'games.art').maybeSingle(),
    supabase.rpc('game_award_period'),
  ])
    .then(([art, period]) => {
      const next = {
        art: !art.error && art.data?.value && typeof art.data.value === 'object' ? art.data.value : cache?.art || {},
        period: !period.error && period.data ? period.data : cache?.period || null,
        at: Date.now(),
      };
      publish(next);
      return next;
    })
    .catch(() => cache)
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** { art, period, artFor(key), daysLeft } */
export function useGameLobby() {
  const [state, setState] = useState(cache);
  useEffect(() => {
    listeners.add(setState);
    hydrate();
    return () => listeners.delete(setState);
  }, []);
  useFocusEffect(
    useCallback(() => {
      refreshGameLobby();
    }, []),
  );
  const art = state?.art || {};
  const next = state?.period?.next_run_at ? Date.parse(state.period.next_run_at) : null;
  const start = state?.period?.period_start ? Date.parse(state.period.period_start) : null;
  return {
    art,
    period: state?.period || null,
    /** Panelden yüklenmiş görsel ({ uri }) ya da null */
    artFor: (key) => (typeof art[key] === 'string' && /^https:\/\//.test(art[key]) ? { uri: art[key] } : null),
    /** Ödül dağıtımına kalan gün (bilinmiyorsa null) */
    daysLeft: next ? Math.max(0, Math.ceil((next - Date.now()) / 86400000)) : null,
    /** Dönemin geçen kısmı 0–1 (bilinmiyorsa null) */
    elapsed: next && start && next > start ? Math.max(0, Math.min(1, (Date.now() - start) / (next - start))) : null,
    nextRunAt: next,
  };
}
