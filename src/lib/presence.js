// "Şu an mekânda kaç kişi var" — son N dakikada kasada QR okutanlar (N panelden: presence_settings).
// Veri: my_presence (sayı + kendi durumum) · qr_presence (maskeli adlarla liste).
//
// Tek paylaşılan durum: damga kartındaki rozet ve liste ekranı aynı sayıyı gösterir.
// Tazeleme: ekran odaktayken ve uygulama ön plandayken 60 sn'de bir; ön plana dönünce hemen.
// Üst üste çağrı yok (süren istek paylaşılır).
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { create } from 'zustand';
import { rpc } from './api';
import { useSession } from './session';

const POLL_MS = 60_000;

export const usePresenceStore = create(() => ({ people: 0, active: false, expiresAt: null, windowMinutes: null }));

let inflight = null;
export function refreshPresence() {
  if (inflight) return inflight;
  inflight = rpc('my_presence')
    .then((r) => {
      if (!r || typeof r !== 'object') return;
      const next = { people: Number(r.people) || 0, active: !!r.active, expiresAt: r.expires_at || null, windowMinutes: Number(r.window_minutes) || null };
      const prev = usePresenceStore.getState();
      if (prev.people !== next.people || prev.active !== next.active || prev.expiresAt !== next.expiresAt) usePresenceStore.setState(next);
    })
    .catch(() => {})
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** Sayıyı canlı tutar (giriş yapmışken). Bileşen monte olduğu sürece 60 sn'de bir tazeler. */
export function usePresence() {
  const signedIn = useSession((s) => s.status === 'signedIn');
  const state = usePresenceStore();
  useEffect(() => {
    if (!signedIn) {
      usePresenceStore.setState({ people: 0, active: false, expiresAt: null });
      return undefined;
    }
    refreshPresence();
    let fg = AppState.currentState === 'active';
    const id = setInterval(() => {
      if (fg) refreshPresence();
    }, POLL_MS);
    const sub = AppState.addEventListener('change', (st) => {
      const now = st === 'active';
      if (now && !fg) refreshPresence();
      fg = now;
    });
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, [signedIn]);
  return signedIn ? state : { people: 0, active: false, expiresAt: null, windowMinutes: null };
}

/** Liste (maskeli adlar). Hata durumunda promise reddedilir — çağıran "boş" ile "hata"yı ayırır. */
export function fetchPresenceList() {
  return rpc('qr_presence').then((rows) => (Array.isArray(rows) ? rows : []));
}
