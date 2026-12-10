/**
 * Anasayfa "Duyurular" deposu (Koordinat home_content.announcements karşılığı).
 * Kaynak: public.home_announcements (anon yalnız aktif satırları okur; panel: Anasayfa İçeriği → Duyurular).
 * İçerik Takvimi'yle planlanan pencere (starts_at / ends_at) dışındaki duyuru gösterilmez.
 * Son başarılı yanıt cihazda önbelleklenir; çevrimdışıyken önbellek gösterilir.
 * "Nasıl Çalışır" kartı herkese açık ayardan gelir: catalog.publicSettings['home.how_it_works'].
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

import { isSupabaseConfigured, supabase } from '../lib/supabase';

const CACHE_KEY = 'serenity_home_announcements_v1';

export const liveAnnouncements = (list, now = new Date()) =>
  (list || []).filter((a) => (!a.startsAt || new Date(a.startsAt) <= now) && (!a.endsAt || new Date(a.endsAt) > now));

export const useHomeContentStore = create((set, get) => ({
  announcements: [],
  loadedAt: 0,
  refreshing: false,

  async hydrate() {
    try {
      const raw = await AsyncStorage.getItem(CACHE_KEY);
      const cached = raw ? JSON.parse(raw) : null;
      if (Array.isArray(cached) && !get().loadedAt) set({ announcements: cached });
    } catch {
      // bozuk önbellek
    }
  },

  async refresh({ force = false } = {}) {
    if (!isSupabaseConfigured || get().refreshing) return false;
    if (!force && Date.now() - get().loadedAt < 60_000) return false;
    set({ refreshing: true });
    try {
      const { data, error } = await supabase
        .from('home_announcements')
        .select('id, title, text, icon, starts_at, ends_at, sort')
        .eq('is_active', true)
        .order('sort', { ascending: true })
        .order('id', { ascending: true });
      if (error) throw error;
      const announcements = (data || []).map((a) => ({ id: a.id, title: a.title, text: a.text, icon: a.icon, startsAt: a.starts_at, endsAt: a.ends_at }));
      set({ announcements, loadedAt: Date.now(), refreshing: false });
      AsyncStorage.setItem(CACHE_KEY, JSON.stringify(announcements)).catch(() => {});
      return true;
    } catch {
      set({ refreshing: false });
      return false;
    }
  },
}));
