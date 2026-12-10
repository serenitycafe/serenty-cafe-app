-- =============================================================================
-- Serenity Cafe — 08 · Push gönderim yardımcıları (yalnız service_role; send-notification kullanır)
-- 'campaign' türü ticari elektronik iletidir (6563 s. Kanun): push yalnız pazarlama izni
-- (profiles.marketing_consent_at) olanlara gider. Diğer türler hizmet bildirimidir.
-- =============================================================================

create or replace function public.notification_push_targets(p_id uuid, p_after text default '', p_limit int default 500)
returns table (token text, user_id uuid) language sql stable security definer set search_path = '' as $$
  with n as (select * from public.notifications where id = p_id)
  select t.token, t.user_id
    from n
    join public.push_tokens t on t.is_active
    join public.profiles p on p.id = t.user_id and p.is_active
   where t.token > coalesce(p_after, '')
     and coalesce((p.notification_prefs ->> n.type)::boolean, true)
     and (n.type <> 'campaign' or p.marketing_consent_at is not null)
     and (
       (n.target = 'all' and p.role = 'customer')
       or exists (select 1 from public.notification_recipients r where r.notification_id = n.id and r.user_id = t.user_id)
     )
   order by t.token
   limit least(greatest(coalesce(p_limit, 500), 1), 1000)
$$;

create or replace function public.push_queue_claim(p_limit int default 300)
returns table (notification_id uuid, user_id uuid, token text, type text, title text, body text, href text, image_url text)
language plpgsql security definer set search_path = '' as $$
begin
  return query
  with picked as (
    update public.push_queue q set processed_at = now()
     where q.id in (select x.id from public.push_queue x where x.processed_at is null order by x.id limit least(coalesce(p_limit, 300), 1000) for update skip locked)
    returning q.notification_id, q.user_id
  )
  select pk.notification_id, pk.user_id, t.token, n.type, n.title, n.body, n.href, n.image_url
    from picked pk
    join public.notifications n on n.id = pk.notification_id
    join public.profiles p on p.id = pk.user_id and p.is_active
    join public.push_tokens t on t.user_id = pk.user_id and t.is_active
   where coalesce((p.notification_prefs ->> n.type)::boolean, true)
     and (n.type <> 'campaign' or p.marketing_consent_at is not null);
end $$;

create or replace function public.notification_finish(p_id uuid, p_stats jsonb, p_failed boolean default false)
returns void language sql security definer set search_path = '' as $$
  update public.notifications
     set status = case when p_failed then 'failed' else 'sent' end,
         push_stats = coalesce(p_stats, '{}'::jsonb),
         sent_at = coalesce(sent_at, now())
   where id = p_id
$$;

create or replace function public.deactivate_push_tokens(p_tokens text[])
returns void language sql security definer set search_path = '' as $$
  update public.push_tokens set is_active = false where token = any (p_tokens)
$$;

revoke execute on function public.notification_push_targets(uuid, text, int), public.push_queue_claim(int),
  public.notification_finish(uuid, jsonb, boolean), public.deactivate_push_tokens(text[]) from public, anon, authenticated;
grant execute on function public.notification_push_targets(uuid, text, int), public.push_queue_claim(int),
  public.notification_finish(uuid, jsonb, boolean), public.deactivate_push_tokens(text[]) to service_role;
