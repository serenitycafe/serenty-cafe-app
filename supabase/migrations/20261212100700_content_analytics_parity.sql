-- =============================================================================
-- Koordinat eşitliği — Anasayfa İçeriği, Serenity Journal ve Analiz → Journal
-- =============================================================================
-- Koordinat kaynakları: home_content.sql (Duyurular + Nasıl Çalışır), blog.sql (yorumlar,
-- etiketler, yazı sonu soru), analytics_blog.sql (okunma analizi), akilli_moduller.sql
-- (İçerik Takvimi'nin panel tarafı). AI kampanyalar / kurulumlar / oyun detayı:
-- 20261212100700_content_analytics_parity_2.sql.
--
--   home_announcements      Anasayfa "Duyurular" satırları (panel: Anasayfa İçeriği → Duyurular).
--                           starts_at / ends_at: İçerik Takvimi açıkken panelde planlanır;
--                           uygulama pencere dışındakini göstermez (cron gerekmez).
--   app_settings 'home.how_it_works'
--                           "Huzur Kartı Nasıl Çalışır?" kartı (herkese açık ayar; modül content).
--                           { eyebrow, title, subtitle, steps: [{ title, text, image }] }
--                           Metinlerde {damga} / {bedava} / {damga+1} yer tutucuları.
--   posts.tags / posts.question
--                           Journal yazısının etiketleri (ilgili yazılar) ve yazı sonu soru.
--                           Gövde blokları genişledi: "metin **kalın**", {h}, {quote},
--                           {list: [..]}, {img: url, w, h} (eski uygulama bilinmeyeni atlar).
--   post_comments           Journal yorumları + tek seviye yanıtlar. Uygulama yalnız RPC'lerle
--                           okur/yazar (isim "Ad S." maskelenir, hız sınırı). Panel (content)
--                           tüm yorumları görür ve siler.
--   analytics_blog_detail   Analiz → Journal: app_events'teki blog_* olaylarından okunma.
--   content_calendar_enabled
--                           İçerik Takvimi modülü (smart.content_calendar) açık mı — ayar
--                           'settings' modülünde olduğundan içerik yetkilisi tabloyu okuyamaz.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) Duyurular
-- -----------------------------------------------------------------------------
create table if not exists public.home_announcements (
  id text primary key check (id ~ '^[a-z0-9-]{2,60}$'),
  title text not null default '' check (char_length(title) <= 80),
  text text not null default '' check (char_length(text) <= 240),
  icon text not null default 'cafe' check (icon in ('cafe', 'ribbon', 'gift', 'star', 'megaphone', 'sparkles')),
  starts_at timestamptz,
  ends_at timestamptz,
  sort int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint home_announcements_text_chk check (char_length(btrim(title)) > 0 or char_length(btrim(text)) > 0),
  constraint home_announcements_window_chk check (ends_at is null or starts_at is null or ends_at > starts_at)
);
create index if not exists home_announcements_sort_idx on public.home_announcements (sort, id);
alter table public.home_announcements enable row level security;

drop policy if exists home_announcements_anon_read on public.home_announcements;
create policy home_announcements_anon_read on public.home_announcements for select to anon using (is_active);
drop policy if exists home_announcements_auth_read on public.home_announcements;
create policy home_announcements_auth_read on public.home_announcements for select to authenticated
  using (is_active or public.has_panel_perm('content'));
drop policy if exists home_announcements_panel_insert on public.home_announcements;
create policy home_announcements_panel_insert on public.home_announcements for insert to authenticated
  with check (public.has_panel_perm('content', true));
drop policy if exists home_announcements_panel_update on public.home_announcements;
create policy home_announcements_panel_update on public.home_announcements for update to authenticated
  using (public.has_panel_perm('content', true)) with check (public.has_panel_perm('content', true));
drop policy if exists home_announcements_panel_delete on public.home_announcements;
create policy home_announcements_panel_delete on public.home_announcements for delete to authenticated
  using (public.has_panel_perm('content', true));

drop trigger if exists home_announcements_updated on public.home_announcements;
create trigger home_announcements_updated before update on public.home_announcements
  for each row execute function public.set_updated_at();
drop trigger if exists home_announcements_audit on public.home_announcements;
create trigger home_announcements_audit after insert or update or delete on public.home_announcements
  for each row execute function public.audit_row_change();

revoke all on public.home_announcements from anon, authenticated;
grant select on public.home_announcements to anon;
grant select, insert, update, delete on public.home_announcements to authenticated;

-- -----------------------------------------------------------------------------
-- 2) "Nasıl Çalışır" — herkese açık ayar (panel content modülüyle günceller)
-- -----------------------------------------------------------------------------
insert into public.app_settings (key, value, is_public, description) values
  ('home.how_it_works', jsonb_build_object(
     'eyebrow', 'Kolay ve keyifli',
     'title', 'Huzur Kartı Nasıl Çalışır?',
     'subtitle', 'Daha fazla kahve, daha fazla ödül. Sadece 3 adımda hemen başla.',
     'steps', jsonb_build_array(
       jsonb_build_object('title', 'Kasadaki QR kodu okut',
         'text', 'Ödemeden önce kasadaki QR kodu uygulamayla okut, yaprağını al.', 'image', ''),
       jsonb_build_object('title', 'Her kahvede bir yaprak kazan',
         'text', 'Her alışverişte yaprak biriktir, seviyeni yükselt.', 'image', ''),
       jsonb_build_object('title', '{damga} yaprak, {bedava} kahve bedava!',
         'text', '{damga} yaprak biriktirdiğinde {bedava} kahven bizden.', 'image', ''))),
   true, 'Anasayfa · Nasıl Çalışır kartı')
on conflict (key) do nothing;

-- -----------------------------------------------------------------------------
-- 3) Journal: etiketler + yazı sonu soru
-- -----------------------------------------------------------------------------
alter table public.posts add column if not exists tags text[] not null default '{}';
alter table public.posts add column if not exists question text not null default '';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'posts_tags_chk') then
    alter table public.posts add constraint posts_tags_chk
      check (cardinality(tags) <= 10 and coalesce(char_length(array_to_string(tags, '')), 0) <= 300);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'posts_question_chk') then
    alter table public.posts add constraint posts_question_chk check (char_length(question) <= 200);
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 4) Journal yorumları
-- -----------------------------------------------------------------------------
create table if not exists public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id text not null references public.posts (id) on update cascade on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- Yanıtlar tek seviye: parent_id → ana yorum (ana yorum silinince yanıtları da gider).
  parent_id uuid references public.post_comments (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  edited_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists post_comments_post_idx on public.post_comments (post_id, created_at desc);
create index if not exists post_comments_parent_idx on public.post_comments (parent_id, created_at);
create index if not exists post_comments_user_idx on public.post_comments (user_id, created_at desc);
alter table public.post_comments enable row level security;

-- Doğrudan erişim yalnız panelde (content): okuma ve silme. Uygulama RPC kullanır.
drop policy if exists post_comments_panel_read on public.post_comments;
create policy post_comments_panel_read on public.post_comments for select to authenticated
  using (public.has_panel_perm('content'));
drop policy if exists post_comments_panel_delete on public.post_comments;
create policy post_comments_panel_delete on public.post_comments for delete to authenticated
  using (public.has_panel_perm('content', true));
revoke all on public.post_comments from anon, authenticated;
grant select, delete on public.post_comments to authenticated;

drop trigger if exists post_comments_audit on public.post_comments;
create trigger post_comments_audit after delete on public.post_comments
  for each row execute function public.audit_row_change();

-- Yazı uygulamada yayında mı (aktif ve zamanı gelmiş)?
create or replace function public._post_live(p_post text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.posts p where p.id = p_post and p.is_active and p.published_at <= now())
$$;
revoke all on function public._post_live(text) from public, anon, authenticated;

create or replace function public._post_comment_json(c public.post_comments, p_first text, p_last text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id, 'parent_id', c.parent_id, 'body', c.body, 'created_at', c.created_at,
    'edited', c.edited_at is not null,
    'author', public.short_name(p_first, p_last),
    'mine', c.user_id = auth.uid())
$$;
revoke all on function public._post_comment_json(public.post_comments, text, text) from public, anon, authenticated;

-- Yorumlar: ana yorumlar en yeni önce (30'ar), her birinin yanıtları eskiden yeniye.
-- p_before: önceki sayfanın son ana yorumunun zamanı. Dönüş: { total, items: [...] }.
create or replace function public.post_comments_list(p_post text, p_before timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._require_user();
  if not public._post_live(p_post) then
    return jsonb_build_object('total', 0, 'items', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'total', (select count(*) from public.post_comments c where c.post_id = p_post),
    'items', coalesce((
      select jsonb_agg(public._post_comment_json(c, pr.first_name, pr.last_name) || jsonb_build_object(
               'replies', coalesce((
                 select jsonb_agg(public._post_comment_json(r, rp.first_name, rp.last_name) order by r.created_at)
                   from public.post_comments r left join public.profiles rp on rp.id = r.user_id
                  where r.parent_id = c.id), '[]'::jsonb))
             order by c.created_at desc)
        from (select * from public.post_comments x
               where x.post_id = p_post and x.parent_id is null
                 and (p_before is null or x.created_at < p_before)
               order by x.created_at desc limit 30) c
        left join public.profiles pr on pr.id = c.user_id), '[]'::jsonb));
end $$;

-- Yorum / yanıt yaz. Hız sınırı: kişi başına 15 sn'de 1, günde 30.
-- Dönüş: { ok:true, comment } ya da { ok:false, code, message }.
create or replace function public.post_comment_add(p_post text, p_body text, p_parent uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user   uuid := public._require_user();
  v_body   text := btrim(coalesce(p_body, ''));
  v_parent uuid;
  v_row    public.post_comments;
  v_pr     public.profiles;
begin
  if char_length(v_body) = 0 then
    return jsonb_build_object('ok', false, 'code', 'empty', 'message', 'Yorum boş olamaz');
  end if;
  if char_length(v_body) > 1000 then
    return jsonb_build_object('ok', false, 'code', 'long', 'message', 'Yorum en fazla 1000 karakter olabilir');
  end if;
  if not public._post_live(p_post) then
    return jsonb_build_object('ok', false, 'code', 'post', 'message', 'Yazı bulunamadı');
  end if;
  if p_parent is not null then
    select coalesce(c.parent_id, c.id) into v_parent from public.post_comments c where c.id = p_parent and c.post_id = p_post;
    if v_parent is null then
      return jsonb_build_object('ok', false, 'code', 'parent', 'message', 'Yanıtlanan yorum silinmiş');
    end if;
  end if;
  if exists (select 1 from public.post_comments where user_id = v_user and created_at > now() - interval '15 seconds') then
    return jsonb_build_object('ok', false, 'code', 'rate', 'message', 'Biraz bekleyip tekrar dene');
  end if;
  if (select count(*) from public.post_comments where user_id = v_user and created_at > now() - interval '1 day') >= 30 then
    return jsonb_build_object('ok', false, 'code', 'daily', 'message', 'Bugünlük yorum sınırına ulaştın');
  end if;

  insert into public.post_comments (post_id, user_id, body, parent_id)
  values (p_post, v_user, v_body, v_parent) returning * into v_row;
  select * into v_pr from public.profiles where id = v_user;
  return jsonb_build_object('ok', true, 'comment',
    public._post_comment_json(v_row, v_pr.first_name, v_pr.last_name) || jsonb_build_object('replies', '[]'::jsonb));
end $$;

-- Kendi yorumunu düzenle (yönetici başkasınınkini düzenleyemez — yalnız siler).
create or replace function public.post_comment_update(p_id uuid, p_body text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public._require_user();
  v_body text := btrim(coalesce(p_body, ''));
  v_row  public.post_comments;
begin
  if char_length(v_body) = 0 then
    return jsonb_build_object('ok', false, 'code', 'empty', 'message', 'Yorum boş olamaz');
  end if;
  if char_length(v_body) > 1000 then
    return jsonb_build_object('ok', false, 'code', 'long', 'message', 'Yorum en fazla 1000 karakter olabilir');
  end if;
  update public.post_comments
     set body = v_body, edited_at = case when body is distinct from v_body then now() else edited_at end
   where id = p_id and user_id = v_user
  returning * into v_row;
  if v_row.id is null then
    return jsonb_build_object('ok', false, 'code', 'not_found', 'message', 'Yorum bulunamadı');
  end if;
  return jsonb_build_object('ok', true, 'comment',
    jsonb_build_object('id', v_row.id, 'body', v_row.body, 'edited', v_row.edited_at is not null));
end $$;

-- Kendi yorumunu sil (panelde content düzenleme yetkisi olan her yorumu silebilir).
create or replace function public.post_comment_delete(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  perform public._require_user();
  delete from public.post_comments
   where id = p_id and (user_id = auth.uid() or public.has_panel_perm('content', true));
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', v_n > 0, 'deleted', v_n > 0);
end $$;

-- Panel: bir yazının tüm yorumları (tam ad ve e-posta yalnız panelde) ya da p_post null ise
-- yazı başına yorum sayıları ({ post_id: n }).
create or replace function public.post_comments_admin(p_post text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._need('content');
  if p_post is null then
    return coalesce((select jsonb_object_agg(post_id, n) from (
      select c.post_id, count(*) as n from public.post_comments c group by c.post_id) t), '{}'::jsonb);
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', c.id, 'post_id', c.post_id, 'parent_id', c.parent_id, 'body', c.body,
             'created_at', c.created_at, 'edited_at', c.edited_at, 'user_id', c.user_id,
             'profiles', jsonb_build_object('first_name', p.first_name, 'last_name', p.last_name, 'email', p.email))
           order by c.created_at desc)
      from public.post_comments c left join public.profiles p on p.id = c.user_id
     where c.post_id = p_post), '[]'::jsonb);
end $$;

revoke all on function public.post_comments_list(text, timestamptz) from public, anon;
revoke all on function public.post_comment_add(text, text, uuid) from public, anon;
revoke all on function public.post_comment_update(uuid, text) from public, anon;
revoke all on function public.post_comment_delete(uuid) from public, anon;
revoke all on function public.post_comments_admin(text) from public, anon;
grant execute on function public.post_comments_list(text, timestamptz) to authenticated;
grant execute on function public.post_comment_add(text, text, uuid) to authenticated;
grant execute on function public.post_comment_update(uuid, text) to authenticated;
grant execute on function public.post_comment_delete(uuid) to authenticated;
grant execute on function public.post_comments_admin(text) to authenticated;

-- -----------------------------------------------------------------------------
-- 5) İçerik Takvimi açık mı (panel: zamanlama alanlarını gösterir)
-- -----------------------------------------------------------------------------
create or replace function public.content_calendar_enabled()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((public.setting('smart.content_calendar') ->> 'enabled')::boolean, false)
$$;
revoke all on function public.content_calendar_enabled() from public, anon;
grant execute on function public.content_calendar_enabled() to authenticated;

-- -----------------------------------------------------------------------------
-- 6) Analiz → Journal (Koordinat analytics_blog.sql)
-- -----------------------------------------------------------------------------
-- Olaylar (uygulama src/lib/journal.js → track):
--   blog_list_viewed  { from }                        Journal listesi göründü
--   blog_post_viewed  { post_id, category, from }     yazı açıldı
--   blog_scroll_depth { post_id, depth, seconds }     %25/50/75/100 ilk geçiş
--   blog_post_read    { post_id, seconds }            sonuna kadar kaydırdı
--   blog_post_exit    { post_id, seconds, max_depth, completed, exit }  okuma oturumu
-- Personel/yönetici hesaplarının olayları sayılmaz.
-- "reactions" alanı Koordinat'taki gibi YORUM sayısıdır (panel bileşeni aynı alanı okur).
create or replace function public.analytics_blog_detail(p_from timestamptz default null, p_to timestamptz default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_totals  jsonb;
  v_posts   jsonb;
  v_sources jsonb;
begin
  perform public._need('analytics');

  create temp table if not exists _blog_ev (user_id uuid, name text, props jsonb, created_at timestamptz) on commit drop;
  truncate pg_temp._blog_ev;
  insert into pg_temp._blog_ev
  select e.user_id, e.name, e.props, e.created_at
    from public.app_events e
    left join public.profiles p on p.id = e.user_id
   where e.name in ('blog_list_viewed', 'blog_post_viewed', 'blog_post_read', 'blog_post_exit')
     and (p_from is null or e.created_at >= p_from)
     and (p_to is null or e.created_at < p_to)
     and coalesce(p.role, 'customer') = 'customer';

  with ex as (
    select nullif(props ->> 'seconds', '')::numeric as s,
           nullif(props ->> 'max_depth', '')::numeric as d,
           coalesce((props ->> 'completed')::boolean, false) as done
      from pg_temp._blog_ev where name = 'blog_post_exit'
  )
  select jsonb_build_object(
    'visitors', (select count(distinct user_id) from pg_temp._blog_ev),
    'list_visitors', (select count(distinct user_id) from pg_temp._blog_ev where name = 'blog_list_viewed'),
    'list_views', (select count(*) from pg_temp._blog_ev where name = 'blog_list_viewed'),
    'post_views', (select count(*) from pg_temp._blog_ev where name = 'blog_post_viewed'),
    'readers', (select count(distinct user_id) from pg_temp._blog_ev where name = 'blog_post_viewed'),
    'sessions', (select count(*) from ex),
    'avg_s', (select round(avg(s))::int from ex),
    'median_s', (select round(percentile_cont(0.5) within group (order by s))::int from ex),
    'avg_depth', (select round(avg(d))::int from ex),
    'completion_rate', (select case when count(*) = 0 then null
                               else round(100.0 * count(*) filter (where done) / count(*))::int end from ex)
  ) into v_totals;

  with v as (
    select props ->> 'post_id' as pid, user_id from pg_temp._blog_ev where name = 'blog_post_viewed'
  ), r as (
    select props ->> 'post_id' as pid, user_id from pg_temp._blog_ev where name = 'blog_post_read'
  ), x as (
    select props ->> 'post_id' as pid,
           nullif(props ->> 'seconds', '')::numeric as s,
           coalesce(nullif(props ->> 'max_depth', '')::numeric, 0) as d
      from pg_temp._blog_ev where name = 'blog_post_exit'
  ), vv as (
    select pid, count(*) as views, count(distinct user_id) as readers from v group by pid
  ), rr as (
    select pid, count(distinct user_id) as completed_readers from r group by pid
  ), xx as (
    select pid, count(*) as sessions,
           round(avg(s))::int as avg_s,
           round(percentile_cont(0.5) within group (order by s))::int as median_s,
           round(avg(d))::int as avg_depth,
           round(100.0 * count(*) filter (where d >= 25) / count(*))::int as d25,
           round(100.0 * count(*) filter (where d >= 50) / count(*))::int as d50,
           round(100.0 * count(*) filter (where d >= 75) / count(*))::int as d75,
           round(100.0 * count(*) filter (where d >= 100) / count(*))::int as d100,
           count(*) filter (where s < 15) as lt15,
           count(*) filter (where s >= 15 and s < 60) as s15_60,
           count(*) filter (where s >= 60 and s < 180) as m1_3,
           count(*) filter (where s >= 180) as gt3
      from x group by pid
  ), rx as (
    select c.post_id as pid, count(*) as reactions from public.post_comments c group by c.post_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'post_id', p.id, 'title', p.title, 'slug', p.id,
           'cover_image', p.image_url, 'image_key', p.image_key, 'category', p.category,
           'is_published', p.is_active,
           'views', coalesce(vv.views, 0), 'readers', coalesce(vv.readers, 0),
           'completed_readers', coalesce(rr.completed_readers, 0),
           'read_rate', case when coalesce(vv.readers, 0) = 0 then null
                             else round(100.0 * coalesce(rr.completed_readers, 0) / vv.readers)::int end,
           'sessions', coalesce(xx.sessions, 0), 'avg_s', xx.avg_s, 'median_s', xx.median_s,
           'avg_depth', xx.avg_depth, 'd25', xx.d25, 'd50', xx.d50, 'd75', xx.d75, 'd100', xx.d100,
           'lt15', coalesce(xx.lt15, 0), 's15_60', coalesce(xx.s15_60, 0),
           'm1_3', coalesce(xx.m1_3, 0), 'gt3', coalesce(xx.gt3, 0),
           'reactions', coalesce(rx.reactions, 0))
         order by coalesce(vv.views, 0) desc, p.published_at desc nulls last), '[]'::jsonb)
    into v_posts
    from public.posts p
    left join vv on vv.pid = p.id
    left join rr on rr.pid = p.id
    left join xx on xx.pid = p.id
    left join rx on rx.pid = p.id
   where p.is_active or vv.views is not null;

  select coalesce(jsonb_agg(jsonb_build_object('source', src, 'n', n) order by n desc), '[]'::jsonb)
    into v_sources
    from (select coalesce(props ->> 'from', 'bilinmiyor') as src, count(*) as n
            from pg_temp._blog_ev where name = 'blog_post_viewed' group by 1) t;

  return jsonb_build_object('totals', v_totals, 'posts', v_posts, 'sources', v_sources);
end $$;

revoke all on function public.analytics_blog_detail(timestamptz, timestamptz) from public, anon;
grant execute on function public.analytics_blog_detail(timestamptz, timestamptz) to authenticated;
