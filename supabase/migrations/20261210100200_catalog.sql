-- =============================================================================
-- Serenity Cafe — 02 · Katalog ve içerik: menü, "denediniz mi?" önerileri, kampanyalar,
-- ana sayfa fırsatları, hikâyeler, Serenity Journal, üyelik seviyeleri, rozetler, oyunlar,
-- Günün Çarkı dilimleri, yasal metinler.
-- Herkes (anon dahil) yalnız aktif kayıtları okur; panelde ilgili modülün "düzenle" yetkisi yazar.
-- Görseller: image_url (panelden yüklenen, public-media kovası) varsa o; yoksa image_key
-- (uygulamaya gömülü görselin anahtarı: p1…p20, o1…o4, s1…s5, b1…b4 → src/data/photos.js).
-- =============================================================================

create or replace function public.valid_href(p text)
returns boolean language sql immutable set search_path = '' as $$
  select p is null or p ~ '^/[A-Za-z0-9/_?=&\-\[\]]*$'
$$;

-- ---------- Menü ----------
create table public.menu_categories (
  key text primary key check (key ~ '^[a-z0-9-]{2,30}$'),
  label text not null check (char_length(label) between 1 and 40),
  sort int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.products (
  id text primary key check (id ~ '^[a-z0-9-]{2,60}$'),
  category_key text not null references public.menu_categories (key) on update cascade on delete restrict,
  name text not null check (char_length(name) between 1 and 60),
  description text not null default '' check (char_length(description) <= 600),
  price numeric(10, 2) not null check (price >= 0),
  -- Fotoğraf yoksa çizilen illüstrasyon tipi ve tonu (components/ProductArt).
  art text not null default 'latte' check (art in ('latte', 'espresso', 'turkish', 'iced', 'lemonade', 'tea', 'herbal', 'kunefe', 'cake', 'croissant', 'plate')),
  tint text not null default '#C9A27A' check (tint ~ '^#[0-9A-Fa-f]{6}$'),
  tags text[] not null default '{}' check (cardinality(tags) <= 4),
  kcal int check (kcal between 0 and 3000),
  popular boolean not null default false,
  image_key text check (image_key is null or image_key ~ '^[a-z0-9]{1,10}$'),
  image_url text check (image_url is null or image_url ~ '^https://'),
  is_available boolean not null default true,
  sort int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index products_category_idx on public.products (category_key, sort);

-- Ana sayfa "Serenity'de denediniz mi?" (henüz denemediğin ürünler).
create table public.product_picks (
  product_id text primary key references public.products (id) on update cascade on delete cascade,
  reason text not null check (char_length(reason) between 1 and 40),
  note text not null default '' check (char_length(note) <= 160),
  sort int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- Kampanyalar (detay sayfası) ----------
create table public.campaigns (
  id text primary key check (id ~ '^[a-z0-9-]{2,60}$'),
  eyebrow text check (char_length(eyebrow) <= 48),
  title text not null check (char_length(title) between 1 and 60),
  text text not null default '' check (char_length(text) <= 160),
  detail text not null default '' check (char_length(detail) <= 1200),
  colors text[] not null default array['#2D5925', '#193B24'] check (cardinality(colors) = 2),
  icon text not null default 'ticket-percent' check (char_length(icon) <= 40),
  badge text check (char_length(badge) <= 12),
  image_key text check (image_key is null or image_key ~ '^[a-z0-9]{1,10}$'),
  image_url text check (image_url is null or image_url ~ '^https://'),
  starts_at timestamptz,
  ends_at timestamptz,
  sort int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);

-- Ana sayfa fırsat bannerları → kampanya detayı. title içinde {ad} → kullanıcının adı.
-- highlight: "Sana özel" etiketi. min_tier: yalnız bu seviye ve üstündekilere gösterilir.
create table public.offers (
  id text primary key check (id ~ '^[a-z0-9-]{2,60}$'),
  campaign_id text references public.campaigns (id) on update cascade on delete cascade,
  eyebrow text check (char_length(eyebrow) <= 48),
  title text not null check (char_length(title) between 1 and 80),
  text text not null default '' check (char_length(text) <= 120),
  expires_label text check (char_length(expires_label) <= 40),
  highlight boolean not null default false,
  min_tier text,
  image_key text check (image_key is null or image_key ~ '^[a-z0-9]{1,10}$'),
  image_url text check (image_url is null or image_url ~ '^https://'),
  starts_at timestamptz,
  ends_at timestamptz,
  sort int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- Serenity Journal (blog) ----------
-- body: [ "paragraf", {"h":"ara başlık"}, {"quote":"alıntı"} ]
create table public.posts (
  id text primary key check (id ~ '^[a-z0-9-]{2,60}$'),
  category text not null default 'Serenity' check (char_length(category) <= 30),
  title text not null check (char_length(title) between 1 and 120),
  excerpt text not null default '' check (char_length(excerpt) <= 240),
  author text not null default 'Serenity Mutfağı' check (char_length(author) <= 60),
  author_role text check (char_length(author_role) <= 60),
  minutes int not null default 3 check (minutes between 1 and 60),
  body jsonb not null default '[]'::jsonb check (jsonb_typeof(body) = 'array'),
  image_key text check (image_key is null or image_key ~ '^[a-z0-9]{1,10}$'),
  image_url text check (image_url is null or image_url ~ '^https://'),
  featured boolean not null default false,
  published_at timestamptz not null default now(),
  sort int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index posts_published_idx on public.posts (published_at desc);

-- Ana sayfa hikâye kartları → ilgili yazı.
create table public.stories (
  id text primary key check (id ~ '^[a-z0-9-]{2,60}$'),
  eyebrow text check (char_length(eyebrow) <= 30),
  title text not null check (char_length(title) between 1 and 60),
  post_id text references public.posts (id) on update cascade on delete set null,
  image_key text check (image_key is null or image_key ~ '^[a-z0-9]{1,10}$'),
  image_url text check (image_url is null or image_url ~ '^https://'),
  sort int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- Üyelik seviyeleri (toplam kahveye göre) ----------
create table public.tiers (
  id text primary key check (id ~ '^[a-z0-9-]{2,30}$'),
  name text not null check (char_length(name) between 1 and 30),
  min_coffee int not null check (min_coffee >= 0),
  perk text not null default '' check (char_length(perk) <= 120),
  icon text not null default 'leaf' check (char_length(icon) <= 40),
  sort int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index tiers_min_idx on public.tiers (min_coffee) where is_active;

alter table public.offers add constraint offers_min_tier_fk foreign key (min_tier)
  references public.tiers (id) on update cascade on delete set null;

-- ---------- Rozetler: ölçüt sunucuda hesaplanır (get_my_state → metrics) ----------
create table public.achievements (
  id text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  name text not null check (char_length(name) between 1 and 40),
  description text not null default '' check (char_length(description) <= 120),
  icon text not null default 'award' check (char_length(icon) <= 40),
  metric text not null check (metric in ('total_coffee', 'rewards_redeemed', 'gifts_sent', 'invites', 'morning_coffee',
    'night_coffee', 'game_top3', 'game_days', 'wheel_spins', 'coupons_used', 'feedback_sent')),
  target int not null default 1 check (target between 1 and 100000),
  sort int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- Oyunlar (HTML oyunlar uygulamaya gömülüdür; panel metin/görünürlük/ödül yönetir) ----------
create table public.games (
  id text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  name text not null check (char_length(name) between 1 and 40),
  tagline text not null default '' check (char_length(tagline) <= 80),
  genre text not null default '' check (char_length(genre) <= 20),
  colors text[] not null default array['#2D5925', '#193B24'] check (cardinality(colors) = 2),
  icon text not null default 'gamepad-2' check (char_length(icon) <= 40),
  badge text check (char_length(badge) <= 16),
  prize boolean not null default true,
  -- Kabul edilen en yüksek skor (hile koruması). Üstündeki skorlar reddedilir.
  max_score int not null default 1000000 check (max_score > 0),
  sort int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- Günün Çarkı dilimleri ----------
create table public.wheel_prizes (
  id text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  icon text not null default 'ticket-percent' check (char_length(icon) <= 40),
  value text not null check (char_length(value) between 1 and 10),
  label text not null check (char_length(label) between 1 and 16),
  title text not null check (char_length(title) between 1 and 80),
  detail text not null default '' check (char_length(detail) <= 160),
  weight int not null default 10 check (weight between 0 and 1000),
  tone text not null default 'cream' check (tone in ('cream', 'green', 'gold', 'forest')),
  valid_days int check (valid_days between 1 and 90),
  sort int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- Yasal metinler (uygulamada gösterilir; kaynak: serentycafe-landing/src/content/legal) ----------
create table public.legal_documents (
  slug text primary key check (slug ~ '^[a-z0-9-]{2,40}$'),
  title text not null,
  body_md text not null default '',
  version text not null default '1.0' check (char_length(version) <= 20),
  published_at timestamptz not null default now(),
  sort int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Ortak erişim kuralları: anon yalnız aktif kaydı okur, panel modülü olan okur/yazar.
-- -----------------------------------------------------------------------------
do $$
declare
  r record;
begin
  for r in
    select * from (values
      ('menu_categories', 'menu'),
      ('products', 'menu'),
      ('product_picks', 'menu'),
      ('campaigns', 'campaigns'),
      ('offers', 'campaigns'),
      ('posts', 'content'),
      ('stories', 'content'),
      ('tiers', 'loyalty'),
      ('achievements', 'loyalty'),
      ('games', 'games'),
      ('wheel_prizes', 'wheel'),
      ('legal_documents', 'legal')
    ) as t(tbl, module)
  loop
    execute format('alter table public.%I enable row level security', r.tbl);
    execute format('create policy %I on public.%I for select to anon using (is_active)', r.tbl || '_anon_read', r.tbl);
    execute format('create policy %I on public.%I for select to authenticated using (is_active or public.has_panel_perm(%L))', r.tbl || '_auth_read', r.tbl, r.module);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.has_panel_perm(%L, true))', r.tbl || '_panel_insert', r.tbl, r.module);
    execute format('create policy %I on public.%I for update to authenticated using (public.has_panel_perm(%L, true)) with check (public.has_panel_perm(%L, true))', r.tbl || '_panel_update', r.tbl, r.module, r.module);
    execute format('create policy %I on public.%I for delete to authenticated using (public.has_panel_perm(%L, true))', r.tbl || '_panel_delete', r.tbl, r.module);
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', r.tbl || '_updated', r.tbl);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_row_change()', r.tbl || '_audit', r.tbl);
    execute format('revoke all on public.%I from anon, authenticated', r.tbl);
    execute format('grant select on public.%I to anon', r.tbl);
    execute format('grant select, insert, update, delete on public.%I to authenticated', r.tbl);
  end loop;
end $$;

-- Metin değişince yayın tarihi yenilenir (sürüm panelden/seed'den verilir).
create or replace function public.legal_touch()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.body_md is distinct from old.body_md or new.title is distinct from old.title or new.version is distinct from old.version then
    new.published_at := now();
  end if;
  return new;
end $$;
create trigger legal_documents_touch before update on public.legal_documents
  for each row execute function public.legal_touch();
