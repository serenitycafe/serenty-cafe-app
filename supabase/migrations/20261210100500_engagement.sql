-- =============================================================================
-- Serenity Cafe — 05 · Etkileşim: uygulama içi bildirimler, push token'ları, hedef kitle,
-- görüş & öneri, uygulama olayları, rozet ölçütleri ve uygulamanın tek çağrıda aldığı durum.
-- =============================================================================

-- ---------- Bildirimler ----------
-- type: campaign (ticari ileti — push yalnız pazarlama izni verenlere) · loyalty · game · system
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  type text not null default 'campaign' check (type in ('campaign', 'loyalty', 'game', 'system')),
  title text not null check (char_length(title) between 1 and 120),
  body text not null check (char_length(body) between 1 and 500),
  icon text check (char_length(icon) <= 40),
  image_url text check (image_url is null or image_url ~ '^https://'),
  href text check (public.valid_href(href)),
  -- all: herkes · segment: hedef kitle (segment jsonb) · user: belirli kişiler (segment.user_ids)
  target text not null default 'all' check (target in ('all', 'segment', 'user')),
  segment jsonb not null default '{}'::jsonb check (jsonb_typeof(segment) = 'object'),
  send_push boolean not null default true,
  status text not null default 'draft' check (status in ('draft', 'scheduled', 'sending', 'sent', 'cancelled', 'failed')),
  scheduled_at timestamptz,
  sent_at timestamptz,
  expires_at timestamptz,
  recipient_count int,
  push_stats jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.notifications enable row level security;
create index notifications_status_idx on public.notifications (status, scheduled_at);
create index notifications_sent_idx on public.notifications (sent_at desc) where sent_at is not null;
create trigger notifications_updated before update on public.notifications
  for each row execute function public.set_updated_at();

create table public.notification_recipients (
  notification_id uuid not null references public.notifications (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  primary key (notification_id, user_id)
);
alter table public.notification_recipients enable row level security;
create index notification_recipients_user_idx on public.notification_recipients (user_id);

create table public.notification_reads (
  notification_id uuid not null references public.notifications (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  read_at timestamptz not null default now(),
  hidden boolean not null default false,
  primary key (notification_id, user_id)
);
alter table public.notification_reads enable row level security;
create index notification_reads_user_idx on public.notification_reads (user_id);

create policy notifications_user_read on public.notifications for select to authenticated
  using (
    (status in ('sending', 'sent', 'failed') and sent_at is not null and (expires_at is null or expires_at > now()) and (
      target = 'all'
      or exists (select 1 from public.notification_recipients r where r.notification_id = notifications.id and r.user_id = auth.uid())
    ))
    or public.has_panel_perm('notifications')
  );
create policy notifications_panel_insert on public.notifications for insert to authenticated
  with check (public.has_panel_perm('notifications', true));
create policy notifications_panel_update on public.notifications for update to authenticated
  using (public.has_panel_perm('notifications', true)) with check (public.has_panel_perm('notifications', true));
create policy notifications_panel_delete on public.notifications for delete to authenticated
  using (public.has_panel_perm('notifications', true) and status in ('draft', 'scheduled', 'cancelled', 'failed'));
revoke all on public.notifications from anon, authenticated;
grant select, insert, update, delete on public.notifications to authenticated;
create trigger notifications_audit after insert or update or delete on public.notifications
  for each row execute function public.audit_row_change();

create policy notification_recipients_read on public.notification_recipients for select to authenticated
  using (user_id = auth.uid() or public.has_panel_perm('notifications'));
revoke all on public.notification_recipients from anon, authenticated;
grant select on public.notification_recipients to authenticated;

create policy notification_reads_own on public.notification_reads for select to authenticated
  using (user_id = auth.uid() or public.has_panel_perm('notifications'));
revoke all on public.notification_reads from anon, authenticated;
grant select on public.notification_reads to authenticated;

-- Kullanıcının bildirim kutusu (gizlenenler hariç), okunma bilgisiyle.
create or replace function public.my_notifications(p_limit int default 50)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := public._require_user(); v_since timestamptz;
begin
  select created_at - interval '30 days' into v_since from public.profiles where id = v_user;
  return coalesce((select jsonb_agg(x order by x.sent_at desc) from (
    select n.id, n.type, n.title, n.body, n.icon, n.image_url, n.href, n.sent_at, (r.read_at is not null) as read
      from public.notifications n
      left join public.notification_reads r on r.notification_id = n.id and r.user_id = v_user
     where n.status in ('sending', 'sent', 'failed') and n.sent_at is not null and n.sent_at >= v_since
       and (n.expires_at is null or n.expires_at > now())
       and (n.target = 'all' or exists (select 1 from public.notification_recipients rc where rc.notification_id = n.id and rc.user_id = v_user))
       and coalesce(r.hidden, false) = false
     order by n.sent_at desc
     limit least(greatest(coalesce(p_limit, 50), 1), 200)) x), '[]'::jsonb);
end $$;

create or replace function public.mark_notifications_read(p_ids uuid[])
returns void language sql security definer set search_path = '' as $$
  insert into public.notification_reads (notification_id, user_id)
  select n.id, auth.uid() from public.notifications n
   where n.id = any (p_ids) and auth.uid() is not null and n.status in ('sending', 'sent', 'failed') and n.sent_at is not null
  on conflict do nothing
$$;

create or replace function public.mark_all_notifications_read()
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid := public._require_user();
begin
  insert into public.notification_reads (notification_id, user_id)
  select (x ->> 'id')::uuid, v_user from jsonb_array_elements(public.my_notifications(200)) x
  on conflict do nothing;
end $$;

create or replace function public.hide_notification(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid := public._require_user();
begin
  insert into public.notification_reads (notification_id, user_id, hidden)
  select n.id, v_user, true from public.notifications n where n.id = p_id
  on conflict (notification_id, user_id) do update set hidden = true;
end $$;

-- ---------- Push token'ları (Expo) ----------
create table public.push_tokens (
  token text primary key check (token ~ '^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_\-]+\]$'),
  user_id uuid not null references public.profiles (id) on delete cascade,
  platform text check (platform in ('ios', 'android', 'web')),
  app_version text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
alter table public.push_tokens enable row level security;
create index push_tokens_user_idx on public.push_tokens (user_id) where is_active;
create policy push_tokens_own_read on public.push_tokens for select to authenticated
  using (user_id = auth.uid());
revoke all on public.push_tokens from anon, authenticated;
grant select on public.push_tokens to authenticated;

create or replace function public.register_push_token(p_token text, p_platform text default null, p_app_version text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user uuid := public._require_user();
begin
  if p_token is null or p_token !~ '^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_\-]+\]$' then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  insert into public.push_tokens (token, user_id, platform, app_version)
  values (p_token, v_user, case when p_platform in ('ios', 'android', 'web') then p_platform end, left(p_app_version, 20))
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform,
    app_version = excluded.app_version, is_active = true, last_seen_at = now();
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.unregister_push_token(p_token text)
returns void language sql security definer set search_path = '' as $$
  delete from public.push_tokens where token = p_token and user_id = auth.uid()
$$;

-- Kişisel bildirimlerin push kuyruğu (send-notification boşaltır).
create table public.push_queue (
  id bigint generated always as identity primary key,
  notification_id uuid not null references public.notifications (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);
alter table public.push_queue enable row level security;
create index push_queue_pending_idx on public.push_queue (created_at) where processed_at is null;
revoke all on public.push_queue from anon, authenticated;

-- Tek kullanıcıya uygulama içi bildirim (+ push kuyruğa alınır). Sunucu fonksiyonları kullanır.
create or replace function public.notify_user(p_user uuid, p_type text, p_title text, p_body text, p_href text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.notifications (type, title, body, href, target, status, sent_at, send_push, recipient_count, icon)
  values (p_type, left(p_title, 120), left(p_body, 500), p_href, 'user', 'sent', now(), true, 1,
    case p_type when 'loyalty' then 'gift' when 'game' then 'trophy' when 'campaign' then 'ticket-percent' else 'bell' end)
  returning id into v_id;
  insert into public.notification_recipients (notification_id, user_id) values (v_id, p_user);
  insert into public.push_queue (notification_id, user_id) values (v_id, p_user);
  return v_id;
end $$;

-- ---------- Hedef kitle (segment) ----------
-- segment jsonb alanları (hepsi isteğe bağlı, VE ile birleşir):
--   tiers: ["defne","zeytin"]  inactive_days: 14  active_days: 30  new_days: 7  min_stamps: 5
--   has_reward: true  birthday_month: true  min_coffee / max_coffee  marketing_only: true  user_ids: ["uuid", …]
create or replace function public.segment_user_ids(p_segment jsonb)
returns table (user_id uuid) language sql stable security definer set search_path = '' as $$
  with tv as (
    select t.id, t.min_coffee, lead(t.min_coffee) over (order by t.min_coffee) as next_min
      from public.tiers t where t.is_active
  )
  select p.id
    from public.profiles p
    join public.loyalty_accounts a on a.user_id = p.id
   where p.is_active and p.role = 'customer'
     and (not (p_segment ? 'user_ids') or p.id::text in (select jsonb_array_elements_text(p_segment -> 'user_ids')))
     and (not (p_segment ? 'tiers') or exists (
           select 1 from tv where tv.id in (select jsonb_array_elements_text(p_segment -> 'tiers'))
              and a.total_coffee >= tv.min_coffee and (tv.next_min is null or a.total_coffee < tv.next_min)))
     and (not (p_segment ? 'inactive_days') or a.last_purchase_at is null
           or a.last_purchase_at < now() - make_interval(days => (p_segment ->> 'inactive_days')::int))
     and (not (p_segment ? 'active_days') or a.last_purchase_at >= now() - make_interval(days => (p_segment ->> 'active_days')::int))
     and (not (p_segment ? 'new_days') or p.created_at >= now() - make_interval(days => (p_segment ->> 'new_days')::int))
     and (not (p_segment ? 'min_stamps') or a.stamps >= (p_segment ->> 'min_stamps')::int)
     and (not (p_segment ? 'min_coffee') or a.total_coffee >= (p_segment ->> 'min_coffee')::int)
     and (not (p_segment ? 'max_coffee') or a.total_coffee <= (p_segment ->> 'max_coffee')::int)
     and (not coalesce((p_segment ->> 'has_reward')::boolean, false) or a.rewards > 0)
     and (not coalesce((p_segment ->> 'marketing_only')::boolean, false) or p.marketing_consent_at is not null)
     and (not coalesce((p_segment ->> 'birthday_month')::boolean, false)
           or extract(month from p.birth_date) = extract(month from public.tr_today()))
$$;

create or replace function public.notification_segment_count(p_segment jsonb, p_type text default 'campaign')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_users int; v_push int;
begin
  perform public._need('notifications');
  select count(*) into v_users from public.segment_user_ids(coalesce(p_segment, '{}'::jsonb));
  select count(distinct s.user_id) into v_push
    from public.segment_user_ids(coalesce(p_segment, '{}'::jsonb)) s
    join public.profiles p on p.id = s.user_id
    join public.push_tokens t on t.user_id = s.user_id and t.is_active
   where coalesce((p.notification_prefs ->> p_type)::boolean, true)
     and (p_type <> 'campaign' or p.marketing_consent_at is not null);
  return jsonb_build_object('users', v_users, 'push_reachable', v_push);
end $$;

-- Yayın: hedefleri yazar, durumu "sending" yapar. Push'u send-notification edge function yapar.
create or replace function public.notification_publish(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare n public.notifications; v_count int;
begin
  if auth.uid() is not null and not public.has_panel_perm('notifications', true) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into n from public.notifications where id = p_id for update;
  if not found or n.status not in ('draft', 'scheduled', 'failed') then
    return jsonb_build_object('ok', false, 'code', 'invalid_status');
  end if;
  if n.target = 'segment' then
    insert into public.notification_recipients (notification_id, user_id)
    select p_id, s.user_id from public.segment_user_ids(n.segment) s
    on conflict do nothing;
  elsif n.target = 'user' then
    insert into public.notification_recipients (notification_id, user_id)
    select p_id, s.user_id from public.segment_user_ids(jsonb_build_object('user_ids', coalesce(n.segment -> 'user_ids', '[]'::jsonb))) s
    on conflict do nothing;
  end if;
  select case when n.target = 'all' then (select count(*) from public.profiles p where p.is_active and p.role = 'customer')
              else (select count(*) from public.notification_recipients r where r.notification_id = p_id) end
    into v_count;
  update public.notifications set status = 'sending', sent_at = now(), recipient_count = v_count where id = p_id;
  return jsonb_build_object('ok', true, 'recipients', v_count);
end $$;

-- ---------- Görüş & öneri ----------
create table public.feedback_threads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  rating int not null check (rating between 1 and 5),
  topics text[] not null default '{}' check (cardinality(topics) <= 10),
  wants_callback boolean not null default false,
  status text not null default 'open' check (status in ('open', 'answered', 'closed')),
  unread_staff boolean not null default true,
  unread_user boolean not null default false,
  assigned_to uuid references auth.users (id) on delete set null,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
alter table public.feedback_threads enable row level security;
create index feedback_threads_user_idx on public.feedback_threads (user_id, last_message_at desc);
create index feedback_threads_status_idx on public.feedback_threads (status, last_message_at desc);

create table public.feedback_messages (
  id bigint generated always as identity primary key,
  thread_id uuid not null references public.feedback_threads (id) on delete cascade,
  sender text not null check (sender in ('user', 'staff')),
  author_id uuid references auth.users (id) on delete set null,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
alter table public.feedback_messages enable row level security;
create index feedback_messages_thread_idx on public.feedback_messages (thread_id, created_at);

create policy feedback_threads_read on public.feedback_threads for select to authenticated
  using (user_id = auth.uid() or public.has_panel_perm('feedback'));
create policy feedback_threads_panel_update on public.feedback_threads for update to authenticated
  using (public.has_panel_perm('feedback', true)) with check (public.has_panel_perm('feedback', true));
revoke all on public.feedback_threads from anon, authenticated;
grant select on public.feedback_threads to authenticated;
grant update (status, assigned_to, unread_staff) on public.feedback_threads to authenticated;

create policy feedback_messages_read on public.feedback_messages for select to authenticated
  using (exists (select 1 from public.feedback_threads t where t.id = thread_id and (t.user_id = auth.uid() or public.has_panel_perm('feedback'))));
revoke all on public.feedback_messages from anon, authenticated;
grant select on public.feedback_messages to authenticated;

create or replace function public.feedback_create(p_rating int, p_topics text[] default '{}', p_body text default null, p_callback boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user uuid := public._require_user(); v_id uuid; v_body text := left(nullif(trim(coalesce(p_body, '')), ''), 2000);
begin
  if p_rating is null or p_rating not between 1 and 5 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if not public._rate_ok(v_user, 'feedback', 5, interval '1 hour') then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;
  insert into public.feedback_threads (user_id, rating, topics, wants_callback)
  values (v_user, p_rating,
    coalesce((select array_agg(left(t, 30)) from (select unnest(coalesce(p_topics, '{}')) t limit 10) x), '{}'),
    coalesce(p_callback, false))
  returning id into v_id;
  if v_body is not null then
    insert into public.feedback_messages (thread_id, sender, author_id, body) values (v_id, 'user', v_user, v_body);
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

create or replace function public.feedback_user_reply(p_thread uuid, p_body text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user uuid := public._require_user();
begin
  if p_body is null or char_length(trim(p_body)) < 1 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if not exists (select 1 from public.feedback_threads t where t.id = p_thread and t.user_id = v_user and t.status <> 'closed') then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if not public._rate_ok(v_user, 'feedback_reply', 10, interval '10 minutes') then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;
  insert into public.feedback_messages (thread_id, sender, author_id, body) values (p_thread, 'user', v_user, left(trim(p_body), 2000));
  update public.feedback_threads set status = 'open', unread_staff = true, unread_user = false, last_message_at = now() where id = p_thread;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.my_feedback()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid := public._require_user();
begin
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', t.id, 'rating', t.rating, 'topics', t.topics, 'status', t.status, 'unread', t.unread_user,
      'created_at', t.created_at, 'last_message_at', t.last_message_at,
      'messages', coalesce((select jsonb_agg(jsonb_build_object('sender', m.sender, 'body', m.body, 'at', m.created_at) order by m.created_at)
                             from public.feedback_messages m where m.thread_id = t.id), '[]'::jsonb)
    ) order by t.last_message_at desc) from public.feedback_threads t where t.user_id = v_user), '[]'::jsonb);
end $$;

create or replace function public.feedback_mark_read(p_thread uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.feedback_threads set unread_user = false where id = p_thread and user_id = auth.uid();
  if public.has_panel_perm('feedback') then
    update public.feedback_threads set unread_staff = false where id = p_thread;
  end if;
end $$;

create or replace function public.feedback_admin_reply(p_thread uuid, p_body text, p_close boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.feedback_threads;
begin
  perform public._need('feedback', true);
  if p_body is null or char_length(trim(p_body)) < 1 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  select * into t from public.feedback_threads where id = p_thread for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  insert into public.feedback_messages (thread_id, sender, author_id, body) values (p_thread, 'staff', auth.uid(), left(trim(p_body), 2000));
  update public.feedback_threads
     set status = case when p_close then 'closed' else 'answered' end, unread_staff = false, unread_user = true, last_message_at = now()
   where id = p_thread;
  perform public.notify_user(t.user_id, 'system', 'Görüşüne yanıt geldi', left(trim(p_body), 140), '/feedback');
  perform public.log_admin_action('feedback_reply', 'feedback_thread', p_thread::text, jsonb_build_object('close', p_close));
  return jsonb_build_object('ok', true);
end $$;

-- ---------- Uygulama olayları (analiz) ----------
create table public.app_events (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles (id) on delete cascade,
  name text not null check (name ~ '^[a-z][a-z0-9_]{1,48}$'),
  props jsonb not null default '{}'::jsonb check (jsonb_typeof(props) = 'object' and pg_column_size(props) < 2000),
  platform text check (platform in ('ios', 'android', 'web')),
  app_version text check (char_length(app_version) <= 20),
  created_at timestamptz not null default now()
);
alter table public.app_events enable row level security;
create index app_events_name_idx on public.app_events (name, created_at desc);
create index app_events_user_idx on public.app_events (user_id, created_at desc);
create policy app_events_insert on public.app_events for insert to authenticated
  with check (user_id = auth.uid());
create policy app_events_panel_read on public.app_events for select to authenticated
  using (public.has_panel_perm('analytics'));
revoke all on public.app_events from anon, authenticated;
grant select, insert on public.app_events to authenticated;

-- ---------- Rozet ölçütleri ----------
create or replace function public._user_metrics(p_user uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'total_coffee', coalesce((select a.total_coffee from public.loyalty_accounts a where a.user_id = p_user), 0),
    'rewards_redeemed', coalesce((select a.rewards_redeemed from public.loyalty_accounts a where a.user_id = p_user), 0),
    'gifts_sent', (select count(*) from public.coffee_gifts g where g.sender_id = p_user),
    'invites', (select count(*) from public.profiles p where p.referred_by = p_user and p.referral_rewarded_at is not null),
    'morning_coffee', coalesce((select sum(e.stamps_delta) from public.loyalty_events e where e.user_id = p_user and e.kind = 'purchase'
                          and extract(hour from e.created_at at time zone 'Europe/Istanbul') < 9), 0),
    'night_coffee', coalesce((select sum(e.stamps_delta) from public.loyalty_events e where e.user_id = p_user and e.kind = 'purchase'
                          and extract(hour from e.created_at at time zone 'Europe/Istanbul') >= 23), 0),
    'game_top3', (select count(*) from public.game_bests b where b.user_id = p_user and b.best > 0 and (
                    select count(*) from public.game_bests o join public.profiles op on op.id = o.user_id and op.is_active and op.role = 'customer'
                     where o.game_id = b.game_id and o.month = b.month and (o.best > b.best or (o.best = b.best and o.best_at < b.best_at))) < 3),
    'game_days', (select count(*) from public.game_play_days d where d.user_id = p_user),
    'wheel_spins', (select count(*) from public.wheel_spins s where s.user_id = p_user),
    'coupons_used', (select count(*) from public.user_coupons c where c.user_id = p_user and c.used_at is not null),
    'feedback_sent', (select count(*) from public.feedback_threads f where f.user_id = p_user)
  )
$$;

-- -----------------------------------------------------------------------------
-- Uygulamanın oturum açılışında (ve yenilemede) tek çağrıda aldığı kişisel durum.
-- -----------------------------------------------------------------------------
create or replace function public.get_my_state()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user uuid := public._require_user();
begin
  update public.profiles set last_seen_at = now() where id = v_user and (last_seen_at is null or last_seen_at < now() - interval '5 minutes');
  return jsonb_build_object(
    'profile', (select to_jsonb(p) - 'deleted_note' from public.profiles p where p.id = v_user),
    'account', (select to_jsonb(a) from public.loyalty_accounts a where a.user_id = v_user),
    'favorites', coalesce((select jsonb_agg(f.product_id order by f.created_at desc) from public.user_favorites f where f.user_id = v_user), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(e order by e.created_at desc) from (
                  select id, kind, title, description, stamps_delta, rewards_delta, created_at
                    from public.loyalty_events where user_id = v_user order by created_at desc limit 60) e), '[]'::jsonb),
    'coupons', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'prize_id', c.prize_id, 'prize', c.prize, 'won_at', c.won_at,
                    'expires_at', c.expires_at, 'used_at', c.used_at) order by c.won_at desc)
                  from (select * from public.user_coupons where user_id = v_user order by won_at desc limit 30) c), '[]'::jsonb),
    'wheel_next_at', public._wheel_next_at(v_user),
    'game_bests', public.my_game_bests(),
    'metrics', public._user_metrics(v_user),
    'gift_recipients', coalesce((select jsonb_agg(x order by x.at desc) from (
                  select distinct on (r.id) r.member_code, public.short_name(r.first_name, r.last_name) as name, g.created_at as at
                    from public.coffee_gifts g join public.profiles r on r.id = g.receiver_id and r.is_active
                   where g.sender_id = v_user order by r.id, g.created_at desc) x), '[]'::jsonb),
    'invitees', coalesce((select jsonb_agg(jsonb_build_object('name', public.short_name(p.first_name, p.last_name), 'member_code', p.member_code,
                    'joined_at', p.created_at, 'rewarded', p.referral_rewarded_at is not null) order by p.created_at desc)
                  from public.profiles p where p.referred_by = v_user and p.is_active), '[]'::jsonb),
    'gifts_received', (select count(*) from public.coffee_gifts g where g.receiver_id = v_user),
    'unread_notifications', (select count(*) from jsonb_array_elements(public.my_notifications(100)) x where not (x ->> 'read')::boolean),
    'unread_feedback', (select count(*) from public.feedback_threads t where t.user_id = v_user and t.unread_user),
    'server_now', now()
  );
end $$;
