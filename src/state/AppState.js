/**
 * Uygulama durumu (sunucu destekli).
 *
 * - Kişisel veriler (kart, ödüller, geçmiş, kuponlar, favoriler, oyun skorları, rozet ölçütleri) yalnız sunucudan gelir:
 *   get_my_state tek çağrıda hepsini döndürür (lib/session.js çağırır). Cihazda yalnız son durumun önbelleği tutulur,
 *   böylece uygulama çevrimdışı da açılır; değerli alanlar istemcide asla değiştirilmez.
 * - Cihaz tercihleri (onboarding görüldü, ses, titreşim) yerel kalır.
 * - Ekranlar useApp() ile okur; eylemler sunucu RPC'lerini çağırır ve hata koduyla döner.
 */
import { useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

import { isNetworkError, rpc, run } from '../lib/api';
import { noteScoreOutcome, withOp } from '../lib/health/healthOps';
import { supabase } from '../lib/supabase';
import { fillItem } from '../lib/loyaltyItem';
import { tierFor, useCatalogStore } from './catalog';
import { setHapticsEnabled } from '../components/ui';
import { LOCALE, isEN, t, tp } from '../i18n';

const PREFS_KEY = 'serenity_prefs_v1';
const CACHE_KEY = 'serenity_me_v1';

const emptyServer = {
  userId: null,
  profile: null,
  account: { stamps: 0, rewards: 0, total_coffee: 0, rewards_redeemed: 0 },
  favorites: [],
  events: [],
  coupons: [],
  wheelNextAt: null,
  best: {},
  metrics: {},
  giftRecipients: [],
  invitees: [],
  giftsReceived: 0,
  unreadNotifications: 0,
  unreadFeedback: 0,
  clockSkew: 0, // sunucu saati − cihaz saati (ms)
  synced: false,
};

// loyalty_events.kind → geçmiş satır tipi
const EVENT_TYPE = {
  purchase: 'earn',
  reward_earned: 'full',
  reward_redeemed: 'redeem',
  reward_refund: 'admin',
  gift_sent: 'gift',
  gift_received: 'giftIn',
  referral: 'invite',
  game_prize: 'game',
  wheel_won: 'wheel',
  coupon_used: 'coupon',
  admin_adjust: 'admin',
  welcome: 'welcome',
};

function historyOf(events) {
  return (events || []).map((e) => {
    const parts = [];
    if (e.stamps_delta) parts.push(`${e.stamps_delta > 0 ? '+' : '-'}${tp(Math.abs(e.stamps_delta), '{n} yaprak', '{n} leaf', '{n} leaves')}`);
    if (e.rewards_delta) parts.push(`${e.rewards_delta > 0 ? '+' : '-'}${tp(Math.abs(e.rewards_delta), '{n} ücretsiz {urun}', '{n} free {urun}', '{n} free {urun.plural}')}`); // {urun}: history ekranında ödül ürünüyle doldurulur
    return {
      id: String(e.id),
      type: EVENT_TYPE[e.kind] || 'admin',
      kind: e.kind,
      title: e.title || t('Hareket'),
      sub: e.description || parts.join(' · '),
      stamps: e.stamps_delta || 0,
      rewards: e.rewards_delta || 0,
      at: e.created_at,
    };
  });
}

// Kupon ödül anlık görüntüsündeki panel metinleri ({urun…} yer tutucuları) doldurulur.
export const fillPrize = (p) => (p && typeof p === 'object' ? Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === 'string' ? fillItem(v) : v])) : p || null);

function couponsOf(rows) {
  return (rows || []).map((c) => ({
    id: c.id,
    prizeId: c.prize_id,
    prize: fillPrize(c.prize),
    wonAt: Date.parse(c.won_at),
    expiresAt: Date.parse(c.expires_at),
    usedAt: c.used_at ? Date.parse(c.used_at) : null,
  }));
}

export const useAppStore = create((set, get) => ({
  loaded: false,
  // Cihaz tercihleri
  onboarded: false,
  muted: false,
  haptics: true,
  tipsSeen: {}, // bu oturumda kapatılan ipuçları (kalıcı değil)
  ...emptyServer,

  async load() {
    try {
      const [prefs, cache] = await Promise.all([AsyncStorage.getItem(PREFS_KEY), AsyncStorage.getItem(CACHE_KEY)]);
      const p = prefs ? JSON.parse(prefs) : {};
      const c = cache ? JSON.parse(cache) : null;
      setHapticsEnabled(p.haptics !== false);
      set({
        onboarded: !!p.onboarded,
        muted: !!p.muted,
        haptics: p.haptics !== false,
        ...(c && c.userId ? { ...emptyServer, ...c, synced: false } : null),
        loaded: true,
      });
    } catch {
      set({ loaded: true });
    }
  },

  setPrefs(patch) {
    set(patch);
    const { onboarded, muted, haptics } = get();
    setHapticsEnabled(haptics);
    AsyncStorage.setItem(PREFS_KEY, JSON.stringify({ onboarded, muted, haptics })).catch(() => {});
  },

  applyServerState(s, userId) {
    const serverNow = Date.parse(s.server_now);
    const next = {
      userId,
      profile: s.profile || null,
      account: s.account || emptyServer.account,
      favorites: s.favorites || [],
      events: s.events || [],
      coupons: s.coupons || [],
      wheelNextAt: s.wheel_next_at || null,
      best: s.game_bests || {},
      metrics: s.metrics || {},
      giftRecipients: s.gift_recipients || [],
      invitees: s.invitees || [],
      giftsReceived: s.gifts_received || 0,
      unreadNotifications: s.unread_notifications || 0,
      unreadFeedback: s.unread_feedback || 0,
      clockSkew: Number.isFinite(serverNow) ? serverNow - Date.now() : 0,
    };
    set({ ...next, synced: true });
    AsyncStorage.setItem(CACHE_KEY, JSON.stringify(next)).catch(() => {});
  },

  patchAccount(row) {
    if (!row || row.user_id !== get().userId) return;
    set({ account: { ...get().account, ...row } });
  },

  patch(p) {
    set(typeof p === 'function' ? p(get()) : p);
  },

  wipe() {
    set({ ...emptyServer });
    AsyncStorage.removeItem(CACHE_KEY).catch(() => {});
  },
}));

// ---------------------------------------------------------------------------
// Eylemler (sunucu). Her biri { ok, code?, ... } döndürür ya da ApiError fırlatır.
// ---------------------------------------------------------------------------
const store = () => useAppStore.getState();
const resync = () => require('../lib/session').syncUser({ force: true, quiet: true });

export async function toggleFavorite(productId) {
  const { favorites, userId } = store();
  if (!userId) return;
  const has = favorites.includes(productId);
  store().patch({ favorites: has ? favorites.filter((x) => x !== productId) : [productId, ...favorites] });
  try {
    if (has) await run(supabase.from('user_favorites').delete().eq('user_id', userId).eq('product_id', productId));
    else await run(supabase.from('user_favorites').insert({ user_id: userId, product_id: productId }));
  } catch {
    // geri al
    store().patch({ favorites });
  }
}

export async function spinWheel() {
  const r = await withOp('wheel_spin', () => rpc('spin_wheel'));
  if (r?.ok) {
    store().patch((s) => ({ wheelNextAt: r.next_at, coupons: r.coupon ? [r.coupon, ...s.coupons] : s.coupons }));
    resync();
  } else if (r?.next_at) {
    store().patch({ wheelNextAt: r.next_at });
  }
  return r;
}

export async function claimQr(token, mode = 'stamp', couponId = null) {
  const op = mode === 'redeem' ? 'qr_redeem_free' : mode === 'coupon' ? 'qr_coupon' : 'qr_earn';
  const r = await withOp(op, () => rpc('claim_qr_token', { p_token: token, p_mode: mode, p_coupon: couponId }));
  if (r?.ok) await resync();
  return r;
}

export async function giftFreeCoffee(memberCode, note) {
  const r = await withOp('gift_send', () => rpc('gift_free_coffee', { p_member_code: memberCode, p_note: note || null }));
  if (r?.ok) await resync();
  return r;
}

export const lookupMember = (memberCode) => withOp('gift_lookup', () => rpc('lookup_member', { p_member_code: memberCode }));

export async function applyInviteCode(code) {
  const r = await rpc('apply_invite_code', { p_code: String(code || '').trim().toUpperCase() });
  if (r?.ok) await resync();
  return r;
}

// Skor kuyruğu (Koordinat blok-firtinasi dersi): ağ hatasında skor kaybolmaz, cihazda bekler ve
// bağlantı gelince (uygulama öne dönünce / oyun açılınca / sonraki skorda) sırayla gönderilir.
// Aylık tablo olduğu için yalnız AYNI ay içindeki ve 24 saatten genç kayıtlar gönderilir.
const SCORE_Q_KEY = 'serenity_score_queue_v1';
const SCORE_Q_MAX = 20;
const SCORE_Q_TTL = 24 * 60 * 60 * 1000;
const monthOf = (ts) => {
  const d = new Date(ts);
  return d.getFullYear() * 12 + d.getMonth();
};
async function readScoreQ() {
  try {
    const list = JSON.parse((await AsyncStorage.getItem(SCORE_Q_KEY)) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
async function writeScoreQ(list) {
  try {
    if (list.length) await AsyncStorage.setItem(SCORE_Q_KEY, JSON.stringify(list.slice(-SCORE_Q_MAX)));
    else await AsyncStorage.removeItem(SCORE_Q_KEY);
  } catch {
    // depolama yazılamadıysa kuyruk bu oturumla sınırlı kalır
  }
}
let scoreLock = Promise.resolve();
const withScoreLock = (fn) => {
  const p = scoreLock.then(fn, fn);
  scoreLock = p.catch(() => {});
  return p;
};

async function sendScore(gameId, n) {
  const r = await withOp('score_submit', () => rpc('submit_game_score', { p_game: gameId, p_score: n }), { game: gameId });
  if (r?.ok) store().patch((s) => ({ best: { ...s.best, [gameId]: r.best } }));
  return r;
}

/** Bekleyen skorları gönderir. Ağ yine yoksa kalanlar sonraki denemeye bırakılır. */
export function flushScoreQueue() {
  return withScoreLock(async () => {
    if (!store().userId) return 0;
    const now = Date.now();
    const list = (await readScoreQ()).filter((e) => now - e.at < SCORE_Q_TTL && monthOf(e.at) === monthOf(now));
    let sent = 0;
    while (list.length) {
      const e = list[0];
      try {
        await sendScore(e.game, e.score);
        sent += 1;
      } catch (err) {
        if (isNetworkError(err)) break; // hâlâ çevrimdışı
      }
      list.shift(); // gönderildi ya da kalıcı hata (tekrar denemenin anlamı yok)
    }
    await writeScoreQ(list);
    return sent;
  });
}

/**
 * Tur sonu skoru. Dönüş: sunucu yanıtı ({ ok, best, rank, improved } / { ok:false, code })
 * ya da ağ yoksa { ok:false, code:'queued' } — skor cihazda bekler, sonra gönderilir.
 */
export async function submitScore(gameId, score) {
  const n = Math.floor(score);
  try {
    const r = await withScoreLock(() => sendScore(gameId, n));
    noteScoreOutcome(gameId, r?.ok ? 'ok' : 'rejected');
    flushScoreQueue().catch(() => {});
    return r;
  } catch (e) {
    if (isNetworkError(e)) {
      await withScoreLock(async () => {
        const list = await readScoreQ();
        list.push({ game: gameId, score: n, at: Date.now() });
        await writeScoreQ(list);
      });
      noteScoreOutcome(gameId, 'queued');
      return { ok: false, code: 'queued' };
    }
    noteScoreOutcome(gameId, 'error');
    throw e;
  }
}

export const fetchLeaderboard = (gameId, limit = 50) => rpc('game_leaderboard', { p_game: gameId, p_month: null, p_limit: limit });

export async function updateProfile(fields) {
  const { userId } = store();
  if (!userId) return;
  const allowed = ['first_name', 'last_name', 'phone', 'birth_date', 'notification_prefs', 'show_on_leaderboard'];
  const patch = Object.fromEntries(Object.entries(fields).filter(([k]) => allowed.includes(k)));
  const rows = await run(supabase.from('profiles').update(patch).eq('id', userId).select().single());
  if (rows) store().patch((s) => ({ profile: { ...s.profile, ...rows } }));
  return rows;
}

export async function setMarketingConsent(on) {
  const r = await rpc('set_marketing_consent', { p_on: !!on });
  store().patch((s) => ({ profile: { ...s.profile, marketing_consent_at: on ? new Date().toISOString() : null } }));
  return r;
}

// ---------------------------------------------------------------------------
// Hook'lar
// ---------------------------------------------------------------------------

/** Ekranların kullandığı birleşik görünüm. */
/**
 * Kullanıcı verisi gösterilmeye hazır mı: sunucuyla eşitlendi ya da önbellekte profil var.
 * Ağ yoksa iskelette takılı kalmasın diye en geç 6 sn sonra hazır sayılır (önbellek/boş durum gösterilir).
 */
export function useUserReady() {
  const ready = useAppStore((s) => s.synced || !!s.profile);
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    if (ready) return undefined;
    const tm = setTimeout(() => setTimedOut(true), 6000);
    return () => clearTimeout(tm);
  }, [ready]);
  return ready || timedOut;
}

export function useApp() {
  const s = useAppStore();
  const tiers = useCatalogStore((c) => c.tiers);
  // Efektif seviye (rol / kişiye özel / öğrenci) — state/level.js (my_level). Döngüsel import olmasın diye geç yüklenir.
  const levelTier = require('./level').useLevelStore((l) => l.tier) || s.profile?.forced_tier || null;
  return useMemo(() => {
    const p = s.profile || {};
    const total = s.account?.total_coffee || 0;
    const { tier, nextTier } = tierFor(total, tiers, levelTier);
    const createdAt = p.created_at ? new Date(p.created_at) : null;
    const user = {
      id: s.userId,
      firstName: p.first_name || '',
      lastName: p.last_name || '',
      fullName: [p.first_name, p.last_name].filter(Boolean).join(' '),
      email: p.email || '',
      phone: p.phone || '',
      birthDate: p.birth_date || null,
      memberCode: p.member_code || '',
      inviteCode: p.invite_code || '',
      memberSince: createdAt ? createdAt.toLocaleDateString(LOCALE, { month: 'long', year: 'numeric' }) : '',
      notificationPrefs: p.notification_prefs || { campaign: true, loyalty: true, game: true },
      showOnLeaderboard: p.show_on_leaderboard !== false,
      marketing: !!p.marketing_consent_at,
      termsVersion: p.terms_version || null,
      role: p.role || 'customer',
      referredBy: p.referred_by || null,
      canApplyInvite: !p.referred_by && !p.referral_rewarded_at && total === 0,
      needsProfile: !!s.userId && s.synced && !p.first_name,
    };
    return {
      ...s,
      user,
      stamps: s.account?.stamps || 0,
      freeCoffees: s.account?.rewards || 0,
      totalCoffees: total,
      rewardsRedeemed: s.account?.rewards_redeemed || 0,
      history: historyOf(s.events),
      couponList: couponsOf(s.coupons),
      tier,
      nextTier,
      unread: s.unreadNotifications,
      set: s.setPrefs,
      toggleFavorite,
      markTipSeen: (id) => useAppStore.setState((x) => (x.tipsSeen[id] ? x : { tipsSeen: { ...x.tipsSeen, [id]: true } })),
    };
  }, [s, tiers, levelTier]);
}

/** Sunucu saatine göre şimdiki zaman (ms). */
export const serverNow = () => Date.now() + (useAppStore.getState().clockSkew || 0);

/**
 * Çark durumu: hak var mı, yeniden ne zaman, aktif (kullanılmamış, süresi geçmemiş) kuponlar.
 * Yalnız hak yokken saniyede bir yenilenir.
 */
export function useWheel() {
  const wheelNextAt = useAppStore((s) => s.wheelNextAt);
  const coupons = useAppStore((s) => s.coupons);
  const [now, setNow] = useState(serverNow());
  const nextAt = wheelNextAt ? Date.parse(wheelNextAt) : 0;
  const ready = !nextAt || now >= nextAt;
  useEffect(() => {
    setNow(serverNow());
    if (ready) return undefined;
    const iv = setInterval(() => setNow(serverNow()), 1000);
    return () => clearInterval(iv);
  }, [ready, nextAt]);
  const active = useMemo(() => couponsOf(coupons).filter((c) => !c.usedAt && c.expiresAt > now), [coupons, now]);
  return { ready, nextAt, left: Math.max(0, nextAt - now), active, now };
}

/** Bu ayın liderlik tablosu (sunucu). */
export function useLeaderboard(gameId, limit = 50) {
  const best = useAppStore((s) => s.best[gameId] || 0);
  const [state, setState] = useState({ loading: true, rows: [], me: null, total: 0, error: null });
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    let alive = true;
    if (!gameId) return undefined;
    setState((p) => ({ ...p, loading: true, error: null }));
    fetchLeaderboard(gameId, limit)
      .then((r) => alive && setState({ loading: false, rows: r?.rows || [], me: r?.me || null, total: r?.total || 0, error: null }))
      .catch((e) => alive && setState((p) => ({ ...p, loading: false, error: e })));
    return () => {
      alive = false;
    };
  }, [gameId, limit, best, nonce]);
  return { ...state, reload: () => setNonce((n) => n + 1) };
}

// 23:41:05 biçiminde kalan süre
export function formatLeft(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  return [h, m, sec].map((n) => String(n).padStart(2, '0')).join(':');
}

const MONTHS = isEN
  ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  : ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
/** "Şimdi", "12 dk önce", "Bugün 14:05", "Dün 09:10", "3 Ara 15:03" */
export function relTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date(serverNow());
  const diff = (now - d) / 60000;
  const hm = d.toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' });
  if (diff < 1) return t('Şimdi');
  if (diff < 60) return t('{n} dk önce', { n: Math.floor(diff) });
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (d.getTime() >= startToday) return t('Bugün {time}', { time: hm });
  if (d.getTime() >= startToday - 86400000) return t('Dün {time}', { time: hm });
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${hm}`;
}
