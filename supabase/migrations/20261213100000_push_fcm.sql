-- Firebase Cloud Messaging (FCM HTTP v1) ile doğrudan gönderim.
-- Android cihazlar artık FCM kayıt token'ını (getDevicePushTokenAsync) kaydeder → send-notification bunları
-- doğrudan Firebase'e gönderir. iOS cihazlar Expo push token'ı ile (APNs) devam eder.
-- Eski uygulama sürümleri 3 parametreli register_push_token çağrısıyla çalışmaya devam eder (provider = 'expo').

-- ---------- push_tokens: sağlayıcı ----------
alter table public.push_tokens add column if not exists provider text not null default 'expo';
alter table public.push_tokens drop constraint if exists push_tokens_provider_check;
alter table public.push_tokens add constraint push_tokens_provider_check check (provider in ('expo', 'fcm'));
alter table public.push_tokens drop constraint if exists push_tokens_token_check;
alter table public.push_tokens add constraint push_tokens_token_check check (
  (provider = 'expo' and token ~ '^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_\-]+\]$')
  or (provider = 'fcm' and token ~ '^[A-Za-z0-9_:\-]{20,4096}$')
);

-- ---------- Kayıt ----------
drop function if exists public.register_push_token(text, text, text);
create or replace function public.register_push_token(p_token text, p_platform text default null, p_app_version text default null, p_provider text default 'expo')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public._require_user();
  v_provider text := case when p_provider = 'fcm' then 'fcm' else 'expo' end;
  v_platform text := case when p_platform in ('ios', 'android', 'web') then p_platform end;
begin
  if p_token is null
     or (v_provider = 'expo' and p_token !~ '^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_\-]+\]$')
     or (v_provider = 'fcm' and p_token !~ '^[A-Za-z0-9_:\-]{20,4096}$') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  insert into public.push_tokens (token, user_id, platform, app_version, provider)
  values (p_token, v_user, v_platform, left(p_app_version, 20), v_provider)
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform,
    app_version = excluded.app_version, provider = excluded.provider, is_active = true, last_seen_at = now();
  -- Aynı kullanıcının bu platformdaki eski Expo token'ları (FCM'ye geçen aynı cihaz) çift bildirim almasın.
  if v_provider = 'fcm' then
    update public.push_tokens set is_active = false
     where user_id = v_user and provider = 'expo' and platform = v_platform and is_active;
  end if;
  return jsonb_build_object('ok', true);
end $$;
revoke execute on function public.register_push_token(text, text, text, text) from public, anon;
grant execute on function public.register_push_token(text, text, text, text) to authenticated;

-- ---------- Gönderim hedefleri: sağlayıcı da döner ----------
drop function if exists public.notification_push_targets(uuid, text, int);
create or replace function public.notification_push_targets(p_id uuid, p_after text default '', p_limit int default 500)
returns table (token text, user_id uuid, provider text)
language sql stable security definer set search_path = '' as $$
  with n as (select * from public.notifications where id = p_id)
  select t.token, t.user_id, t.provider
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

drop function if exists public.push_queue_claim(int);
create or replace function public.push_queue_claim(p_limit int default 300)
returns table (notification_id uuid, user_id uuid, token text, provider text, type text, title text, body text, href text, image_url text)
language plpgsql security definer set search_path = '' as $$
begin
  return query
  with picked as (
    update public.push_queue q set processed_at = now()
     where q.id in (select x.id from public.push_queue x where x.processed_at is null order by x.id limit least(coalesce(p_limit, 300), 1000) for update skip locked)
    returning q.notification_id, q.user_id
  )
  select pk.notification_id, pk.user_id, t.token, t.provider, n.type, n.title, n.body, n.href, n.image_url
    from picked pk
    join public.notifications n on n.id = pk.notification_id
    join public.profiles p on p.id = pk.user_id and p.is_active
    join public.push_tokens t on t.user_id = pk.user_id and t.is_active
   where coalesce((p.notification_prefs ->> n.type)::boolean, true)
     and (n.type <> 'campaign' or p.marketing_consent_at is not null);
end $$;

revoke execute on function public.notification_push_targets(uuid, text, int), public.push_queue_claim(int) from public, anon, authenticated;
grant execute on function public.notification_push_targets(uuid, text, int), public.push_queue_claim(int) to service_role;

-- ---------- Panel: push alabilen cihaz özeti ----------
create or replace function public.push_device_summary()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._need('notifications');
  return (
    select jsonb_build_object(
      'fcm_android', count(*) filter (where t.provider = 'fcm'),
      'expo_ios', count(*) filter (where t.provider = 'expo' and t.platform = 'ios'),
      'expo_android', count(*) filter (where t.provider = 'expo' and t.platform = 'android'),
      'total', count(*),
      'users', count(distinct t.user_id)
    )
    from public.push_tokens t
    join public.profiles p on p.id = t.user_id and p.is_active and p.role = 'customer'
   where t.is_active
  );
end $$;
revoke execute on function public.push_device_summary() from public, anon;
grant execute on function public.push_device_summary() to authenticated;
