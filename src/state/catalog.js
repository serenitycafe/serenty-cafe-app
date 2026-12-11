/**
 * Katalog ve içerik deposu (menü, kampanyalar, fırsatlar, hikâyeler, Journal, seviyeler, rozetler,
 * oyunlar, çark dilimleri, herkese açık ayarlar).
 *
 * - Kaynak: Supabase (anon okur, yalnız aktif kayıtlar). Panelden yapılan değişiklik uygulamaya
 *   bir sonraki yenilemede (açılış / öne gelme / aşağı çekme) yansır.
 * - Son başarılı yanıt cihazda önbelleklenir; ilk açılışta ya da çevrimdışıyken önbellek, o da yoksa
 *   uygulamaya gömülü varsayılanlar (src/data/catalog.js) gösterilir. Uygulama hiçbir zaman boş açılmaz.
 * - Satırlar ekranların beklediği biçime (src/data/catalog.js ile aynı alan adları) çevrilir.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

import * as D from '../data/catalog';
import { deriveItem, fillItemWith } from '../lib/loyaltyItemForms';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
// `t` yerel olarak tablo/seviye adı için kullanıldığından çeviri `tt` olarak alınır.
import { isEN, t as tt } from '../i18n';

const CACHE_KEY = 'serenity_catalog_v1';
const MONTHS = isEN
  ? ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
  : ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];

export const formatDay = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${d.getDate()} ${MONTHS[d.getMonth()]}`;
};

function journalOf(posts) {
  const featured = posts.find((p) => p.featured) || posts[0];
  return { featured: featured?.id ?? null, list: posts.filter((p) => p.id !== featured?.id).slice(0, 3).map((p) => p.id) };
}

// Gömülü varsayılanlar (seed ile aynı içerik)
function defaults() {
  const posts = D.POSTS.map((p, i) => ({ ...p, date: formatDay(p.publishedAt), featured: p.id === D.JOURNAL.featured, sort: i }));
  return {
    business: D.BUSINESS,
    tiers: D.TIERS,
    stampGoal: D.STAMP_GOAL,
    categories: D.CATEGORIES,
    products: D.PRODUCTS.map((p) => ({ ...p, image: p.id, available: true })),
    campaigns: D.CAMPAIGNS,
    offers: D.OFFERS,
    tryNext: D.TRY_NEXT,
    stories: D.STORIES,
    posts,
    journal: D.JOURNAL,
    achievements: D.ACHIEVEMENTS,
    games: D.GAMES,
    prize: D.PRIZE,
    wheelPrizes: D.WHEEL_PRIZES,
    wheel: { enabled: true, cooldownHours: D.WHEEL.cooldownHours, couponDays: D.WHEEL.couponDays },
    referral: { rewardStamps: 1, windowDays: 14 },
    giftEnabled: true,
    welcomeStamps: 0,
    termsVersion: '1.0',
    minVersion: null,
    storeUrls: { ios: null, android: null },
    prizeRewards: 1,
    // Ham herkese açık ayarlar (splash.config, onboarding.config, campaign.timed, app.ota, birthday.*…).
    publicSettings: {},
  };
}

const live = (r, now) => (!r.starts_at || new Date(r.starts_at) <= now) && (!r.ends_at || new Date(r.ends_at) > now);

function fromServer(t) {
  const now = new Date();
  const s = Object.fromEntries((t.settings || []).map((x) => [x.key, x.value]));
  const base = defaults();
  // Panelde yazılan metinlerdeki {urun…} yer tutucuları (sadakat ödül ürünü, aynı yanıttaki
  // 'loyalty.item' ayarıyla) burada bir kez doldurulur; ekranlar hazır metin görür.
  const item = deriveItem(s['loyalty.item']);
  const u = (v) => (typeof v === 'string' ? fillItemWith(v, item) : v);
  const uObj = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, u(v)])) : o);
  const posts = (t.posts || []).map((p) => ({
    id: p.id,
    image: p.image_key,
    imageUrl: p.image_url,
    category: p.category,
    title: p.title,
    excerpt: p.excerpt,
    author: p.author,
    role: p.author_role,
    date: formatDay(p.published_at),
    publishedAt: p.published_at,
    minutes: p.minutes,
    paragraphs: Array.isArray(p.body) ? p.body : [],
    // Journal etiketleri (ilgili yazılar) ve yazı sonu soru (yorumlar) — …_content_analytics_parity.sql
    tags: Array.isArray(p.tags) ? p.tags : [],
    question: p.question || '',
    featured: p.featured,
  }));
  return {
    business: { ...base.business, ...(s['business.info'] || {}) },
    tiers: (t.tiers || []).map((x) => ({
      id: x.id, name: x.name, min: x.min_coffee, perk: u(x.perk), icon: x.icon,
      // Seviye İndirimleri (panel): indirim %, renk, öğrenci seviyesi (ödül ürünüyle kazanılmaz).
      discount: Number(x.discount) || 0, color: x.color || null, student: !!x.is_student,
    })),
    stampGoal: Number(s['loyalty.stamp_goal']) || base.stampGoal,
    categories: [{ id: 'all', name: tt('Tümü') }, ...(t.categories || []).map((c) => ({ id: c.key, name: c.label }))],
    products: (t.products || []).map((p) => ({
      id: p.id,
      cat: p.category_key,
      name: p.name,
      price: Number(p.price),
      art: p.art,
      tint: p.tint,
      desc: p.description,
      tags: p.tags || [],
      kcal: p.kcal,
      popular: p.popular,
      image: p.image_key,
      imageUrl: p.image_url,
      available: p.is_available,
    })),
    campaigns: (t.campaigns || []).filter((c) => live(c, now)).map((c) => ({
      id: c.id, eyebrow: u(c.eyebrow), title: u(c.title), text: u(c.text), detail: u(c.detail), colors: c.colors, icon: c.icon, badge: u(c.badge), image: c.image_key, imageUrl: c.image_url,
    })),
    offers: (t.offers || []).filter((o) => live(o, now)).map((o) => ({
      id: o.id, campaignId: o.campaign_id, image: o.image_key, imageUrl: o.image_url, personal: o.highlight, eyebrow: u(o.eyebrow), title: u(o.title), text: u(o.text), expires: u(o.expires_label), minTier: o.min_tier,
    })),
    tryNext: (t.picks || []).map((x) => ({ productId: x.product_id, reason: x.reason, note: x.note })),
    stories: (t.stories || []).map((x) => ({ id: x.id, image: x.image_key, imageUrl: x.image_url, eyebrow: u(x.eyebrow), title: u(x.title), postId: x.post_id })),
    posts,
    journal: journalOf(posts),
    achievements: (t.achievements || []).map((a) => ({ id: a.id, name: u(a.name), desc: u(a.description), icon: a.icon, metric: a.metric, target: a.target })),
    games: (t.games || []).map((g) => ({ id: g.id, name: g.name, tagline: u(g.tagline), genre: g.genre, colors: g.colors, icon: g.icon, badge: u(g.badge), prize: g.prize })),
    prize: uObj({ ...base.prize, ...(s['games.prize'] || {}) }),
    prizeRewards: Number(s['games.prize_rewards']) || 1,
    wheelPrizes: (t.wheel || []).map((w) => ({ id: w.id, icon: w.icon, value: u(w.value), label: u(w.label), title: u(w.title), detail: u(w.detail), weight: w.weight, tone: w.tone })),
    wheel: {
      enabled: s['wheel.enabled'] !== false,
      cooldownHours: Number(s['wheel.cooldown_hours']) || base.wheel.cooldownHours,
      couponDays: Number(s['wheel.coupon_days']) || base.wheel.couponDays,
    },
    referral: { rewardStamps: Number(s['referral.reward_stamps'] ?? 1), windowDays: Number(s['referral.window_days'] ?? 14) },
    giftEnabled: s['gift.enabled'] !== false,
    welcomeStamps: Number(s['loyalty.welcome_stamps'] ?? 0),
    termsVersion: typeof s['legal.terms_version'] === 'string' ? s['legal.terms_version'] : base.termsVersion,
    minVersion: s['app.min_version'] || null,
    storeUrls: s['app.store_urls'] || base.storeUrls,
    publicSettings: s,
  };
}

export const useCatalogStore = create((set, get) => ({
  ...defaults(),
  source: 'bundled', // bundled | cache | server
  loadedAt: 0,
  refreshing: false,
  settled: false, // ilk sunucu denemesi bitti mi (başarılı ya da değil) → iskelet ekranları kapanır

  async hydrate() {
    try {
      const raw = await AsyncStorage.getItem(CACHE_KEY);
      if (raw && get().source === 'bundled') {
        const cached = JSON.parse(raw);
        if (cached && Array.isArray(cached.products)) set({ ...cached, source: 'cache' });
      }
    } catch {
      // bozuk önbellek: gömülü veriyle devam
    }
  },

  async refresh({ force = false } = {}) {
    if (!isSupabaseConfigured || get().refreshing) return false;
    if (!force && Date.now() - get().loadedAt < 60_000) return false;
    set({ refreshing: true });
    try {
      const sel = (table, cols, order = 'sort') => supabase.from(table).select(cols).eq('is_active', true).order(order, { ascending: true });
      const results = await Promise.all([
        supabase.from('app_settings').select('key, value').eq('is_public', true),
        sel('menu_categories', 'key, label, sort'),
        sel('products', 'id, category_key, name, description, price, art, tint, tags, kcal, popular, image_key, image_url, is_available, sort'),
        sel('product_picks', 'product_id, reason, note, sort'),
        sel('campaigns', 'id, eyebrow, title, text, detail, colors, icon, badge, image_key, image_url, starts_at, ends_at, sort'),
        sel('offers', 'id, campaign_id, eyebrow, title, text, expires_label, highlight, min_tier, image_key, image_url, starts_at, ends_at, sort'),
        supabase.from('posts').select('id, category, title, excerpt, author, author_role, minutes, body, image_key, image_url, featured, published_at, tags, question').eq('is_active', true).lte('published_at', new Date().toISOString()).order('published_at', { ascending: false }),
        sel('stories', 'id, eyebrow, title, post_id, image_key, image_url, sort'),
        sel('tiers', 'id, name, min_coffee, perk, icon, sort, discount, color, is_student', 'min_coffee'),
        sel('achievements', 'id, name, description, icon, metric, target, sort'),
        sel('games', 'id, name, tagline, genre, colors, icon, badge, prize, sort'),
        supabase.from('wheel_prizes').select('id, icon, value, label, title, detail, weight, tone, sort').eq('is_active', true).order('sort').order('id'),
      ]);
      const bad = results.find((r) => r.error);
      if (bad) throw bad.error;
      const [settings, categories, products, picks, campaigns, offers, posts, stories, tiers, achievements, games, wheel] = results.map((r) => r.data || []);
      const next = fromServer({ settings, categories, products, picks, campaigns, offers, posts, stories, tiers, achievements, games, wheel });
      // Boş bir tablo (henüz seed edilmemiş proje) uygulamayı boşaltmasın.
      const base = get();
      for (const k of ['tiers', 'products', 'categories', 'games', 'wheelPrizes', 'achievements']) {
        if (!next[k] || next[k].length <= (k === 'categories' ? 1 : 0)) next[k] = base[k];
      }
      set({ ...next, source: 'server', loadedAt: Date.now(), refreshing: false, settled: true });
      const { source, loadedAt, refreshing, settled, ...persist } = { ...get() };
      AsyncStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(Object.entries(persist).filter(([, v]) => typeof v !== 'function')))).catch(() => {});
      return true;
    } catch {
      set({ refreshing: false, settled: true });
      return false;
    }
  },
}));

/**
 * Katalog gösterilmeye hazır mı: önbellekten/sunucudan geldiyse ya da ilk deneme bittiyse (çevrimdışı → gömülü veri).
 * İlk kurulumda gömülü (eski) içerik bir an görünüp değişmesin diye bu sürede iskelet gösterilir.
 */
export const useCatalogReady = () => useCatalogStore((s) => s.source !== 'bundled' || s.settled || !isSupabaseConfigured);

/** Bileşenlerde katalog: const { products, tiers } = useCatalog(); */
export const useCatalog = () => useCatalogStore();

export const getCatalog = () => useCatalogStore.getState();
export const getTermsVersion = () => useCatalogStore.getState().termsVersion;

export const productById = (id) => getCatalog().products.find((p) => p.id === id);
export const prizeById = (id) => getCatalog().wheelPrizes.find((p) => p.id === id);

/** Toplam ödül ürünü (kahve) sayısına göre seviye ve bir sonraki seviye */
export function tierFor(total, tiers, overrideId = null) {
  const all = [...(tiers || [])].sort((a, b) => a.min - b.min);
  // Öğrenci seviyesi ürün sayısıyla kazanılmaz; yalnız onaylı öğrenciye sunucu atar (overrideId).
  const list = all.filter((t) => !t.student);
  let tier = [...list].reverse().find((t) => total >= t.min) || list[0] || { id: 'filiz', name: 'Filiz', min: 0, perk: '', icon: 'sprout' };
  // Efektif seviye (rol / kişiye özel / öğrenci) ürün sayısı seviyesinden yüksekse o geçerli — kimse aşağı çekilmez.
  const forced = overrideId ? all.find((t) => t.id === overrideId) : null;
  if (forced && forced.min > tier.min) tier = forced;
  const nextTier = list.find((t) => t.min > total && t.min > tier.min) || null;
  return { tier, nextTier };
}

/** "{ad}" yer tutucusunu kullanıcının adıyla değiştirir (ad yoksa nazikçe kaldırır). */
export const personalize = (text, firstName) =>
  String(text || '').replace(/\{ad\},?\s*/g, firstName ? `${firstName}, ` : '').replace(/^\s*,\s*/, '').replace(/^./, (c) => c.toLocaleUpperCase('tr-TR'));
