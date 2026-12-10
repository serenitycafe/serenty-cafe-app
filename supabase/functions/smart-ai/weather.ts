// =============================================================================
// smart-ai / weather — hava kampanyası taslağı (panel "✨ AI ile" + otomatik pilot) — Koordinat uyarlaması
// =============================================================================
// weatherCampaignDraft(db, body) → micro_campaigns satırıyla AYNI alanlarda taslak
// (+ reward_type, ai_note). KAYDETMEZ. Panel forma doldurur; otomatik pilot
// (weather-sync) micro_autopilot_insert ile korkuluklardan geçirip kaydeder.
//
// body (panel):  { brief?, condition?, reward_type?, temp? }
// body.auto (weather-sync otomatik pilot): { condition, weather, guardrails, local_time }
//
// ⚠️ Bu dosya weather-sync tarafından da içe aktarılır: smart-ai/index.ts'i
// (Deno.serve) İÇE AKTARMA — tipler burada yerel.
// =============================================================================
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { BUSINESS, chatJSON, clip } from "./openai.ts";
import { forecast } from "../weather-sync/sources.ts";
// deno-lint-ignore no-explicit-any
type Db = SupabaseClient<any, any, any>;

const CONDITIONS = ["rain", "snow", "storm", "cold", "hot", "clear", "cloudy", "any"];
const REWARDS = ["stamps", "free_coffee", "discount", "notify"];
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const int = (v: unknown, lo: number, hi: number, def: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : def;
};

// deno-lint-ignore no-explicit-any
export async function weatherCampaignDraft(db: Db, body: any) {
  const auto = body?.auto && typeof body.auto === "object" ? body.auto : null;
  const [{ data: cfgRow }, { data: snap }, { data: camps }] = await Promise.all([
    db.from("app_settings").select("value").eq("key", "smart.weather").maybeSingle(),
    db.from("weather_snapshots").select("fetched_at, consensus").order("fetched_at", { ascending: false }).limit(1).maybeSingle(),
    db.from("micro_campaigns").select("name, title, condition").order("created_at", { ascending: false }).limit(20),
  ]);
  const cfg = cfgRow?.value || {};
  const lat = Number(cfg?.location?.lat);
  const lon = Number(cfg?.location?.lon);
  const fc = Number.isFinite(lat) && Number.isFinite(lon) ? await forecast(lat, lon, 18) : [];
  const now = new Date().toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

  const g = auto?.guardrails || null;
  const allowed: string[] = g?.allowed?.length ? g.allowed.filter((x: string) => REWARDS.includes(x)) : REWARDS;
  const wanted = REWARDS.includes(body?.reward_type) ? body.reward_type : null;

  const system = `Sen ${BUSINESS} için
HAVA DURUMUNA DUYARLI anlık mikro kampanya tasarlayan pazarlama editörüsün. Kampanya belirli hava koşulunda ve saat penceresinde
canlı olur: uygulama anasayfasında kart görünür, istenirse bildirim gider, pencerede kasada QR okutana ödül otomatik verilir.
Serenity'de damga yerine "yaprak" denir (kart = Huzur Kartı).

ÖDÜL TİPLERİ (reward_type) — yalnız şunlardan biri: ${JSON.stringify(wanted ? [wanted] : allowed)}
  stamps      → bonus_stamps (1–${g ? g.max_stamps : 3}) yaprak; min_coffees {urun.loc} bir (ör. "2 {urun.loc} +1 yaprak bizden": min_coffees 2, bonus_stamps 1)
  free_coffee → free_coffees (1–${g ? g.max_free : 2}) bedava {urun} hesabına; min_coffees en az ${g ? g.free_min_coffees : 2} (pahalı ödül, dikkatli kullan)
  discount    → discount_percent (5–${g ? g.max_discount : 30}) + discount_label ("Seçili tatlılarda", "Sıcak içeceklerde"); kasada uygulanır
  notify      → ödül yok; yalnız bildirim + anasayfa kartı (davet/hatırlatma: "Yağmurda içerisi sıcacık ☕")
KOŞUL (condition): ${JSON.stringify(CONDITIONS)} ; cold → temp_below (°C), hot → temp_above (°C).
PENCERE: start_time/end_time "HH:MM" Türkiye saati (1–4 saat ideal), days [1..7] (1=Pzt).
METİN: Türkçe sıcak, kısa, net; emoji en fazla 1. title ≤ 60, subtitle ≤ 140, push_title ≤ 50, push_body ≤ 140. *_en: doğal İngilizce.
Ödülü metinde AÇIKÇA ve DOĞRU yaz (verilen miktarla birebir). Ürün/indirim UYDURMA: kullanıcı belirtmediyse indirimi "seçili ürünlerde" gibi genel tut.
ai_note: panel için 1–2 cümle Türkçe gerekçe (neden bu koşul/saat/ödül).
YANIT JSON: {"name","title","subtitle","title_en","subtitle_en","condition","temp_below","temp_above","days","start_time","end_time",
"reward_type","bonus_stamps","free_coffees","min_coffees","discount_percent","discount_label","discount_label_en",
"push_enabled","push_title","push_body","push_title_en","push_body_en","ai_note"}`;

  const user = [
    `Şimdi: ${now}`,
    `Konum: ${cfg?.location?.name || "bilinmiyor"}`,
    `Anlık hava (3 kaynak uzlaşısı): ${JSON.stringify(auto?.weather || snap?.consensus || null)}`,
    fc.length ? `Önümüzdeki saatler (Open-Meteo): ${JSON.stringify(fc)}` : "",
    `Mevcut kampanyalar (tekrarlama): ${JSON.stringify((camps || []).map((c: { title: string }) => c.title))}`,
    auto
      ? `OTOMATİK PİLOT: şu an "${auto.condition}" koşulu oluştu. Kampanya BUGÜN şimdiden (${auto.local_time}) itibaren ~${g?.window_hours ?? 3} saat sürecek; condition "${auto.condition}" olsun. push_enabled true.${g?.brief ? ` Yönetici talimatı: ${g.brief}` : ""}`
      : `Yöneticinin isteği: ${String(body?.brief || "Şu anki ve yaklaşan havaya uygun, mantıklı bir kampanya öner.").slice(0, 800)}` +
        (body?.condition && CONDITIONS.includes(body.condition) ? `\nKoşul tercihi: ${body.condition}` : "") +
        (wanted ? `\nÖdül tipi tercihi: ${wanted}` : ""),
  ].filter(Boolean).join("\n");

  const x = await chatJSON(system, user, 0.7);

  let rt = REWARDS.includes(x.reward_type) ? x.reward_type : "stamps";
  if (wanted) rt = wanted;
  if (!allowed.includes(rt)) rt = allowed[0] || "notify";
  const cond = auto ? auto.condition : CONDITIONS.includes(x.condition) ? x.condition : body?.condition || "rain";
  const minc = int(x.min_coffees, 1, 10, 1);
  const days = Array.isArray(x.days) ? [...new Set(x.days.map(Number).filter((d: number) => d >= 1 && d <= 7))].sort() : [];
  const title = clip(x.title, 80) || "Hava fırsatı";
  const pushTitle = clip(x.push_title, 60);

  return {
    name: clip(x.name, 70) || title.slice(0, 70),
    title,
    subtitle: clip(x.subtitle, 160),
    title_en: clip(x.title_en, 80),
    subtitle_en: clip(x.subtitle_en, 160),
    condition: cond,
    temp_below: cond === "cold" ? int(x.temp_below, -30, 40, 10) : null,
    temp_above: cond === "hot" ? int(x.temp_above, -10, 50, 28) : null,
    days: days.length ? days : [1, 2, 3, 4, 5, 6, 7],
    start_time: HM.test(x.start_time) ? x.start_time : "15:00",
    end_time: HM.test(x.end_time) ? x.end_time : "17:00",
    latch: true,
    reward_type: rt,
    bonus_stamps: rt === "stamps" ? int(x.bonus_stamps, 1, g ? g.max_stamps : 5, 1) : 0,
    free_coffees: rt === "free_coffee" ? int(x.free_coffees, 1, g ? g.max_free : 3, 1) : 0,
    min_coffees: rt === "free_coffee" ? Math.max(minc, g ? g.free_min_coffees : 2) : minc,
    bonus_repeat: false,
    discount_percent: rt === "discount" ? int(x.discount_percent, 5, g ? g.max_discount : 50, 10) : 0,
    discount_label: rt === "discount" ? clip(x.discount_label, 60) : "",
    discount_label_en: rt === "discount" ? clip(x.discount_label_en, 60) : "",
    discount_scope: "item",
    per_user_daily_limit: 1,
    daily_cap: rt === "free_coffee" ? 30 : null,
    push_enabled: rt === "notify" ? true : x.push_enabled !== false && !!pushTitle,
    push_title: pushTitle || (rt === "notify" ? title.slice(0, 60) : ""),
    push_body: clip(x.push_body, 180),
    push_title_en: clip(x.push_title_en, 60),
    push_body_en: clip(x.push_body_en, 180),
    ai_note: clip(x.ai_note, 400),
    source: "ai",
  };
}
