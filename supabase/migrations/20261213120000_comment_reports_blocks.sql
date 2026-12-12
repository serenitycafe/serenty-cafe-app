-- Yorum şikayeti + kullanıcı engelleme (App Store 1.2 / Google Play UGC politikası).
--
-- • comment_reports: kullanıcı bir yorumu sebebiyle şikayet eder (aynı yoruma bir kez). Şikayet edilen yorum
--   şikayet edene bir daha gösterilmez; panel (content) şikayet sayısını görür, yorumu siler veya şikayeti kapatır.
-- • user_blocks: kullanıcı bir yorumun yazarını engeller; o kişinin tüm yorum/yanıtları engelleyene gösterilmez.
--   Yazarın kimliği istemciye verilmez: engelleme yorum kimliğiyle yapılır, sunucu yazarı bulur.
-- • post_comments_list: engellenenlerin ve şikayet edilenlerin yorumlarını çıkarır (sayı dahil).
-- • post_comments_admin: her yoruma açık şikayet sayısı ve sebepleri eklenir.

create table if not exists public.comment_reports (
  id bigint generated always as identity primary key,
  comment_id uuid not null references public.post_comments (id) on delete cascade,
  reporter_id uuid not null references auth.users (id) on delete cascade,
  reason text not null check (reason in ('harassment', 'hate', 'sexual', 'spam', 'other')),
  status text not null default 'open' check (status in ('open', 'dismissed')),
  created_at timestamptz not null default now(),
  unique (comment_id, reporter_id)
);
create index if not exists comment_reports_comment_idx on public.comment_reports (comment_id) where status = 'open';

create table if not exists public.user_blocks (
  blocker_id uuid not null references auth.users (id) on delete cascade,
  blocked_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index if not exists user_blocks_blocked_idx on public.user_blocks (blocked_id);

alter table public.comment_reports enable row level security;
alter table public.user_blocks enable row level security;
revoke all on public.comment_reports from anon, authenticated;
revoke all on public.user_blocks from anon, authenticated;

-- Panel (content) şikayetleri okur; uygulama yalnız RPC kullanır.
drop policy if exists comment_reports_panel_read on public.comment_reports;
create policy comment_reports_panel_read on public.comment_reports for select to authenticated
  using (public.has_panel_perm('content'));
grant select on public.comment_reports to authenticated;

-- Yorumu şikayet et. Dönüş: { ok } ya da { ok:false, message }.
create or replace function public.post_comment_report(p_comment uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public._require_user();
  v_author uuid;
begin
  select c.user_id into v_author from public.post_comments c where c.id = p_comment;
  if not found then
    return jsonb_build_object('ok', false, 'message', 'Yorum bulunamadı.');
  end if;
  if v_author = v_user then
    return jsonb_build_object('ok', false, 'message', 'Kendi yorumunu şikayet edemezsin.');
  end if;
  if p_reason is null or p_reason not in ('harassment', 'hate', 'sexual', 'spam', 'other') then
    p_reason := 'other';
  end if;
  insert into public.comment_reports (comment_id, reporter_id, reason)
  values (p_comment, v_user, p_reason)
  on conflict (comment_id, reporter_id) do nothing;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.post_comment_report(uuid, text) from public, anon;
grant execute on function public.post_comment_report(uuid, text) to authenticated;

-- Yorumun yazarını engelle. Dönüş: { ok } ya da { ok:false, message }.
create or replace function public.user_block_by_comment(p_comment uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public._require_user();
  v_author uuid;
begin
  select c.user_id into v_author from public.post_comments c where c.id = p_comment;
  if v_author is null then
    return jsonb_build_object('ok', false, 'message', 'Yorum bulunamadı.');
  end if;
  if v_author = v_user then
    return jsonb_build_object('ok', false, 'message', 'Kendini engelleyemezsin.');
  end if;
  insert into public.user_blocks (blocker_id, blocked_id) values (v_user, v_author)
  on conflict do nothing;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.user_block_by_comment(uuid) from public, anon;
grant execute on function public.user_block_by_comment(uuid) to authenticated;

-- Engellediklerim (yeniden eskiye). Dönüş: [{ id, name, created_at }]. id yalnız engeli kaldırmak içindir.
create or replace function public.my_blocked_users()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := public._require_user();
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', b.blocked_id, 'name', public.short_name(p.first_name, p.last_name), 'created_at', b.created_at)
                     order by b.created_at desc)
      from public.user_blocks b left join public.profiles p on p.id = b.blocked_id
     where b.blocker_id = v_user), '[]'::jsonb);
end $$;
revoke all on function public.my_blocked_users() from public, anon;
grant execute on function public.my_blocked_users() to authenticated;

create or replace function public.user_unblock(p_user uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public._require_user();
begin
  delete from public.user_blocks where blocker_id = v_user and blocked_id = p_user;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.user_unblock(uuid) from public, anon;
grant execute on function public.user_unblock(uuid) to authenticated;

-- Görünürlük: engellediğim kişilerin ve şikayet ettiğim yorumların dışındakiler.
create or replace function public._comment_visible(c public.post_comments, p_viewer uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.user_blocks b where b.blocker_id = p_viewer and b.blocked_id = c.user_id)
     and not exists (select 1 from public.comment_reports r where r.reporter_id = p_viewer and r.comment_id = c.id)
$$;
revoke all on function public._comment_visible(public.post_comments, uuid) from public, anon, authenticated;

create or replace function public.post_comments_list(p_post text, p_before timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := public._require_user();
begin
  if not public._post_live(p_post) then
    return jsonb_build_object('total', 0, 'items', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'total', (select count(*) from public.post_comments c
               where c.post_id = p_post and public._comment_visible(c, v_user)
                 and (c.parent_id is null or exists (select 1 from public.post_comments pc
                                                      where pc.id = c.parent_id and public._comment_visible(pc, v_user)))),
    'items', coalesce((
      select jsonb_agg(public._post_comment_json(c, pr.first_name, pr.last_name) || jsonb_build_object(
               'replies', coalesce((
                 select jsonb_agg(public._post_comment_json(r, rp.first_name, rp.last_name) order by r.created_at)
                   from public.post_comments r left join public.profiles rp on rp.id = r.user_id
                  where r.parent_id = c.id and public._comment_visible(r, v_user)), '[]'::jsonb))
             order by c.created_at desc)
        from (select * from public.post_comments x
               where x.post_id = p_post and x.parent_id is null
                 and public._comment_visible(x, v_user)
                 and (p_before is null or x.created_at < p_before)
               order by x.created_at desc limit 30) c
        left join public.profiles pr on pr.id = c.user_id), '[]'::jsonb));
end $$;

-- Panel: yorumlara açık şikayet sayısı + sebepleri; yazı listesinde açık şikayetli yorum sayısı.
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
             'profiles', jsonb_build_object('first_name', p.first_name, 'last_name', p.last_name, 'email', p.email),
             'reports', (select count(*) from public.comment_reports r where r.comment_id = c.id and r.status = 'open'),
             'report_reasons', coalesce((select jsonb_agg(distinct r.reason) from public.comment_reports r
                                          where r.comment_id = c.id and r.status = 'open'), '[]'::jsonb))
           order by c.created_at desc)
      from public.post_comments c left join public.profiles p on p.id = c.user_id
     where c.post_id = p_post), '[]'::jsonb);
end $$;

-- Panel: açık şikayetler (yazı başlığıyla), en yeni önce.
create or replace function public.comment_reports_admin()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._need('content');
  return coalesce((
    select jsonb_agg(row_to_json(t)::jsonb order by t.last_at desc) from (
      select c.id as comment_id, c.post_id, po.title as post_title, c.body,
             public.short_name(p.first_name, p.last_name) as author,
             count(r.id) as reports, jsonb_agg(distinct r.reason) as reasons, max(r.created_at) as last_at
        from public.comment_reports r
        join public.post_comments c on c.id = r.comment_id
        left join public.posts po on po.id = c.post_id
        left join public.profiles p on p.id = c.user_id
       where r.status = 'open'
       group by c.id, c.post_id, po.title, c.body, p.first_name, p.last_name) t), '[]'::jsonb);
end $$;
revoke all on function public.comment_reports_admin() from public, anon;
grant execute on function public.comment_reports_admin() to authenticated;

-- Panel: şikayeti kapat (yorum kalır).
create or replace function public.comment_reports_dismiss(p_comment uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public._need('content', true);
  update public.comment_reports set status = 'dismissed' where comment_id = p_comment and status = 'open';
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.comment_reports_dismiss(uuid) from public, anon;
grant execute on function public.comment_reports_dismiss(uuid) to authenticated;
