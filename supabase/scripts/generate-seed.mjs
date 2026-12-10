// Başlangıç verisini üretir: node supabase/scripts/generate-seed.mjs → supabase/seed.sql
// Kaynak: uygulamadaki src/data (menü, kampanyalar, yazılar…) + yasal metinler
// (../serentycafe-landing/src/content/legal, landing'in scripts/legal.mjs yardımcısıyla).
// Seed "on conflict do nothing" kullanır: paneldeki düzenlemelerin üzerine yazmaz.
import { writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const data = await import(pathToFileURL(join(root, 'src/data/catalog.js')).href);

const q = (v) => {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  return "'" + String(v).replace(/'/g, "''") + "'";
};
const arr = (a) => (a && a.length ? 'array[' + a.map(q).join(', ') + ']::text[]' : "'{}'::text[]");
const js = (v) => q(JSON.stringify(v)) + '::jsonb';
const rows = (table, cols, list) =>
  list.length
    ? `insert into public.${table} (${cols.join(', ')}) values\n` +
      list.map((r) => '  (' + r.join(', ') + ')').join(',\n') +
      '\non conflict do nothing;\n'
    : '';

const out = [];
out.push('-- OTOMATİK ÜRETİLDİ: node supabase/scripts/generate-seed.mjs — elle düzenlemeyin.');
out.push('-- Başlangıç verisi; mevcut kayıtların üzerine yazmaz (on conflict do nothing).\n');

// ---- Ayarlar
out.push(rows('app_settings', ['key', 'value', 'is_public', 'description'],
  data.SETTINGS.map((s) => [q(s.key), js(s.value), q(s.public), q(s.description)])));

// ---- Menü
out.push(rows('menu_categories', ['key', 'label', 'sort'],
  data.CATEGORIES.filter((c) => c.id !== 'all').map((c, i) => [q(c.id), q(c.name), q(i * 10)])));
out.push(rows('products', ['id', 'category_key', 'name', 'description', 'price', 'art', 'tint', 'tags', 'kcal', 'popular', 'image_key', 'sort'],
  data.PRODUCTS.map((p, i) => [q(p.id), q(p.cat), q(p.name), q(p.desc), q(p.price), q(p.art), q(p.tint), arr(p.tags), q(p.kcal ?? null), q(!!p.popular), q(p.id), q(i * 10)])));
out.push(rows('product_picks', ['product_id', 'reason', 'note', 'sort'],
  data.TRY_NEXT.map((t, i) => [q(t.productId), q(t.reason), q(t.note), q(i * 10)])));

// ---- Kampanyalar ve fırsatlar
out.push(rows('campaigns', ['id', 'eyebrow', 'title', 'text', 'detail', 'colors', 'icon', 'badge', 'image_key', 'sort'],
  data.CAMPAIGNS.map((c, i) => [q(c.id), q(c.eyebrow), q(c.title), q(c.text), q(c.detail), arr(c.colors), q(c.icon), q(c.badge ?? null), q(c.image ?? null), q(i * 10)])));
out.push(rows('offers', ['id', 'campaign_id', 'eyebrow', 'title', 'text', 'expires_label', 'highlight', 'image_key', 'sort'],
  data.OFFERS.map((o, i) => [q(o.id), q(o.campaignId), q(o.eyebrow), q(o.title), q(o.text), q(o.expires ?? null), q(!!o.personal), q(o.image ?? null), q(i * 10)])));

// ---- Journal ve hikâyeler
out.push(rows('posts', ['id', 'category', 'title', 'excerpt', 'author', 'author_role', 'minutes', 'body', 'image_key', 'featured', 'published_at', 'sort'],
  data.POSTS.map((p, i) => [q(p.id), q(p.category), q(p.title), q(p.excerpt), q(p.author), q(p.role ?? null), q(p.minutes), js(p.paragraphs), q(p.image), q(p.id === data.JOURNAL.featured), q(p.publishedAt + 'T09:00:00+03:00'), q(i * 10)])));
out.push(rows('stories', ['id', 'eyebrow', 'title', 'post_id', 'image_key', 'sort'],
  data.STORIES.map((s, i) => [q(s.id), q(s.eyebrow), q(s.title), q(s.postId), q(s.image), q(i * 10)])));

// ---- Sadakat
out.push(rows('tiers', ['id', 'name', 'min_coffee', 'perk', 'icon', 'sort'],
  data.TIERS.map((t, i) => [q(t.id), q(t.name), q(t.min), q(t.perk), q(t.icon), q(i * 10)])));
out.push(rows('achievements', ['id', 'name', 'description', 'icon', 'metric', 'target', 'sort'],
  data.ACHIEVEMENTS.map((a, i) => [q(a.id), q(a.name), q(a.desc), q(a.icon), q(a.metric), q(a.target), q(i * 10)])));

// ---- Oyunlar ve çark
out.push(rows('games', ['id', 'name', 'tagline', 'genre', 'colors', 'icon', 'badge', 'prize', 'max_score', 'sort'],
  data.GAMES.map((g, i) => [q(g.id), q(g.name), q(g.tagline), q(g.genre), arr(g.colors), q(g.icon), q(g.badge ?? null), q(!!g.prize), q(g.maxScore), q(i * 10)])));
out.push(rows('wheel_prizes', ['id', 'icon', 'value', 'label', 'title', 'detail', 'weight', 'tone', 'sort'],
  data.WHEEL_PRIZES.map((p, i) => [q(p.id), q(p.icon), q(p.value), q(p.label), q(p.title), q(p.detail), q(p.weight), q(p.tone), q(i * 10)])));

// ---- Yasal metinler (landing ile tek kaynak)
const legalHelper = join(root, '..', 'serentycafe-landing', 'scripts', 'legal.mjs');
if (existsSync(legalHelper)) {
  const { loadLegalDocs } = await import(pathToFileURL(legalHelper).href);
  // Şablon olarak yazılır: {{company.*}} yer tutucularını public.legal_fill() doldurur.
  const docs = await loadLegalDocs({ fill: false });
  out.push(rows('legal_documents', ['slug', 'title', 'body_md', 'version', 'sort'],
    docs.map((d, i) => [q(d.slug), q(d.title), q(d.markdown), q(String(d.version)), q(i * 10)])));
  console.log(`yasal metin: ${docs.length}`);
} else {
  console.warn('UYARI: serentycafe-landing/scripts/legal.mjs bulunamadı; yasal metinler seed\'e eklenmedi.');
}

writeFileSync(join(root, 'supabase', 'seed.sql'), out.join('\n'));
console.log('supabase/seed.sql yazıldı');
