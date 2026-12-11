/**
 * Yasal metinler — tek kaynak Supabase (legal_documents_public RPC; şirket bilgileri sunucuda yerleştirilir).
 * Kamuya açık veri olduğu için istek OTURUMSUZ (yalnız anon anahtarla) yapılır: süresi dolmuş /
 * bozuk bir oturum metnin açılmasını engelleyemez. Son alınan sürüm cihazda saklanır (çevrimdışı
 * da okunur), açılışta arka planda tazelenir. Web sitesine yönlendirme YOK.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { SUPABASE_ANON_KEY, SUPABASE_URL, isSupabaseConfigured } from './supabase';

const CACHE_KEY = '@serenity/legal-docs-v1';
let memory = null; // { [slug]: doc }
let inflight = null;

async function readCache() {
  if (memory) return memory;
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    memory = raw ? JSON.parse(raw) : {};
  } catch {
    memory = {};
  }
  return memory;
}

async function fetchDocs(slug = null, timeout = 15000) {
  if (!isSupabaseConfigured) throw new Error('not_configured');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/legal_documents_public`, {
      method: 'POST',
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_slug: slug }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`http_${res.status}`);
    const rows = await res.json();
    if (!Array.isArray(rows)) throw new Error('bad_response');
    return rows;
  } finally {
    clearTimeout(timer);
  }
}

async function store(rows) {
  const cache = await readCache();
  for (const d of rows) if (d?.slug && d?.body_md) cache[d.slug] = d;
  memory = cache;
  await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(cache)).catch(() => {});
  return cache;
}

/** Tüm metinleri arka planda tazeler (açılışta bir kez). Hata yutulur. */
export function prefetchLegalDocs() {
  if (!inflight) {
    inflight = fetchDocs(null)
      .then(store)
      .catch(() => null)
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

/** Önbellekteki metin (yoksa null) — ekran anında çizilsin diye. */
export async function cachedLegalDoc(slug) {
  const cache = await readCache();
  return cache[slug] ?? null;
}

/** Güncel metin: sunucudan (2 deneme); olmazsa önbellek; o da yoksa hata fırlatır. */
export async function loadLegalDoc(slug) {
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const rows = await fetchDocs(slug);
      const doc = rows[0] ?? null;
      if (doc) {
        store([doc]);
        return doc;
      }
      lastErr = new Error('not_found');
      break;
    } catch (e) {
      lastErr = e;
    }
  }
  const cached = await cachedLegalDoc(slug);
  if (cached) return cached;
  throw lastErr ?? new Error('not_found');
}
