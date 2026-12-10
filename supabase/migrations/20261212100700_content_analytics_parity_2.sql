-- =============================================================================
-- Koordinat paneliyle eşitlik — Analiz: AI kampanyalar, kayıtlar/kurulumlar, oyun detayı
-- =============================================================================
-- Koordinat kaynakları: supabase/ai_campaigns.sql, app_installs.sql, analytics_games_detail.sql
-- Panel: components/AiCampaigns.jsx, AcquisitionInsights.jsx, GameInsights.jsx (Analiz sayfası).
-- Edge function: functions/ai-campaigns, functions/installs-sync.
--
-- Serenity uyarlamaları
--   • Koordinat'taki `campaigns` adı Serenity'de vitrin kampanyalarına ait → AI kampanyaları
--     `ai_campaigns` / `ai_campaign_recipients` tablolarında.
--   • Ziyaret = loyalty_events (purchase · reward_redeemed · coupon_used) — kasada QR/üye no.
--   • Hediyeler: yaprak (_add_stamps), ücretsiz kahve (loyalty_accounts.rewards), indirim →
--     tek kullanımlık kupon (user_coupons, source = 'admin'; kasada QR'la "kupon kullan").
--   • Bildirim: notifications (type = campaign, target = user) + push_queue; push'u
--     send-notification'ın dakikalık dispatch'i (ya da ai-campaigns'in tetiklemesi) gönderir.
--     Ticari ileti olduğu için yalnız pazarlama izni veren müşteriler hedeflenir.
--   • Kurulum: OneSignal yok → uygulama ilk açılışta cihaz kimliğini kaydeder
--     (track_app_install, giriş yapmadan da). installs-sync / installs_reconcile push
--     token'larıyla eşleştirir, silinen uygulamaları işaretler, hesap platformunu günceller.
--   • Oyun turu/oturumu: Serenity'de tur kaydı yok → uygulama app_events'e game_round ve
--     game_session_ended yazar; en yüksek skorlar sunucunun game_bests kaydından gelir.
-- Yetki: okuma has_panel_perm('analytics'); AI kampanya yazmaları yalnız ai-campaigns
-- (servis anahtarı, 'analytics' düzenleme yetkisi kontrolüyle).
-- =============================================================================

-- ============================================================================
-- 1) AI ANALİZ + KAMPANYALAR
-- ============================================================================
create table if not exists public.ai_reports (
  id           uuid primary key default gen_random_uuid(),
  period_month date not null,
  metrics      jsonb not null,
  report       jsonb not null,             -- { summary, highlights[], insights[], recommendations[], notes }
  model        text,
  trigger      text not null default 'cron' check (trigger in ('cron', 'manual')),
  created_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now()
);
create index if not exists ai_reports_created_idx on public.ai_reports (created_at desc);

create table if not exists public.ai_campaigns (
  id                 uuid primary key default gen_random_uuid(),
  report_id          uuid references public.ai_reports (id) on delete set null,
  recommendation_key text,
  name               text not null check (char_length(name) between 1 and 120),
  segment            text not null,
  segment_params     jsonb not null default '{}'::jsonb,
  variants           jsonb not null default '[]'::jsonb,  -- [{key:'A'|'B', angle, title, message}]
  chosen_variant     text check (chosen_variant in ('A', 'B')),
  ab_test            boolean not null default false,
  holdout_pct        int not null default 0 check (holdout_pct between 0 and 30),
  reward_type        text not null default 'none' check (reward_type in ('none', 'stamps', 'free_coffee', 'discount')),
  reward_amount      int not null default 0,
  reward_valid_days  int not null default 14 check (reward_valid_days between 1 and 60),
  measure_days       int not null default 14 check (measure_days between 3 and 60),
  status             text not null default 'draft' check (status in ('draft', 'sending', 'sent', 'cancelled')),
  audience_count     int,
  results            jsonb,
  created_by         uuid references public.profiles (id) on delete set null,
  sent_by            uuid references public.profiles (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  sent_at            timestamptz,
  constraint ai_campaigns_reward_bounds check (
    (reward_type = 'none') or
    (reward_type = 'stamps'      and reward_amount between 1 and 5) or
    (reward_type = 'free_coffee' and reward_amount between 1 and 3) or
    (reward_type = 'discount'    and reward_amount between 5 and 50))
);
create index if not exists ai_campaigns_created_idx on public.ai_campaigns (created_at desc);

create table if not exists public.ai_campaign_recipients (
  campaign_id  uuid not null references public.ai_campaigns (id) on delete cascade,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  variant      text not null check (variant in ('A', 'B', 'holdout')),
  rewarded     boolean not null default false,
  sent_at      timestamptz not null default now(),
  converted_at timestamptz,
  primary key (campaign_id, user_id)
);
create index if not exists ai_campaign_recipients_user_idx on public.ai_campaign_recipients (user_id, sent_at desc);

alter table public.ai_reports enable row level security;
alter table public.ai_campaigns enable row level security;
alter table public.ai_campaign_recipients enable row level security;
drop policy if exists ai_reports_panel_read on public.ai_reports;
create policy ai_reports_panel_read on public.ai_reports for select to authenticated using (public.has_panel_perm('analytics'));
drop policy if exists ai_campaigns_panel_read on public.ai_campaigns;
create policy ai_campaigns_panel_read on public.ai_campaigns for select to authenticated using (public.has_panel_perm('analytics'));
drop policy if exists ai_campaign_recipients_panel_read on public.ai_campaign_recipients;
create policy ai_campaign_recipients_panel_read on public.ai_campaign_recipients for select to authenticated
  using (public.has_panel_perm('analytics'));
revoke all on public.ai_reports, public.ai_campaigns, public.ai_campaign_recipients from anon, authenticated;
grant select on public.ai_reports, public.ai_campaigns, public.ai_campaign_recipients to authenticated;

-- ---------------------------------------------------------------- segment kataloğu
create or replace function public.ai_campaign_segment_catalog()
returns jsonb language sql immutable set search_path = '' as $$
  select '[
    {"key":"never_scanned","title":"Kayıt olup hiç gelmeyenler",
     "description":"Uygulamaya kayıt olmuş, en az N gündür hesabı olan ama kasada hiç okutma yapmamış müşteriler.",
     "params":[{"key":"min_days","label":"En az kaç gündür kayıtlı","default":14,"min":1,"max":365}]},
    {"key":"one_visit","title":"Tek kez gelip bir daha gelmeyenler",
     "description":"Yalnızca bir gün kasada okutma yapmış ve o ziyaretin üzerinden en az N gün geçmiş müşteriler.",
     "params":[{"key":"min_days","label":"İlk ziyaretten bu yana en az (gün)","default":7,"min":1,"max":180}]},
    {"key":"near_reward","title":"Kartı dolmak üzere olanlar",
     "description":"Ücretsiz kahveye en fazla N yaprak kalmış müşteriler.",
     "params":[{"key":"stamps_left","label":"En fazla kalan yaprak","default":1,"min":1,"max":5}]},
    {"key":"lapsed","title":"Gelmeyi bırakan müdavimler",
     "description":"Son ziyareti min–max gün önce olan müşteriler (ör. 30–60, 60–90, 90–365).",
     "params":[{"key":"min_days","label":"Son ziyaret en az (gün önce)","default":30,"min":7,"max":365},
               {"key":"max_days","label":"Son ziyaret en fazla (gün önce)","default":60,"min":14,"max":730}]},
    {"key":"regulars","title":"Sadık müdavimler",
     "description":"Son 30 günde en az N farklı gün gelen müşteriler (teşekkür / sadakat kampanyası).",
     "params":[{"key":"min_visits","label":"Son 30 günde en az ziyaret (gün)","default":4,"min":2,"max":30}]},
    {"key":"all","title":"Tüm müşteriler",
     "description":"Kampanya bildirimine ve ticari iletiye izin veren herkes.",
     "params":[]}
  ]'::jsonb
$$;

create or replace function public._ai_campaign_param(p_segment text, p_params jsonb, p_key text)
returns int language sql immutable set search_path = '' as $$
  select greatest((d ->> 'min')::int, least((d ->> 'max')::int,
           coalesce(case when (p_params ->> p_key) ~ '^-?[0-9]{1,6}$' then (p_params ->> p_key)::int end, (d ->> 'default')::int)))
    from jsonb_array_elements(public.ai_campaign_segment_catalog()) s,
         jsonb_array_elements(s -> 'params') d
   where s ->> 'key' = p_segment and d ->> 'key' = p_key
$$;

-- Segmentteki müşteriler. Ortak hariç tutma: personel/yönetici, pasif hesap, ticari ileti
-- izni olmayan, kampanya bildirimini kapatan, son N gün (varsayılan 14) içinde HEDİYELİ bir
-- AI kampanyası almış olan.
create or replace function public.ai_campaign_segment_users(p_segment text, p_params jsonb default '{}'::jsonb)
returns table (user_id uuid) language plpgsql stable security definer set search_path = '' as $$
declare
  v_params jsonb := coalesce(p_params, '{}'::jsonb);
  v_ex int := greatest(0, least(90, coalesce(case when (v_params ->> 'exclude_recent_days') ~ '^[0-9]{1,3}$'
                then (v_params ->> 'exclude_recent_days')::int end, 14)));
  v_goal int := greatest(1, public.setting_int('loyalty.stamp_goal', 8));
begin
  if p_segment is null or not exists (
       select 1 from jsonb_array_elements(public.ai_campaign_segment_catalog()) s where s ->> 'key' = p_segment) then
    raise exception 'unknown_segment' using errcode = '22023';
  end if;
  return query
  with base as (
    select p.id, p.created_at, a.stamps
      from public.profiles p
      join public.loyalty_accounts a on a.user_id = p.id
     where p.role = 'customer' and p.is_active and p.marketing_consent_at is not null
       and coalesce((p.notification_prefs ->> 'campaign')::boolean, true)
       and not exists (
         select 1 from public.ai_campaign_recipients r join public.ai_campaigns c on c.id = r.campaign_id
          where r.user_id = p.id and c.reward_type <> 'none' and r.variant <> 'holdout'
            and r.sent_at > now() - make_interval(days => v_ex))
  ), visits as (
    select e.user_id,
           count(distinct (e.created_at at time zone 'Europe/Istanbul')::date) as days,
           count(distinct (e.created_at at time zone 'Europe/Istanbul')::date) filter (where e.created_at > now() - interval '30 days') as days_30,
           max(e.created_at) as last_at
      from public.loyalty_events e
     where e.kind in ('purchase', 'reward_redeemed', 'coupon_used')
     group by e.user_id
  )
  select b.id
    from base b left join visits v on v.user_id = b.id
   where case p_segment
     when 'never_scanned' then v.user_id is null
          and b.created_at < now() - make_interval(days => public._ai_campaign_param(p_segment, v_params, 'min_days'))
     when 'one_visit' then v.days = 1
          and v.last_at < now() - make_interval(days => public._ai_campaign_param(p_segment, v_params, 'min_days'))
     when 'near_reward' then b.stamps > 0 and b.stamps < v_goal
          and b.stamps >= v_goal - public._ai_campaign_param(p_segment, v_params, 'stamps_left')
     when 'lapsed' then v.last_at < now() - make_interval(days => public._ai_campaign_param(p_segment, v_params, 'min_days'))
          and v.last_at >= now() - make_interval(days => greatest(
                public._ai_campaign_param(p_segment, v_params, 'max_days'),
                public._ai_campaign_param(p_segment, v_params, 'min_days') + 1))
     when 'regulars' then coalesce(v.days_30, 0) >= public._ai_campaign_param(p_segment, v_params, 'min_visits')
     when 'all' then true
     else false
   end;
end $$;

-- Panel önizlemesi: kaç kişi?
create or replace function public.ai_campaign_segment_count(p_segment text, p_params jsonb default '{}'::jsonb)
returns int language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is not null then
    perform public._need('analytics');
  end if;
  return (select count(*)::int from public.ai_campaign_segment_users(p_segment, p_params));
end $$;

-- ---------------------------------------------------------------- gönderim (atomik)
-- Kampanyayı kilitler (draft → sent), alıcıları seçer, kontrol grubu ve A/B bölmesini yapar,
-- hediyeleri verir, uygulama içi bildirimleri yazar ve push kuyruğuna alır.
create or replace function public.ai_campaign_execute(p_campaign uuid, p_sent_by uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c public.ai_campaigns;
  v_count int;
  v_desc text;
  v_var jsonb;
  v_key text;
  v_nid uuid;
  v_n int;
  r record;
  v_out jsonb := '{}'::jsonb;
begin
  select * into c from public.ai_campaigns where id = p_campaign for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found', 'message', 'Kampanya bulunamadı');
  end if;
  if c.status <> 'draft' then
    return jsonb_build_object('ok', false, 'code', 'invalid_status', 'message', 'Bu kampanya zaten gönderildi ya da iptal edildi');
  end if;
  if not c.ab_test and c.chosen_variant is null then
    return jsonb_build_object('ok', false, 'code', 'no_variant', 'message', 'Bir bildirim metni seçmelisin');
  end if;

  -- Alıcılar: rastgele sıra → kontrol grubu → A/B (ya da seçilen tek varyant).
  insert into public.ai_campaign_recipients (campaign_id, user_id, variant)
  select c.id, a.user_id,
         case
           when a.rn <= floor(a.n * c.holdout_pct / 100.0) then 'holdout'
           when c.ab_test then case when a.rn % 2 = 0 then 'A' else 'B' end
           else c.chosen_variant
         end
    from (select u.user_id, row_number() over (order by random()) as rn, count(*) over () as n
            from public.ai_campaign_segment_users(c.segment, c.segment_params) u) a;
  get diagnostics v_count = row_count;
  if v_count = 0 then
    return jsonb_build_object('ok', false, 'code', 'empty', 'message', 'Bu segmentte şu an kimse yok');
  end if;

  -- Hediyeler (kontrol grubu hariç).
  v_desc := left('Kampanya hediyesi: ' || c.name, 200);
  for r in select cr.user_id from public.ai_campaign_recipients cr where cr.campaign_id = c.id and cr.variant <> 'holdout' loop
    if c.reward_type = 'stamps' then
      perform public._add_stamps(r.user_id, c.reward_amount, 'admin_adjust', 'Kampanya hediyesi', v_desc, null, 'ai:' || c.id);
    elsif c.reward_type = 'free_coffee' then
      update public.loyalty_accounts set rewards = rewards + c.reward_amount where user_id = r.user_id;
      insert into public.loyalty_events (user_id, kind, rewards_delta, title, description, ref)
      values (r.user_id, 'admin_adjust', c.reward_amount, 'Kampanya hediyesi',
              case when c.reward_amount = 1 then '1 kahve hediye tanımlandı' else c.reward_amount || ' kahve hediye tanımlandı' end,
              'ai:' || c.id);
    elsif c.reward_type = 'discount' then
      insert into public.user_coupons (user_id, prize_id, prize, source, expires_at)
      values (r.user_id, null, jsonb_build_object(
                'id', 'ai-' || left(c.id::text, 8), 'icon', 'ticket-percent', 'value', '%' || c.reward_amount,
                'label', '%' || c.reward_amount || ' indirim', 'title', '%' || c.reward_amount || ' kampanya indirimi',
                'detail', 'Kasada QR okuturken bu kuponu seç. Tek kullanımlık.', 'tone', 'gold', 'ai_campaign', c.id),
              'admin', now() + make_interval(days => c.reward_valid_days));
    end if;
  end loop;
  update public.ai_campaign_recipients set rewarded = (c.reward_type <> 'none')
   where campaign_id = c.id and variant <> 'holdout';

  -- Uygulama içi bildirim (varyant başına bir kayıt) + push kuyruğu.
  for v_var in select value from jsonb_array_elements(c.variants) loop
    v_key := v_var ->> 'key';
    select count(*) into v_n from public.ai_campaign_recipients cr where cr.campaign_id = c.id and cr.variant = v_key;
    continue when v_n = 0;
    insert into public.notifications (type, title, body, icon, target, segment, send_push, status, sent_at, recipient_count, created_by)
    values ('campaign', left(v_var ->> 'title', 120), left(v_var ->> 'message', 500), 'gift', 'user',
            jsonb_build_object('ai_campaign', c.id, 'variant', v_key), true, 'sent', now(), v_n, p_sent_by)
    returning id into v_nid;
    insert into public.notification_recipients (notification_id, user_id)
    select v_nid, cr.user_id from public.ai_campaign_recipients cr where cr.campaign_id = c.id and cr.variant = v_key;
    insert into public.push_queue (notification_id, user_id)
    select v_nid, cr.user_id from public.ai_campaign_recipients cr where cr.campaign_id = c.id and cr.variant = v_key;
    v_out := v_out || jsonb_build_object(v_key, jsonb_build_object('notification_id', v_nid, 'recipients', v_n));
  end loop;

  update public.ai_campaigns set status = 'sent', sent_at = now(), sent_by = p_sent_by, updated_at = now(),
    audience_count = v_count,
    results = jsonb_build_object('push', v_out, 'holdout',
      (select count(*) from public.ai_campaign_recipients where campaign_id = c.id and variant = 'holdout'))
   where id = c.id;
  perform public.log_admin_action('ai_campaign_send', 'ai_campaign', c.id::text,
    jsonb_build_object('audience', v_count, 'reward', c.reward_type, 'amount', c.reward_amount));

  return jsonb_build_object('ok', true, 'audience', v_count, 'notifications', v_out,
    'holdout', (select count(*) from public.ai_campaign_recipients where campaign_id = c.id and variant = 'holdout'));
end $$;

-- ---------------------------------------------------------------- ölçüm
-- Dönüşüm: gönderimden sonra measure_days içinde kasada okutma yapan alıcı.
create or replace function public.ai_campaign_refresh_results(p_campaign uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.ai_campaigns; v_res jsonb;
begin
  if auth.uid() is not null then
    perform public._need('analytics');
  end if;
  select * into c from public.ai_campaigns where id = p_campaign;
  if not found or c.sent_at is null then return null; end if;

  update public.ai_campaign_recipients cr
     set converted_at = (select min(e.created_at) from public.loyalty_events e
                          where e.user_id = cr.user_id and e.kind in ('purchase', 'reward_redeemed', 'coupon_used')
                            and e.created_at > c.sent_at and e.created_at <= c.sent_at + make_interval(days => c.measure_days))
   where cr.campaign_id = c.id;

  select jsonb_build_object(
           'updated_at', now(),
           'final', now() > c.sent_at + make_interval(days => c.measure_days),
           'variants', coalesce(jsonb_object_agg(variant, jsonb_build_object(
                'recipients', n, 'converted', conv,
                'rate', case when n > 0 then round(conv * 100.0 / n, 1) else 0 end)), '{}'::jsonb),
           'perks_used', (select count(*) from public.user_coupons u
                           where u.source = 'admin' and u.prize ->> 'ai_campaign' = c.id::text and u.used_at is not null))
    into v_res
    from (select variant, count(*) n, count(converted_at) conv
            from public.ai_campaign_recipients where campaign_id = c.id group by variant) s;

  update public.ai_campaigns set results = coalesce(results, '{}'::jsonb) || v_res, updated_at = now() where id = c.id;
  return v_res;
end $$;

create or replace function public.ai_campaign_refresh_all()
returns int language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_n int := 0;
begin
  for v_id in select id from public.ai_campaigns
               where status = 'sent' and sent_at > now() - make_interval(days => measure_days + 2) loop
    perform public.ai_campaign_refresh_results(v_id);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- ---------------------------------------------------------------- AI'a giden metrikler
-- ⚠️ YALNIZCA TOPLU SAYILAR. Buraya kişi adı, e-posta, kimlik, tekil satır EKLEME.
create or replace function public.ai_monthly_metrics()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb := '{}'::jsonb;
begin
  if auth.uid() is not null then
    perform public._need('analytics');
  end if;

  v := v || jsonb_build_object('generated_at', now(), 'settings', jsonb_build_object(
    'stamps_per_card', greatest(1, public.setting_int('loyalty.stamp_goal', 8)),
    'free_per_card', 1,
    'tiers', (select coalesce(jsonb_agg(jsonb_build_object('name', t.name, 'min_coffee', t.min_coffee) order by t.min_coffee), '[]'::jsonb)
                from public.tiers t where t.is_active)));

  v := v || jsonb_build_object('users', (
    select jsonb_build_object(
      'total', count(*),
      'new_last_30d', count(*) filter (where p.created_at > now() - interval '30 days'),
      'new_prev_30d', count(*) filter (where p.created_at between now() - interval '60 days' and now() - interval '30 days'),
      'marketing_consent', count(*) filter (where p.marketing_consent_at is not null),
      'campaign_notifications_off', count(*) filter (where (p.notification_prefs ->> 'campaign')::boolean is false),
      'with_birth_date', count(*) filter (where p.birth_date is not null))
    from public.profiles p where p.role = 'customer' and p.is_active));

  v := v || jsonb_build_object('segments', jsonb_build_object(
    'never_scanned_14d', (select count(*) from public.ai_campaign_segment_users('never_scanned', '{"min_days":14,"exclude_recent_days":0}')),
    'one_visit_7d',      (select count(*) from public.ai_campaign_segment_users('one_visit', '{"min_days":7,"exclude_recent_days":0}')),
    'near_reward_1',     (select count(*) from public.ai_campaign_segment_users('near_reward', '{"stamps_left":1,"exclude_recent_days":0}')),
    'near_reward_2',     (select count(*) from public.ai_campaign_segment_users('near_reward', '{"stamps_left":2,"exclude_recent_days":0}')),
    'lapsed_30_60',      (select count(*) from public.ai_campaign_segment_users('lapsed', '{"min_days":30,"max_days":60,"exclude_recent_days":0}')),
    'lapsed_60_90',      (select count(*) from public.ai_campaign_segment_users('lapsed', '{"min_days":60,"max_days":90,"exclude_recent_days":0}')),
    'lapsed_90_365',     (select count(*) from public.ai_campaign_segment_users('lapsed', '{"min_days":90,"max_days":365,"exclude_recent_days":0}')),
    'regulars_4',        (select count(*) from public.ai_campaign_segment_users('regulars', '{"min_visits":4,"exclude_recent_days":0}'))));

  v := v || jsonb_build_object('visits_by_month', (
    select coalesce(jsonb_agg(jsonb_build_object('month', m, 'visit_days', vd, 'unique_visitors', uv, 'first_time_visitors', ft) order by m), '[]'::jsonb)
      from (
        select to_char(d.day, 'YYYY-MM') m, count(*) vd, count(distinct d.user_id) uv,
               count(distinct d.user_id) filter (where d.day = f.first_day) ft
          from (select distinct e.user_id, (e.created_at at time zone 'Europe/Istanbul')::date as day
                  from public.loyalty_events e
                 where e.kind in ('purchase', 'reward_redeemed', 'coupon_used')
                   and e.created_at > date_trunc('month', now()) - interval '5 months') d
          join (select e.user_id, min((e.created_at at time zone 'Europe/Istanbul')::date) first_day
                  from public.loyalty_events e where e.kind in ('purchase', 'reward_redeemed', 'coupon_used')
                 group by e.user_id) f using (user_id)
         group by 1) x));

  v := v || jsonb_build_object('heatmap_90d', (
    select coalesce(jsonb_agg(jsonb_build_object('dow', dow, 'hour', hr, 'visits', n)), '[]'::jsonb)
      from (select extract(dow from l)::int dow, extract(hour from l)::int hr, count(distinct (user_id, date_trunc('hour', l))) n
              from (select e.user_id, e.created_at at time zone 'Europe/Istanbul' l from public.loyalty_events e
                     where e.kind in ('purchase', 'reward_redeemed', 'coupon_used') and e.created_at > now() - interval '90 days') q
             group by 1, 2) h));

  v := v || jsonb_build_object('feature_correlation_90d', (
    with act as (
      select e.user_id, count(distinct (e.created_at at time zone 'Europe/Istanbul')::date) days
        from public.loyalty_events e
       where e.kind in ('purchase', 'reward_redeemed', 'coupon_used') and e.created_at > now() - interval '90 days'
       group by e.user_id),
    w as (select distinct s.user_id from public.wheel_spins s where s.created_at > now() - interval '90 days'),
    g as (select distinct d.user_id from public.game_play_days d where d.day > public.tr_today() - 90)
    select jsonb_build_object(
      'active_visitors', count(*),
      'wheel_users', count(*) filter (where w.user_id is not null),
      'avg_visit_days_wheel_users', round(avg(a.days) filter (where w.user_id is not null), 2),
      'avg_visit_days_non_wheel', round(avg(a.days) filter (where w.user_id is null), 2),
      'game_players', count(*) filter (where g.user_id is not null),
      'avg_visit_days_game_players', round(avg(a.days) filter (where g.user_id is not null), 2),
      'avg_visit_days_non_players', round(avg(a.days) filter (where g.user_id is null), 2))
    from act a left join w using (user_id) left join g using (user_id)));

  v := v || jsonb_build_object('broadcasts_90d', (
    select coalesce(jsonb_agg(jsonb_build_object('type', n.type, 'title', n.title, 'sent', n.sent_at::date,
             'in_app', n.recipient_count,
             'read_rate', case when coalesce(n.recipient_count, 0) > 0
                            then round((select count(*) from public.notification_reads r where r.notification_id = n.id) * 100.0 / n.recipient_count, 1) end)
             order by n.sent_at desc), '[]'::jsonb)
      from (select * from public.notifications
             where target in ('all', 'segment') and sent_at > now() - interval '90 days' and status in ('sent', 'sending')
             order by sent_at desc limit 30) n));

  v := v || jsonb_build_object('past_campaigns', (
    select coalesce(jsonb_agg(jsonb_build_object(
             'name', c.name, 'segment', c.segment, 'segment_params', c.segment_params,
             'reward', jsonb_build_object('type', c.reward_type, 'amount', c.reward_amount, 'valid_days', c.reward_valid_days),
             'ab_test', c.ab_test, 'holdout_pct', c.holdout_pct,
             'variants', (select jsonb_agg(jsonb_build_object('key', x ->> 'key', 'title', x ->> 'title', 'message', x ->> 'message'))
                            from jsonb_array_elements(c.variants) x),
             'sent', c.sent_at::date, 'audience', c.audience_count, 'results', c.results - 'push') order by c.sent_at desc), '[]'::jsonb)
      from (select * from public.ai_campaigns where status = 'sent' order by sent_at desc limit 8) c));

  v := v || jsonb_build_object('previous_reports', (
    select coalesce(jsonb_agg(jsonb_build_object('month', r.period_month, 'summary', r.report ->> 'summary',
             'recommendations', (select jsonb_agg(x ->> 'title') from jsonb_array_elements(r.report -> 'recommendations') x))
             order by r.created_at desc), '[]'::jsonb)
      from (select * from public.ai_reports order by created_at desc limit 3) r));

  return v;
end $$;

-- ---------------------------------------------------------------- zamanlayıcı
-- ai-campaigns / installs-sync'i Vault'taki project_url + cron_secret ile çağırır
-- (dispatch_due_notifications ile aynı kalıp; sır yoksa sessizce atlar).
create or replace function public._analytics_edge_call(p_fn text, p_body jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_url text; v_secret text;
begin
  begin
    execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'project_url'$q$ into v_url;
    execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret'$q$ into v_secret;
  exception when others then
    return;
  end;
  if v_url is null or v_secret is null then
    raise notice '_analytics_edge_call: vault project_url / cron_secret yok, % atlandı', p_fn;
    return;
  end if;
  execute 'select net.http_post(url := $1, headers := $2, body := $3, timeout_milliseconds := 120000)'
    using v_url || '/functions/v1/' || p_fn,
          jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
          coalesce(p_body, '{}'::jsonb);
end $$;

-- ============================================================================
-- 2) KAYITLAR / KURULUMLAR
-- ============================================================================
create table if not exists public.app_installs (
  install_id   uuid primary key,
  source       text not null default 'app' check (source in ('app')),
  platform     text not null check (platform in ('ios', 'android')),
  os_version   text check (char_length(os_version) <= 32),
  brand        text check (char_length(brand) <= 40),
  model        text check (char_length(model) <= 80),
  app_version  text check (char_length(app_version) <= 24),
  push_token   text check (char_length(push_token) <= 120),
  first_open   timestamptz not null,
  seen_at      timestamptz not null default now(),
  last_open    timestamptz not null default now(),
  opens        int not null default 1 check (opens >= 1),
  user_id      uuid references public.profiles (id) on delete set null,
  linked_at    timestamptz,
  uninstalled  boolean not null default false
);
create index if not exists app_installs_first_open_idx on public.app_installs (first_open);
create index if not exists app_installs_user_idx on public.app_installs (user_id) where user_id is not null;
create index if not exists app_installs_token_idx on public.app_installs (push_token) where push_token is not null;
alter table public.app_installs enable row level security;
drop policy if exists app_installs_panel_read on public.app_installs;
create policy app_installs_panel_read on public.app_installs for select to authenticated using (public.has_panel_perm('analytics'));
revoke all on public.app_installs from anon, authenticated;
grant select on public.app_installs to authenticated;

-- Hesap başına platform (hesabın ilk bilinen cihazı).
create table if not exists public.user_platforms (
  user_id  uuid primary key references public.profiles (id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  source   text not null check (source in ('install', 'push', 'event')),
  set_at   timestamptz not null default now()
);
alter table public.user_platforms enable row level security;
revoke all on public.user_platforms from anon, authenticated;

-- Geçmiş üyeler: push token'ı ve uygulama olaylarından tahmin.
insert into public.user_platforms (user_id, platform, source)
select distinct on (t.user_id) t.user_id, t.platform, 'push'
  from public.push_tokens t where t.platform in ('ios', 'android')
 order by t.user_id, t.created_at
on conflict (user_id) do nothing;
insert into public.user_platforms (user_id, platform, source)
select distinct on (e.user_id) e.user_id, e.platform, 'event'
  from public.app_events e where e.user_id is not null and e.platform in ('ios', 'android')
 order by e.user_id, e.created_at
on conflict (user_id) do nothing;

-- Uygulama her açılışta çağırır (giriş yapmadan da). Kurulum kimliği cihazda üretilir
-- (AsyncStorage); uygulama silinip yeniden kurulunca yeni kimlik = yeni kurulum.
-- Oturum açıksa kurulum hesaba bağlanır ve hesabın platformu bilinir.
create or replace function public.track_app_install(
  p_install_id uuid, p_platform text, p_os_version text default null, p_brand text default null,
  p_model text default null, p_app_version text default null, p_first_open timestamptz default null,
  p_push_token text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_first timestamptz := least(now(), greatest(coalesce(p_first_open, now()), now() - interval '5 years'));
  v_token text := case when p_push_token ~ '^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_\-]+\]$' then p_push_token end;
begin
  if p_install_id is null or p_platform not in ('ios', 'android') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if v_user is not null and not exists (select 1 from public.profiles p where p.id = v_user and p.is_active) then
    v_user := null;
  end if;
  insert into public.app_installs as a (install_id, platform, os_version, brand, model, app_version, push_token,
    first_open, last_open, opens, user_id, linked_at)
  values (p_install_id, p_platform, left(nullif(trim(p_os_version), ''), 32), left(nullif(trim(p_brand), ''), 40),
    left(nullif(trim(p_model), ''), 80), left(nullif(trim(p_app_version), ''), 24), v_token,
    v_first, now(), 1, v_user, case when v_user is not null then now() end)
  on conflict (install_id) do update set
    os_version  = coalesce(excluded.os_version, a.os_version),
    brand       = coalesce(excluded.brand, a.brand),
    model       = coalesce(excluded.model, a.model),
    app_version = coalesce(excluded.app_version, a.app_version),
    push_token  = coalesce(excluded.push_token, a.push_token),
    -- Aynı oturumdaki tekrar çağrılar (giriş sonrası bağlama) açılış sayılmaz.
    opens       = a.opens + case when a.last_open < now() - interval '30 minutes' then 1 else 0 end,
    last_open   = now(),
    user_id     = coalesce(a.user_id, excluded.user_id),
    linked_at   = coalesce(a.linked_at, excluded.linked_at),
    uninstalled = false
  where a.platform = excluded.platform;
  if v_user is not null then
    insert into public.user_platforms as up (user_id, platform, source)
    values (v_user, p_platform, 'install')
    on conflict (user_id) do update set platform = excluded.platform, source = 'install', set_at = now()
      where up.source <> 'install';
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- installs-sync (saatlik): push token'ı pasifleşen (DeviceNotRegistered → uygulama silinmiş)
-- kurulumları işaretler, bağlı olmayan kurulumları token sahibine bağlar, platformları tazeler.
create or replace function public.installs_reconcile()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_linked int; v_uninstalled int; v_platforms int;
begin
  if auth.uid() is not null then
    perform public._need('analytics');
  end if;
  update public.app_installs a set user_id = t.user_id, linked_at = now()
    from public.push_tokens t
   where a.user_id is null and a.push_token = t.token
     and exists (select 1 from public.profiles p where p.id = t.user_id);
  get diagnostics v_linked = row_count;
  update public.app_installs a set uninstalled = not t.is_active
    from public.push_tokens t
   where a.push_token = t.token and a.uninstalled is distinct from (not t.is_active);
  get diagnostics v_uninstalled = row_count;
  insert into public.user_platforms as up (user_id, platform, source)
  select distinct on (a.user_id) a.user_id, a.platform, 'install'
    from public.app_installs a where a.user_id is not null
   order by a.user_id, a.first_open
  on conflict (user_id) do update set platform = excluded.platform, source = 'install', set_at = now()
   where up.source <> 'install' or up.platform <> excluded.platform;
  get diagnostics v_platforms = row_count;
  insert into public.user_platforms (user_id, platform, source)
  select distinct on (t.user_id) t.user_id, t.platform, 'push'
    from public.push_tokens t where t.platform in ('ios', 'android')
   order by t.user_id, t.created_at
  on conflict (user_id) do nothing;
  return jsonb_build_object('linked', v_linked, 'uninstalled_changed', v_uninstalled, 'platforms', v_platforms,
    'installs', (select count(*) from public.app_installs),
    'by_platform', (select coalesce(jsonb_object_agg(platform, n), '{}'::jsonb)
                      from (select platform, count(*) n from public.app_installs group by platform) x),
    'uninstalled', (select count(*) from public.app_installs where uninstalled),
    'synced_at', now());
end $$;

-- Panelin tek çağrısı (Analiz → Kayıtlar). p_bucket: 'hour' | 'day' | 'month' (TR).
-- { cur:{signups, ios, android, unknown}, prev:{…}, series:[{bucket, ios, android, unknown}],
--   history:[{day, …}], all_time:{members, ios, android, unknown, first},
--   installs:{cur, prev, all_time, uninstalled}, synced_at }
create or replace function public.analytics_acquisition(
  p_from timestamptz, p_to timestamptz, p_prev_from timestamptz, p_prev_to timestamptz, p_bucket text default 'day')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_tz constant text := 'Europe/Istanbul';
  v_fmt text := case p_bucket when 'hour' then 'YYYY-MM-DD"T"HH24' when 'month' then 'YYYY-MM' else 'YYYY-MM-DD' end;
begin
  perform public._need('analytics');
  return (
    with members as (
      select p.id, p.created_at, up.platform
        from public.profiles p left join public.user_platforms up on up.user_id = p.id
       where p.role = 'customer'
    ),
    agg as (
      select r.k, jsonb_build_object(
               'signups', count(m.id),
               'ios', count(m.id) filter (where m.platform = 'ios'),
               'android', count(m.id) filter (where m.platform = 'android'),
               'unknown', count(m.id) filter (where m.id is not null and m.platform is null)) as v
        from (values ('cur', p_from, p_to), ('prev', p_prev_from, p_prev_to)) as r(k, f, t)
        left join members m on m.created_at >= r.f and m.created_at < r.t
       group by r.k
    )
    select jsonb_build_object(
      'cur', (select v from agg where k = 'cur'),
      'prev', (select v from agg where k = 'prev'),
      'series', coalesce((
        select jsonb_agg(jsonb_build_object('bucket', b, 'ios', ios, 'android', android, 'unknown', unk) order by b)
          from (select to_char(created_at at time zone v_tz, v_fmt) as b,
                       count(*) filter (where platform = 'ios') as ios,
                       count(*) filter (where platform = 'android') as android,
                       count(*) filter (where platform is null) as unk
                  from members where created_at >= p_from and created_at < p_to group by 1) s), '[]'::jsonb),
      'history', coalesce((
        select jsonb_agg(jsonb_build_object('day', d, 'ios', ios, 'android', android, 'unknown', unk) order by d)
          from (select to_char(created_at at time zone v_tz, 'YYYY-MM-DD') as d,
                       count(*) filter (where platform = 'ios') as ios,
                       count(*) filter (where platform = 'android') as android,
                       count(*) filter (where platform is null) as unk
                  from members group by 1) h), '[]'::jsonb),
      'all_time', (select jsonb_build_object('members', count(*),
                     'ios', count(*) filter (where platform = 'ios'),
                     'android', count(*) filter (where platform = 'android'),
                     'unknown', count(*) filter (where platform is null),
                     'first', min(created_at)) from members),
      'installs', (select jsonb_build_object(
                     'cur', count(*) filter (where first_open >= p_from and first_open < p_to),
                     'prev', count(*) filter (where first_open >= p_prev_from and first_open < p_prev_to),
                     'all_time', count(*),
                     'uninstalled', count(*) filter (where uninstalled)) from public.app_installs),
      'synced_at', (select max(seen_at) from public.app_installs)
    )
  );
end $$;

create or replace function public._app_installs_touch()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.seen_at := now();
  return new;
end $$;
drop trigger if exists app_installs_touch on public.app_installs;
create trigger app_installs_touch before update on public.app_installs
  for each row execute function public._app_installs_touch();

-- ============================================================================
-- 3) OYUN DETAYI (Analiz → Oyunlar)
-- ============================================================================
-- Kaynaklar
--   app_events game_round         { game, score, duration_s }    → tur sayısı, tur süresi, saat dağılımı
--   app_events game_session_ended { game, duration_s, rounds, exit } → ekran oturumu
--   game_bests (sunucu)           → dönemdeki en yüksek skorlar (kişi başına en iyi, ilk 3)
-- round_sessions: game_round'lardan türetilen oturumlar (aradaki boşluk 3 dk'dan az).
create or replace function public.analytics_games_detail(p_from timestamptz default null, p_to timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_games jsonb; v_sessions jsonb; v_rounds jsonb;
begin
  perform public._need_any(array['analytics', 'games']);

  with rd as (
    select e.user_id, e.props ->> 'game' as game,
           case when (e.props ->> 'score') ~ '^[0-9]{1,9}$' then (e.props ->> 'score')::int end as score,
           case when (e.props ->> 'duration_s') ~ '^[0-9]{1,6}(\.[0-9]+)?$' then (e.props ->> 'duration_s')::numeric end as dur,
           e.created_at
      from public.app_events e
      join public.profiles p on p.id = e.user_id and p.role = 'customer'
     where e.name = 'game_round'
       and (p_from is null or e.created_at >= p_from) and (p_to is null or e.created_at < p_to)
  ),
  agg as (
    select game, count(*) as plays, count(distinct user_id) as players,
           round(avg(dur))::int as avg_round_s,
           round((percentile_cont(0.5) within group (order by dur))::numeric)::int as median_round_s
      from rd where game is not null group by game
  ),
  hrs as (
    select game, extract(hour from created_at at time zone 'Europe/Istanbul')::int as h, count(*) as n
      from rd where game is not null group by 1, 2
  ),
  best as (
    select distinct on (b.game_id, b.user_id) b.game_id as game, b.user_id, b.best as score, b.best_at
      from public.game_bests b
      join public.profiles p on p.id = b.user_id and p.role = 'customer' and p.is_active
     where b.best > 0 and (p_from is null or b.best_at >= p_from) and (p_to is null or b.best_at < p_to)
     order by b.game_id, b.user_id, b.best desc, b.best_at asc
  ),
  ranked as (
    select x.*, row_number() over (partition by x.game order by x.score desc, x.best_at asc) as rn from best x
  ),
  top as (
    select r.game, jsonb_agg(jsonb_build_object(
             'user_id', r.user_id, 'first_name', p.first_name, 'last_name', p.last_name, 'member_code', p.member_code,
             'score', r.score, 'at', r.best_at) order by r.rn) as top
      from ranked r join public.profiles p on p.id = r.user_id
     where r.rn <= 3 group by r.game
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'game', g.id, 'name', g.name, 'is_active', g.is_active,
           'plays', coalesce(a.plays, 0), 'players', coalesce(a.players, 0),
           'avg_round_s', a.avg_round_s, 'median_round_s', a.median_round_s,
           'hours', (select jsonb_agg(coalesce((select h.n from hrs h where h.game = g.id and h.h = s.h), 0) order by s.h)
                       from generate_series(0, 23) s(h)),
           'top', coalesce(t.top, '[]'::jsonb))
         order by coalesce(a.plays, 0) desc, g.sort), '[]'::jsonb)
    into v_games
    from public.games g
    left join agg a on a.game = g.id
    left join top t on t.game = g.id
   where a.game is not null or t.game is not null;

  with ev as (
    select e.user_id, e.props ->> 'game' as game,
           case when (e.props ->> 'duration_s') ~ '^[0-9]{1,6}(\.[0-9]+)?$' then (e.props ->> 'duration_s')::numeric end as dur,
           case when (e.props ->> 'rounds') ~ '^[0-9]{1,4}$' then (e.props ->> 'rounds')::int else 0 end as rounds,
           e.props ->> 'exit' as exit
      from public.app_events e
      join public.profiles p on p.id = e.user_id and p.role = 'customer'
     where e.name = 'game_session_ended'
       and (p_from is null or e.created_at >= p_from) and (p_to is null or e.created_at < p_to)
  )
  select coalesce(jsonb_agg(row_to_json(t) order by t.sessions desc), '[]'::jsonb) into v_sessions
    from (
      select game, count(*) as sessions, count(distinct user_id) as players,
             round(avg(dur))::int as avg_s,
             round((percentile_cont(0.5) within group (order by dur))::numeric)::int as median_s,
             round(avg(rounds) filter (where rounds > 0), 1) as avg_rounds,
             count(*) filter (where rounds = 0) as no_play,
             count(*) filter (where exit = 'back') as exit_back,
             count(*) filter (where exit = 'background') as exit_background,
             count(*) filter (where dur < 60) as lt1,
             count(*) filter (where dur >= 60 and dur < 180) as m1_3,
             count(*) filter (where dur >= 180 and dur < 600) as m3_10,
             count(*) filter (where dur >= 600) as gt10
        from ev where game is not null and dur is not null group by game) t;

  with r as (
    select e.user_id, e.props ->> 'game' as game, e.created_at as end_at,
           e.created_at - make_interval(secs => (e.props ->> 'duration_s')::numeric) as start_at
      from public.app_events e
      join public.profiles p on p.id = e.user_id and p.role = 'customer'
     where e.name = 'game_round' and (e.props ->> 'duration_s') ~ '^[0-9]{1,6}(\.[0-9]+)?$'
       and (p_from is null or e.created_at >= p_from) and (p_to is null or e.created_at < p_to)
  ),
  l as (
    select r.*, case when lag(end_at) over w is null or start_at - lag(end_at) over w > interval '3 minutes' then 1 else 0 end as is_new
      from r window w as (partition by user_id, game order by end_at)
  ),
  s as (select l.*, sum(is_new) over (partition by user_id, game order by end_at) as sid from l),
  ss as (
    select game, user_id, sid, count(*) as rounds, extract(epoch from max(end_at) - min(start_at)) as dur
      from s group by game, user_id, sid
  )
  select coalesce(jsonb_agg(row_to_json(t) order by t.sessions desc), '[]'::jsonb) into v_rounds
    from (
      select game, count(*) as sessions, count(distinct user_id) as players,
             round(avg(dur))::int as avg_s,
             round((percentile_cont(0.5) within group (order by dur))::numeric)::int as median_s,
             round(avg(rounds), 1) as avg_rounds,
             count(*) filter (where dur < 60) as lt1,
             count(*) filter (where dur >= 60 and dur < 180) as m1_3,
             count(*) filter (where dur >= 180 and dur < 600) as m3_10,
             count(*) filter (where dur >= 600) as gt10
        from ss where game is not null group by game) t;

  return jsonb_build_object('games', v_games, 'sessions', v_sessions, 'round_sessions', v_rounds,
    'catalog', coalesce((select jsonb_agg(jsonb_build_object('game', g.id, 'name', g.name) order by g.sort)
                           from public.games g where g.is_active), '[]'::jsonb));
end $$;

-- ============================================================================
-- Yetkiler + zamanlayıcılar
-- ============================================================================
revoke execute on function
  public.ai_campaign_segment_catalog(), public._ai_campaign_param(text, jsonb, text),
  public.ai_campaign_segment_users(text, jsonb), public.ai_campaign_segment_count(text, jsonb),
  public.ai_campaign_execute(uuid, uuid), public.ai_campaign_refresh_results(uuid), public.ai_campaign_refresh_all(),
  public.ai_monthly_metrics(), public._analytics_edge_call(text, jsonb),
  public.track_app_install(uuid, text, text, text, text, text, timestamptz, text), public.installs_reconcile(),
  public.analytics_acquisition(timestamptz, timestamptz, timestamptz, timestamptz, text), public._app_installs_touch(),
  public.analytics_games_detail(timestamptz, timestamptz)
from public, anon, authenticated;
grant execute on function
  public.ai_campaign_segment_catalog(), public._ai_campaign_param(text, jsonb, text),
  public.ai_campaign_segment_users(text, jsonb), public.ai_campaign_segment_count(text, jsonb),
  public.ai_campaign_execute(uuid, uuid), public.ai_campaign_refresh_results(uuid), public.ai_campaign_refresh_all(),
  public.ai_monthly_metrics(), public._analytics_edge_call(text, jsonb),
  public.track_app_install(uuid, text, text, text, text, text, timestamptz, text), public.installs_reconcile(),
  public.analytics_acquisition(timestamptz, timestamptz, timestamptz, timestamptz, text),
  public.analytics_games_detail(timestamptz, timestamptz)
to service_role;
-- Panel (her biri yetkiyi kendisi kontrol eder)
grant execute on function
  public.ai_campaign_segment_catalog(), public.ai_campaign_segment_count(text, jsonb),
  public.ai_campaign_refresh_results(uuid), public.ai_monthly_metrics(), public.installs_reconcile(),
  public.analytics_acquisition(timestamptz, timestamptz, timestamptz, timestamptz, text),
  public.analytics_games_detail(timestamptz, timestamptz)
to authenticated;
-- Uygulama: kurulum kaydı giriş öncesi (anon) ve sonrası.
grant execute on function public.track_app_install(uuid, text, text, text, text, text, timestamptz, text) to anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    -- Her ayın 1'i 03:00 UTC = 06:00 TSİ: AI aylık raporu.
    perform cron.schedule('serenity-ai-monthly-report', '0 3 1 * *',
      $c$select public._analytics_edge_call('ai-campaigns', '{"action":"generate_report"}'::jsonb)$c$);
    -- Her gün 02:15 UTC: süren AI kampanyalarının dönüşüm ölçümü.
    perform cron.schedule('serenity-ai-campaign-results', '15 2 * * *', 'select public.ai_campaign_refresh_all()');
    -- Saatlik: kurulum ↔ push token eşleştirmesi (installs-sync).
    perform cron.schedule('serenity-installs-sync', '7 * * * *',
      $c$select public._analytics_edge_call('installs-sync', '{}'::jsonb)$c$);
  end if;
end $$;
