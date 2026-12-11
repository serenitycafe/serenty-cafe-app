/**
 * Fal modülünün günlük ritüeli: her gün geri dönmek için küçük, ücretsiz ve anında açılan içerik.
 *
 * - Günün Kartı: kullanıcıya ve güne bağlı (gün içinde hep aynı kart). Açılınca seri (streak) sayılır.
 * - Ay evresi: astronomik hesap (ağ yok). Her evrenin kısa bir ritüel önerisi var.
 * - Burç: profildeki doğum tarihinden.
 * - Sabah hatırlatması: isteğe bağlı yerel bildirim (her gün 09:30) → /fal.
 * Hepsi cihazda tutulur (AsyncStorage); sunucuya / yapay zekâya gitmez, fal hakkı harcamaz.
 */
import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { create } from 'zustand';

import { TAROT_CARDS } from './fal';
import { DAILY_TEXT } from './tarotDeck';
import { ensureNotificationPermission } from './notify';

const KEY = 'serenity_daily_ritual_v1';

// --------------------------------------------------------------------------------- tarih
const pad = (n) => String(n).padStart(2, '0');
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const yesterdayKey = () => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return dayKey(d);
};

// --------------------------------------------------------------------------------- günün kartı
function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Kullanıcıya ve güne özel kart (gün içinde değişmez). */
export function cardOfDay(userId, day = dayKey()) {
  const card = TAROT_CARDS[hash(`${userId || 'guest'}:${day}`) % TAROT_CARDS.length];
  return { ...card, ...(DAILY_TEXT[card.key] || {}) };
}

// --------------------------------------------------------------------------------- ay evresi
const SYNODIC = 29.530588853;
const NEW_MOON_REF = Date.UTC(2000, 0, 6, 18, 14);
const PHASES = [
  { max: 1.84, name: 'Yeni Ay', tip: 'Niyet zamanı: dileğini bir kâğıda yaz, katla ve sakla.' },
  { max: 5.53, name: 'Büyüyen Hilal', tip: 'Tohum ekme zamanı: dileğin için bugün küçük bir adım at.' },
  { max: 9.22, name: 'İlk Dördün', tip: 'Harekete geç: önüne çıkan engeli kararlılıkla aş.' },
  { max: 12.91, name: 'Şişkin Ay', tip: 'Sabırla besle: emeğini sürdür, sonuç çok yakın.' },
  { max: 16.61, name: 'Dolunay', tip: 'Kutlama ve bırakma: sana yük olanı bu gece serbest bırak.' },
  { max: 20.3, name: 'Küçülen Ay', tip: 'Şükran zamanı: bugün minnettar olduğun üç şeyi say.' },
  { max: 23.99, name: 'Son Dördün', tip: 'Arınma: eşyalarını, zihnini ve takvimini sadeleştir.' },
  { max: 27.68, name: 'Küçülen Hilal', tip: 'Dinlenme zamanı: kendine alan aç, yavaşla.' },
  { max: 99, name: 'Yeni Ay', tip: 'Niyet zamanı: dileğini bir kâğıda yaz, katla ve sakla.' },
];

/** { age (gün), fraction (0–1 döngü), illumination (0–1), name, tip, waxing } */
export function moonPhase(date = new Date()) {
  let age = ((date.getTime() - NEW_MOON_REF) / 86400000) % SYNODIC;
  if (age < 0) age += SYNODIC;
  const fraction = age / SYNODIC;
  const illumination = (1 - Math.cos(2 * Math.PI * fraction)) / 2;
  const p = PHASES.find((x) => age < x.max) || PHASES[0];
  return { age, fraction, illumination, name: p.name, tip: p.tip, waxing: fraction < 0.5 };
}

// --------------------------------------------------------------------------------- burç
const SIGNS = [
  ['Oğlak', 1, 19], ['Kova', 2, 18], ['Balık', 3, 20], ['Koç', 4, 19], ['Boğa', 5, 20], ['İkizler', 6, 20],
  ['Yengeç', 7, 22], ['Aslan', 8, 22], ['Başak', 9, 22], ['Terazi', 10, 22], ['Akrep', 11, 21], ['Yay', 12, 21], ['Oğlak', 12, 31],
];
export function zodiacOf(birthDate) {
  if (!birthDate) return null;
  const d = new Date(birthDate);
  if (Number.isNaN(d.getTime())) return null;
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const s = SIGNS.find(([, mm, dd]) => m < mm || (m === mm && day <= dd));
  return s ? s[0] : null;
}

// --------------------------------------------------------------------------------- durum (cihazda)
const DEFAULT = { revealedDay: null, streak: 0, best: 0, total: 0, reminder: false, focus: null };

export const useRitualStore = create((set, get) => ({
  ...DEFAULT,
  loaded: false,
  async load() {
    if (get().loaded) return;
    try {
      const raw = await AsyncStorage.getItem(KEY);
      set({ ...DEFAULT, ...(raw ? JSON.parse(raw) : {}), loaded: true });
    } catch {
      set({ loaded: true });
    }
  },
  persist() {
    const { revealedDay, streak, best, total, reminder, focus } = get();
    AsyncStorage.setItem(KEY, JSON.stringify({ revealedDay, streak, best, total, reminder, focus })).catch(() => {});
  },
  /** Günün kartı açıldı: seri güncellenir (dün açıldıysa +1, aksi halde 1). */
  reveal() {
    const today = dayKey();
    const s = get();
    if (s.revealedDay === today) return;
    const streak = s.revealedDay === yesterdayKey() ? s.streak + 1 : 1;
    set({ revealedDay: today, streak, best: Math.max(s.best, streak), total: s.total + 1 });
    get().persist();
  },
  setFocus(focus) {
    set({ focus: get().focus === focus ? null : focus });
    get().persist();
  },
  async setReminder(on) {
    if (on) {
      const ok = await ensureNotificationPermission();
      if (!ok) return false;
      await scheduleReminder();
    } else {
      await cancelReminder();
    }
    set({ reminder: on });
    get().persist();
    return true;
  },
}));

/** Bugün açıldı mı + seri (dün açılmadıysa seri bozulmuş sayılır). */
export function useDailyRitual() {
  const s = useRitualStore();
  useEffect(() => {
    s.load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const today = dayKey();
  const revealedToday = s.revealedDay === today;
  const alive = revealedToday || s.revealedDay === yesterdayKey();
  return { ...s, revealedToday, streak: alive ? s.streak : 0 };
}

// --------------------------------------------------------------------------------- hatırlatma
const REMINDER_ID = 'serenity-daily-card';
async function scheduleReminder() {
  if (Platform.OS === 'web') return;
  await cancelReminder();
  await Notifications.scheduleNotificationAsync({
    identifier: REMINDER_ID,
    content: { title: 'Günün kartı seni bekliyor ✦', body: 'Kartını aç, günün enerjisini ve olumlamanı öğren.', data: { href: '/fal' } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: 9, minute: 30 },
  });
}
async function cancelReminder() {
  if (Platform.OS === 'web') return;
  await Notifications.cancelScheduledNotificationAsync(REMINDER_ID).catch(() => {});
}

/** Yeniden render için saat (gece yarısı gün değişince kart yenilensin). */
export function useToday() {
  const [day, setDay] = useState(dayKey());
  const tick = useCallback(() => setDay(dayKey()), []);
  useEffect(() => {
    const t = setInterval(tick, 60 * 1000);
    return () => clearInterval(t);
  }, [tick]);
  return day;
}
