/**
 * Fal & Günlük Görev — istemci katmanı (Koordinat config/falTheme.js + config/quests.js + app/fal/_tarotCards.js).
 *
 * Sunucu (supabase/migrations/20261212100100_fal_quests.sql):
 *   fal_status()         → { enabled, types, daily_free, used_today, free_left, credits, persona, busy, last }
 *   fal_readings         → kendi tamamlanmış falların (RLS)
 *   get_quest_status()   → { enabled, reward_credits, claimed_today, fal_today, stamp_today, game_today, credits }
 *   claim_daily_quest()  → { ok, already, reward, credits } | { ok:false, code }
 * Edge function: fal-analyze (OpenAI). Fincan fotoğrafı cihazdan çıkmaz; yalnız ritüel.
 * Ayarlar panelden (Ayarlar → Oyun & Fal → Fal & Görev) app_settings fal.* / quests.* ile yönetilir.
 */
import { useCallback, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';

import { ApiError, MESSAGES, rpc, run, toApiError } from './api';
import { isSupabaseConfigured, supabase } from './supabase';
import { fillItem } from './loyaltyItem';

export const FAL_TYPES = {
  coffee: {
    key: 'coffee',
    title: 'Kahve Falı',
    short: 'Kahve',
    desc: 'Fincanını kapat, telvenin anlattığını okuyalım',
    icon: 'coffee',
    route: '/fal/coffee',
  },
  tarot: {
    key: 'tarot',
    title: 'Tarot',
    short: 'Tarot',
    desc: 'Üç kart seç: geçmiş, şimdi ve gelecek',
    icon: 'layers',
    route: '/fal/tarot',
  },
};

export const DEFAULT_PERSONA = {
  name: 'Defne',
  title: 'Serenity Falcısı',
  welcome: 'Kahveni iç, fincanını kapat; telvenin anlattığını birlikte okuyalım.',
};

// Yorumun özet puanları (fal-analyze summary)
export const SUMMARY_AXES = [
  { key: 'love', label: 'Aşk', icon: 'heart' },
  { key: 'career', label: 'Kariyer', icon: 'target' },
  { key: 'money', label: 'Para', icon: 'coins' },
  { key: 'family', label: 'Aile', icon: 'house' },
  { key: 'luck', label: 'Şans', icon: 'sparkles' },
];

// İsteğe bağlı kişiselleştirme (fal-analyze RELATIONSHIP_LABELS / TOPIC_LABELS ile aynı anahtarlar)
export const FAL_PREFS = {
  relationship: [
    { key: 'single', label: 'Bekar' },
    { key: 'relationship', label: 'İlişkim var' },
    { key: 'married', label: 'Evli' },
    { key: 'complicated', label: 'Karışık' },
  ],
  curiousTopic: [
    { key: 'love', label: 'Aşk' },
    { key: 'money', label: 'Para' },
    { key: 'career', label: 'Kariyer' },
    { key: 'family', label: 'Aile' },
  ],
};

// 22 Büyük Arkana — ad, kısa anlam (UI + yorum bağlamı), Roma rakamı, ikon (Serenity çizgisel seti).
export const TAROT_CARDS = [
  { key: 'fool', no: '0', name: 'Deli', meaning: 'yeni başlangıç, özgürlük, macera', icon: 'route' },
  { key: 'magician', no: 'I', name: 'Büyücü', meaning: 'güç, yaratıcılık, irade', icon: 'sparkles' },
  { key: 'high-priestess', no: 'II', name: 'Yüksek Rahibe', meaning: 'sezgi, sır, iç ses', icon: 'moon' },
  { key: 'empress', no: 'III', name: 'İmparatoriçe', meaning: 'bereket, şefkat, bolluk', icon: 'flower-2' },
  { key: 'emperor', no: 'IV', name: 'İmparator', meaning: 'otorite, istikrar, düzen', icon: 'crown' },
  { key: 'hierophant', no: 'V', name: 'Aziz', meaning: 'gelenek, rehberlik, inanç', icon: 'key-round' },
  { key: 'lovers', no: 'VI', name: 'Aşıklar', meaning: 'aşk, uyum, seçim', icon: 'heart' },
  { key: 'chariot', no: 'VII', name: 'Savaş Arabası', meaning: 'kararlılık, zafer, kontrol', icon: 'navigation' },
  { key: 'strength', no: 'VIII', name: 'Güç', meaning: 'cesaret, sabır, iç güç', icon: 'flame' },
  { key: 'hermit', no: 'IX', name: 'Ermiş', meaning: 'iç arayış, bilgelik, yalnızlık', icon: 'mountain' },
  { key: 'wheel-of-fortune', no: 'X', name: 'Kader Çarkı', meaning: 'değişim, şans, döngü', icon: 'ferris-wheel' },
  { key: 'justice', no: 'XI', name: 'Adalet', meaning: 'denge, doğruluk, sonuç', icon: 'shield-check' },
  { key: 'hanged-man', no: 'XII', name: 'Asılan Adam', meaning: 'teslimiyet, farklı bakış, bekleyiş', icon: 'hourglass' },
  { key: 'death', no: 'XIII', name: 'Ölüm', meaning: 'dönüşüm, bitiş, yeni sayfa', icon: 'leaf' },
  { key: 'temperance', no: 'XIV', name: 'Denge', meaning: 'uyum, sabır, ölçü', icon: 'glass-water' },
  { key: 'devil', no: 'XV', name: 'Şeytan', meaning: 'bağımlılık, tutku, gölge', icon: 'ghost' },
  { key: 'tower', no: 'XVI', name: 'Kule', meaning: 'ani değişim, uyanış, sarsıntı', icon: 'zap' },
  { key: 'star', no: 'XVII', name: 'Yıldız', meaning: 'umut, ilham, şifa', icon: 'star' },
  { key: 'moon', no: 'XVIII', name: 'Ay', meaning: 'sezgi, belirsizlik, rüyalar', icon: 'moon' },
  { key: 'sun', no: 'XIX', name: 'Güneş', meaning: 'başarı, neşe, aydınlık', icon: 'sun' },
  { key: 'judgement', no: 'XX', name: 'Mahkeme', meaning: 'yeniden doğuş, karar, uyanış', icon: 'megaphone' },
  { key: 'world', no: 'XXI', name: 'Dünya', meaning: 'tamamlanma, başarı, bütünlük', icon: 'gem' },
];

export const TAROT_POSITIONS = [
  { key: 'past', label: 'Geçmiş', desc: 'Seni buraya getiren enerji' },
  { key: 'present', label: 'Şimdi', desc: 'Şu anki durumun' },
  { key: 'future', label: 'Gelecek', desc: 'Yolun nereye gidiyor' },
];

export const tarotByKey = (key) => TAROT_CARDS.find((c) => c.key === key) || null;
export const tarotByName = (name) => TAROT_CARDS.find((c) => c.name === name) || null;

export function shuffledDeck() {
  const a = [...TAROT_CARDS];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------------------------------------------------------------------------------------------
// Sunucu çağrıları
// ---------------------------------------------------------------------------------------------

const FAL_ERRORS = {
  daily_limit: 'Bugünkü fal hakkını kullandın. Günlük görevi tamamlayarak ya da arkadaşını davet ederek yeni hak kazanabilirsin.',
  busy: 'Önceki falın hâlâ hazırlanıyor, birazdan tekrar dene.',
  fal_disabled: 'Fal şu an kapalı.',
  fal_type_disabled: 'Bu fal türü şu an kapalı.',
  not_configured: 'Falcımız şu an hazırlanıyor. Biraz sonra tekrar dene.',
  ai_failed: 'Yorum üretilemedi, tekrar dene. Hakkın iade edildi.',
  invalid_cards: 'Üç kart seçmelisin.',
};

export const fetchFalStatus = () => rpc('fal_status');

/** Kendi falların (yeniden eskiye). */
export const fetchFalHistory = (limit = 30) =>
  run(supabase.from('fal_readings').select('id, fal_type, summary, cards, created_at').order('created_at', { ascending: false }).limit(limit));

export const fetchFalReading = (id) =>
  run(supabase.from('fal_readings').select('id, fal_type, summary, content, cards, is_free, created_at').eq('id', id).maybeSingle());

/**
 * Fal yorumu ister (edge function). Döner: reading { id, fal_type, summary, content, cards, created_at }.
 * İş hataları ApiError(code) olarak fırlar (daily_limit, busy …).
 */
// "Bugün neyi merak ediyorsun?" niyeti → fal-analyze body.focus (sunucu anahtarları doğrular)
export const FOCUS_OPTIONS = [
  { key: 'love', label: 'Aşk', icon: 'heart' },
  { key: 'career', label: 'Kariyer', icon: 'target' },
  { key: 'money', label: 'Para', icon: 'coins' },
  { key: 'family', label: 'Aile', icon: 'house' },
  { key: 'general', label: 'Genel', icon: 'sparkles' },
];

export async function analyzeFal({ falType, cards, prefs, focus }) {
  if (!isSupabaseConfigured) throw new ApiError('not_configured', MESSAGES.not_configured);
  const call = supabase.functions.invoke('fal-analyze', { body: { falType, cards: cards || undefined, prefs: prefs || undefined, focus: focus || undefined } });
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new ApiError('timeout')), 65000);
  });
  try {
    const { data, error } = await Promise.race([call, timeout]);
    if (error) {
      let body = null;
      try {
        body = await error.context?.json?.();
      } catch {
        // gövde JSON değil
      }
      const code = body?.code;
      if (code === 'not_authenticated') throw toApiError({ message: 'not_authenticated' });
      if (code) throw new ApiError(code, FAL_ERRORS[code] || body?.message || MESSAGES.server);
      if (error.name === 'FunctionsFetchError') throw new ApiError('network');
      throw new ApiError('server', body?.message || MESSAGES.server);
    }
    if (!data?.ok || !data.reading) throw new ApiError(data?.code || 'server', FAL_ERRORS[data?.code] || data?.message || MESSAGES.server);
    return data.reading;
  } catch (e) {
    throw e instanceof ApiError ? e : toApiError(e);
  } finally {
    clearTimeout(timer);
  }
}

export const fetchQuestStatus = () => rpc('get_quest_status');

const QUEST_ERRORS = {
  quests_disabled: 'Günlük görev şu an kapalı.',
  need_fal: 'Önce bugünkü falını çekmelisin.',
  need_stamp: 'Bugün bir {urun} alıp yaprak kazanmalısın.',
  need_game: 'Bugün bir oyun oynamalısın.',
};
export async function claimQuest() {
  const r = await rpc('claim_daily_quest');
  if (r && r.ok === false) throw new ApiError(r.code, fillItem(QUEST_ERRORS[r.code]) || MESSAGES.server);
  return r;
}

// ---------------------------------------------------------------------------------------------
// Hook'lar
// ---------------------------------------------------------------------------------------------

/** Ekran odaklandıkça sunucudan tazelenen veri. load: () => Promise */
function useFocusLoad(load) {
  const [state, setState] = useState({ loading: true, data: null, error: null });
  const reload = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await load();
      setState({ loading: false, data, error: null });
      return data;
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: e }));
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );
  return { ...state, reload };
}

export const useFalStatus = () => useFocusLoad(fetchFalStatus);
export const useQuestStatus = () => useFocusLoad(fetchQuestStatus);
export const useFalHistory = (limit = 30) => useFocusLoad(() => fetchFalHistory(limit));

const PREFS_KEY = 'serenity_fal_prefs_v1';
export async function loadFalPrefs() {
  try {
    const raw = await AsyncStorage.getItem(PREFS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}
export async function saveFalPrefs(prefs) {
  try {
    await AsyncStorage.setItem(PREFS_KEY, JSON.stringify(prefs || {}));
  } catch {
    // kritik değil
  }
}

/** "3 Ara 2026 · 14:05" */
export function falDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
