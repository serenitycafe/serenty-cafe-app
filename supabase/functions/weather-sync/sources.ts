// =============================================================================
// weather-sync/sources — kaynak okuyucular + uzlaşı (saf; testte de kullanılır)
// =============================================================================
// MET Norway kullanım şartı: uygulamayı tanımlayan User-Agent (kişisel veri değil).
export const UA = "SerenityCafe-WeatherSync/1.0 (+https://serenitycafetr.com)";
const TIMEOUT_MS = 8000;

export type Condition = "clear" | "partly" | "cloudy" | "fog" | "rain" | "snow" | "storm";
export type Reading = {
  source: string;
  ok: boolean;
  condition?: Condition;
  temp?: number;
  precip_mm?: number;
  is_raining?: boolean;
  is_snowing?: boolean;
  code?: string | number;
  observed_at?: string;
  error?: string;
  ms?: number;
};

async function getJson(url: string, headers: Record<string, string> = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json", ...headers }, signal: ctl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};
const wet = (c?: Condition) => c === "rain" || c === "storm";

// ------------------------------------------------------------------ Open-Meteo
// WMO 4677: 0 açık, 1 çoğunlukla açık, 2 parçalı, 3 kapalı, 45/48 sis, 51–57 çisenti,
// 61–67 yağmur, 71–77 kar, 80–82 sağanak, 85–86 kar sağanağı, 95–99 fırtına.
export function wmo(code: number): Condition {
  if (code >= 95) return "storm";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  if (code === 45 || code === 48) return "fog";
  if (code === 3) return "cloudy";
  if (code === 2) return "partly";
  return "clear";
}
export async function openMeteo(lat: number, lon: number): Promise<Reading> {
  const t0 = Date.now();
  try {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&current=temperature_2m,precipitation,rain,showers,snowfall,weather_code,cloud_cover&timezone=UTC`;
    const j = await getJson(u);
    const c = j?.current || {};
    const code = Number(c.weather_code);
    if (!Number.isFinite(code)) throw new Error("weather_code yok");
    const cond = wmo(code);
    const precip = num(c.precipitation) ?? 0;
    const snow = (num(c.snowfall) ?? 0) > 0;
    return {
      source: "open_meteo", ok: true, code, condition: cond, temp: num(c.temperature_2m), precip_mm: precip,
      is_raining: wet(cond) || (!snow && ((num(c.rain) ?? 0) + (num(c.showers) ?? 0)) >= 0.1),
      is_snowing: cond === "snow" || snow, observed_at: c.time ? `${c.time}Z` : undefined, ms: Date.now() - t0,
    };
  } catch (e) {
    return { source: "open_meteo", ok: false, error: (e as Error).message, ms: Date.now() - t0 };
  }
}

// ------------------------------------------------------------------ MET Norway
// symbol_code: clearsky_day, fair_*, partlycloudy_*, cloudy, fog, lightrain,
// rainshowers_*, heavyrainandthunder, sleet*, snow*, …
export function metSymbol(s: string): Condition {
  const x = s.replace(/_(day|night|polartwilight)$/, "");
  if (x.includes("thunder")) return "storm";
  if (x.includes("snow")) return "snow";
  if (x.includes("rain") || x.includes("sleet") || x.includes("drizzle")) return "rain";
  if (x === "fog") return "fog";
  if (x === "cloudy") return "cloudy";
  if (x === "partlycloudy") return "partly";
  return "clear";
}
export async function metNo(lat: number, lon: number): Promise<Reading> {
  const t0 = Date.now();
  try {
    // MET: koordinatlar en fazla 4 ondalık (önbellek dostu; şart).
    const u = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`;
    const j = await getJson(u);
    // deno-lint-ignore no-explicit-any
    const ts = (j?.properties?.timeseries || []) as Record<string, any>[];
    // Şu ana en yakın (geçmiş ya da gelecek) zaman adımı.
    const now = Date.now();
    let best = ts[0];
    for (const t of ts.slice(0, 6)) {
      if (Math.abs(Date.parse(t.time) - now) < Math.abs(Date.parse(best.time) - now)) best = t;
    }
    if (!best) throw new Error("timeseries yok");
    const det = best.data?.instant?.details || {};
    const n1 = best.data?.next_1_hours;
    const sym = String(n1?.summary?.symbol_code || best.data?.next_6_hours?.summary?.symbol_code || "");
    if (!sym) throw new Error("symbol_code yok");
    const cond = metSymbol(sym);
    const precip = num(n1?.details?.precipitation_amount) ?? 0;
    return {
      source: "met_no", ok: true, code: sym, condition: cond, temp: num(det.air_temperature), precip_mm: precip,
      is_raining: wet(cond) || (cond !== "snow" && precip >= 0.1),
      is_snowing: cond === "snow", observed_at: best.time, ms: Date.now() - t0,
    };
  } catch (e) {
    return { source: "met_no", ok: false, error: (e as Error).message, ms: Date.now() - t0 };
  }
}

// ------------------------------------------------------------------ wttr.in
// WWO kodları: 113 açık, 116 parçalı, 119/122 kapalı, 143/248/260 sis, 200/386–395
// fırtına, kar: 179 182 185? 227 230 317–338 350 362–377, yağmur: 176 263–314 353–359.
export function wwo(code: number): Condition {
  if ([200, 386, 389, 392, 395].includes(code)) return "storm";
  if ([179, 227, 230, 323, 326, 329, 332, 335, 338, 368, 371, 392].includes(code)) return "snow";
  if ([182, 185, 317, 320, 350, 362, 365, 374, 377].includes(code)) return "rain"; // karla karışık → ıslak
  if ([176, 263, 266, 281, 284, 293, 296, 299, 302, 305, 308, 311, 314, 353, 356, 359].includes(code)) return "rain";
  if ([143, 248, 260].includes(code)) return "fog";
  if ([119, 122].includes(code)) return "cloudy";
  if (code === 116) return "partly";
  return "clear";
}
export async function wttr(lat: number, lon: number): Promise<Reading> {
  const t0 = Date.now();
  try {
    const j = await getJson(`https://wttr.in/${lat.toFixed(4)},${lon.toFixed(4)}?format=j1`);
    const c = j?.current_condition?.[0];
    if (!c) throw new Error("current_condition yok");
    const code = Number(c.weatherCode);
    const cond = wwo(code);
    const precip = num(c.precipMM) ?? 0;
    return {
      source: "wttr", ok: true, code, condition: cond, temp: num(c.temp_C), precip_mm: precip,
      is_raining: wet(cond) || (cond !== "snow" && precip >= 0.1),
      is_snowing: cond === "snow", observed_at: c.localObsDateTime, ms: Date.now() - t0,
    };
  } catch (e) {
    return { source: "wttr", ok: false, error: (e as Error).message, ms: Date.now() - t0 };
  }
}

// ------------------------------------------------------------------ uzlaşı
const PRECEDENCE: Condition[] = ["storm", "snow", "rain", "fog", "cloudy", "partly", "clear"];
function median(xs: number[]) {
  const s = [...xs].sort((a, b) => a - b);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
export function consensus(readings: Reading[], minAgreement: number) {
  const ok = readings.filter((r) => r.ok);
  const need = Math.max(1, Math.min(3, minAgreement));
  const rainVotes = ok.filter((r) => r.is_raining).length;
  const snowVotes = ok.filter((r) => r.is_snowing).length;
  const isRaining = ok.length >= need && rainVotes >= need;
  const isSnowing = ok.length >= need && snowVotes >= need;

  // Koşul: oy çokluğu; eşitlikte önceliği yüksek olan (fırtına > kar > yağmur …).
  const votes = new Map<Condition, number>();
  for (const r of ok) if (r.condition) votes.set(r.condition, (votes.get(r.condition) || 0) + 1);
  let condition: Condition | null = null;
  let top = 0;
  for (const c of PRECEDENCE) {
    const v = votes.get(c) || 0;
    if (v > top) {
      top = v;
      condition = c;
    }
  }
  // Islaklık uzlaşısı koşulla çelişmesin.
  if (isSnowing) condition = "snow";
  else if (isRaining && condition !== "storm") condition = "rain";
  else if (!isRaining && !isSnowing && (condition === "rain" || condition === "snow" || condition === "storm")) {
    // Islak diyen kaynak sayısı yetmedi → kuru koşulların en çoğu.
    condition = (["cloudy", "fog", "partly", "clear"] as Condition[])
      .sort((a, b) => (votes.get(b) || 0) - (votes.get(a) || 0))[0];
    if (!votes.get(condition)) condition = "cloudy";
  }

  const temps = ok.map((r) => r.temp).filter((t): t is number => typeof t === "number");
  const temp = median(temps);
  const spread = temps.length > 1 ? Math.max(...temps) - Math.min(...temps) : 0;
  const agreement = condition ? ok.filter((r) => r.condition === condition ||
    (condition === "rain" && r.is_raining) || (condition === "snow" && r.is_snowing)).length : 0;
  const confidence = ok.length < need ? "none"
    : agreement >= Math.max(2, need) && spread <= 5 ? "high"
    : agreement >= need ? "medium" : "low";

  return {
    condition, temp: temp == null ? null : Math.round(temp * 10) / 10, temp_spread: Math.round(spread * 10) / 10,
    is_raining: isRaining, is_snowing: isSnowing, rain_votes: rainVotes, snow_votes: snowVotes,
    agreement, sources_ok: ok.length, sources_total: readings.length, min_agreement: need, confidence,
    precip_mm: median(ok.map((r) => r.precip_mm ?? 0)),
  };
}


// ------------------------------------------------------------------ tahmin (AI bağlamı)
// Open-Meteo saatlik tahmin: önümüzdeki `hours` saat (TR saati). Yalnız AI taslağı
// / otomatik pilot bağlamı için; kampanya tetiklemede KULLANILMAZ (anlık uzlaşı esas).
export type ForecastHour = { time: string; temp?: number; precip_prob?: number; precip_mm?: number; condition: Condition };
export async function forecast(lat: number, lon: number, hours = 24): Promise<ForecastHour[]> {
  try {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      `&hourly=temperature_2m,precipitation_probability,precipitation,weather_code` +
      `&forecast_hours=${Math.max(1, Math.min(72, hours))}&timezone=Europe%2FIstanbul`;
    const j = await getJson(u);
    const h = j?.hourly || {};
    const times: string[] = Array.isArray(h.time) ? h.time : [];
    return times.map((t, i) => ({
      time: t.slice(5, 16).replace("T", " "),
      temp: num(h.temperature_2m?.[i]),
      precip_prob: num(h.precipitation_probability?.[i]),
      precip_mm: num(h.precipitation?.[i]),
      condition: wmo(Number(h.weather_code?.[i]) || 0),
    }));
  } catch {
    return [];
  }
}
