/**
 * Panelden yönetilen uygulama ayarları (Ayarlar → Açılış & Karşılama, Kampanya, Sürüm).
 * Kaynak: app_settings (is_public) → katalog deposu `publicSettings` (önbellekli, çevrimdışı da okunur).
 *
 *   splash.config      { image_url, duration_ms, background_color }
 *   onboarding.config  { enabled, show_skip, auth_title, labels{swipe,continue,finish,skip}, slides[] }
 *   campaign.timed     { active, title, text, emoji, startHour, endHour, days[] }
 *   app.ota            { critical_after }
 * Sunucu: supabase/migrations/20261212100400_settings_parity.sql
 */
import { useCatalogStore } from '../state/catalog';

const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
const isUrl = (u) => typeof u === 'string' && /^https?:\/\/\S+$/i.test(u.trim());
const isHttps = (u) => typeof u === 'string' && /^https:\/\/\S+$/i.test(u.trim());
const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const clampPct = (v) => (Number.isFinite(Number(v)) ? Math.max(0, Math.min(100, Number(v))) : 50);

export const getPublicSetting = (key) => useCatalogStore.getState().publicSettings?.[key];
export const usePublicSetting = (key) => useCatalogStore((s) => s.publicSettings?.[key]);

// -----------------------------------------------------------------------------
// Açılış
// -----------------------------------------------------------------------------
export const DEFAULT_SPLASH_MS = 5000;
export const DEFAULT_SPLASH_BG = '#193B24'; // app.json expo-splash-screen zemini ile aynı

/** Panel kaydı yoksa null (uygulama yalnız native açılışı gösterir). */
export function normalizeSplash(raw) {
  const r = obj(raw);
  if (!r) return null;
  const ms = Math.floor(Number(r.duration_ms));
  return {
    url: isUrl(r.image_url) ? r.image_url.trim() : null,
    durationMs: Number.isFinite(ms) ? Math.max(1000, Math.min(10000, ms)) : DEFAULT_SPLASH_MS,
    backgroundColor: typeof r.background_color === 'string' && HEX.test(r.background_color.trim()) ? r.background_color.trim() : DEFAULT_SPLASH_BG,
  };
}

/**
 * Akıllı Modüller › İçerik Takvimi: zamanlanmış açılış etkinliği yayındayken sunucu
 * (content_calendar_tick) herkese açık `smart.splash_live` { image_url, background_color,
 * duration_ms, until } yazar; bitince null. Yayındaysa o, değilse `splash.config` kullanılır.
 * (supabase/migrations/20261212100200_smart_modules.sql)
 */
export function pickSplashSetting(settings) {
  const live = obj(settings?.['smart.splash_live']);
  if (live && isUrl(live.image_url) && (!live.until || Date.parse(live.until) > Date.now())) return live;
  return settings?.['splash.config'] ?? null;
}

// -----------------------------------------------------------------------------
// Karşılama (onboarding)
// -----------------------------------------------------------------------------
/** Panel kaydı yoksa null (uygulama gömülü sayfaları gösterir). En fazla 8 sayfa. */
export function normalizeOnboarding(raw) {
  const r = obj(raw);
  if (!r) return null;
  const l = obj(r.labels) || {};
  const slides = (Array.isArray(r.slides) ? r.slides : [])
    .slice(0, 8)
    .map((s) => obj(s))
    .filter(Boolean)
    .map((s) => ({
      imageUrl: isUrl(s.image_url) ? s.image_url.trim() : null,
      videoUrl: isHttps(s.video_url) ? s.video_url.trim() : null,
      title: typeof s.title === 'string' ? s.title : '',
      text: typeof s.text === 'string' ? s.text : '',
      alt: typeof s.alt === 'string' ? s.alt : '',
      focus: { x: clampPct(s.focus?.x), y: clampPct(s.focus?.y) },
    }))
    .filter((s) => s.title || s.text || s.imageUrl);
  return {
    enabled: r.enabled !== false,
    showSkip: r.show_skip !== false,
    authTitle: typeof r.auth_title === 'string' && r.auth_title.trim() ? r.auth_title.trim() : null,
    labels: {
      swipe: (typeof l.swipe === 'string' && l.swipe.trim()) || null,
      continue: (typeof l.continue === 'string' && l.continue.trim()) || null,
      finish: (typeof l.finish === 'string' && l.finish.trim()) || null,
      skip: (typeof l.skip === 'string' && l.skip.trim()) || null,
    },
    slides,
  };
}

/** "**kalın**" → [{ text, bold }] (panel önizlemesiyle aynı kural; kapanmamış ** düz metin kalır). */
export function parseEmphasis(input) {
  const parts = String(input || '').split('**');
  if (parts.length % 2 === 0) {
    const tail = parts.pop();
    parts[parts.length - 1] += `**${tail}`;
  }
  return parts.map((text, i) => ({ text, bold: i % 2 === 1 })).filter((p) => p.text);
}

// -----------------------------------------------------------------------------
// Saatli kampanya
// -----------------------------------------------------------------------------
/** Kampanya şu an geçerli mi? (saat aralığı + gün filtresi, cihaz saatiyle) */
export function isCampaignLive(campaign, now = new Date()) {
  if (!campaign?.active) return false;
  const start = Number(campaign.startHour);
  const end = Number(campaign.endHour);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return false;
  const days = Array.isArray(campaign.days) ? campaign.days.map(Number).filter(Number.isFinite) : [];
  if (days.length) {
    const isoDay = now.getDay() === 0 ? 7 : now.getDay();
    if (!days.includes(isoDay)) return false;
  }
  const h = now.getHours() + now.getMinutes() / 60;
  return h >= start && h < end;
}

/** 8 → "08.00", 8.5 → "08.30" */
export function hourLabel(h) {
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60);
  return `${String(hh).padStart(2, '0')}.${String(mm).padStart(2, '0')}`;
}
