-- =============================================================================
-- Serenity Cafe — Akıllı Modüller (Koordinat akilli_moduller.sql + module_settings.sql uyarlaması)
-- =============================================================================
-- Panel: Akıllı Modüller (/akilli-moduller, modül 'settings'). HEPSİ VARSAYILAN KAPALI.
-- Kapalı modülün sunucu fonksiyonları HİÇBİR ŞEY YAPMAZ: tetikleyiciler erken döner, cron
-- işleri boş geçer, uygulama RPC'si (home_smart_feed) o modülün parçasını döndürmez.
--
--   smart.churn            Müşteri kaybı tahmini + "Seni özledik" kampanyası (smart_campaigns)
--   smart.content_calendar İçerik takvimi: fırsat kartı (offers) / hikâye (stories) / Journal
--                          yazısı (posts) / açılış ekranı / bildirim (notifications) zamanlama
--   smart.automations      Otomasyon akışları (hoş geldin, kart dolmak üzere, geri kazanma…)
--   smart.weather          Hava durumuna duyarlı mikro kampanyalar (Otomasyonlar'ın alt
--                          tetikleyicisi: smart.automations da açık olmalı)
--   Dil: profiles.preferred_lang (modül değil; uygulama cihaz dilini yazar, EN metinler seçilir)
--
-- MEVCUT AKIŞLARA ETKİ:
--   • claim_qr_token DEĞİŞMEDİ. Hava kampanyası qr_tokens üzerindeki BEFORE UPDATE
--     tetikleyicisiyle bağlanır; tetikleyici her hatayı YUTAR (okutma asla bozulmaz).
--     Kasa ekranı ödülü used_label'da görür ("… · 🌧️ +1 yaprak"), uygulama
--     micro_promo_for_token ile okur.
--   • Bildirimler Serenity altyapısından gider: notifications + notification_recipients +
--     push_queue (send-notification, serenity-dispatch cron'u her dakika boşaltır).
--     Ticari ileti ('campaign') yalnız pazarlama izni verenlere.
--   • İçerik takvimi tabloların KENDİ alanlarını kullanır (offers.starts_at/ends_at,
--     posts.published_at, stories.is_active); tekrar/yayından kaldırma için content_schedule
--     satırı tutulur ve dakikalık tik uygular → uygulamanın eski sürümleri de doğru içeriği görür.
-- Sıra: bu dosya → Edge Functions (smart-ai, weather-sync) → panel → uygulama.
-- =============================================================================

-- =============================================================================
-- 0) ORTAK
-- =============================================================================

-- Modül ayarları — HEPSİ KAPALI. Varsa DOKUNMAZ (panelin ayarını ezmez).
insert into public.app_settings (key, value, is_public, description) values
  ('smart.churn', '{
     "enabled": false, "window_days": 30, "baseline_days": 90, "min_baseline_visits": 3,
     "risk_threshold": 60, "auto_suggest": true, "suggest_min_users": 5, "cooldown_days": 21,
     "reward_type": "discount", "reward_amount": 20, "reward_valid_days": 10, "welcome_card": true
   }'::jsonb, false, 'Akıllı Modüller · Müşteri kaybı tahmini'),
  ('smart.content_calendar', '{"enabled": false}'::jsonb, false, 'Akıllı Modüller · İçerik takvimi'),
  ('smart.automations', '{"enabled": false, "send_start": "10:00", "send_end": "21:00",
     "min_gap_hours": 20, "catchup_hours": 48, "max_per_tick": 500}'::jsonb, false, 'Akıllı Modüller · Otomasyonlar'),
  ('smart.weather', '{
     "enabled": false, "location": {"name": "", "lat": null, "lon": null},
     "sources": {"open_meteo": true, "met_no": true, "wttr": true},
     "min_agreement": 2, "refresh_minutes": 10, "stale_minutes": 40, "free_coffee_daily_max": 30,
     "autopilot": {"enabled": false, "mode": "review"}
   }'::jsonb, false, 'Akıllı Modüller · Hava tetikleyicileri')
on conflict (key) do nothing;

-- Modül açık mı? Hava kampanyaları Otomasyonlar'ın tetikleyicisidir: ikisi de açık olmalı.
create or replace function public._mod_on(p_key text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((public.setting(p_key) ->> 'enabled')::boolean, false)
     and (p_key <> 'smart.weather' or coalesce((public.setting('smart.automations') ->> 'enabled')::boolean, false))
$$;

-- Güvenli dönüştürücüler (bozuk değer → null; tetikleyici/cron patlamasın).
create or replace function public._safe_ts(p text)
returns timestamptz language plpgsql immutable set search_path = '' as $$
begin
  if p is null or btrim(p) = '' then return null; end if;
  return p::timestamptz;
exception when others then
  return null;
end $$;

create or replace function public._safe_num(p text)
returns numeric language plpgsql immutable set search_path = '' as $$
begin
  if p is null or btrim(p) = '' then return null; end if;
  return p::numeric;
exception when others then
  return null;
end $$;

create or replace function public._safe_time(p text)
returns time language plpgsql immutable set search_path = '' as $$
begin
  if p is null or btrim(p) = '' then return null; end if;
  return p::time;
exception when others then
  return null;
end $$;

create or replace function public._safe_date(p text)
returns date language plpgsql immutable set search_path = '' as $$
begin
  if p is null or btrim(p) = '' then return null; end if;
  return p::date;
exception when others then
  return null;
end $$;

-- Türkiye saati penceresi: başlangıç ≤ bitiş normal; başlangıç > bitiş gece yarısını aşar.
create or replace function public._time_in_window(p_t time, p_start time, p_end time)
returns boolean language sql immutable set search_path = '' as $$
  select case
    when p_start is null or p_end is null then true
    when p_start <= p_end then p_t >= p_start and p_t < p_end
    else p_t >= p_start or p_t < p_end
  end
$$;

-- Kartın yaprak hedefi (Serenity: loyalty.stamp_goal).
create or replace function public._stamp_goal()
returns int language sql stable security definer set search_path = '' as $$
  select greatest(1, public.setting_int('loyalty.stamp_goal', 8))
$$;

-- Edge Function çağrısı (pg_net; Vault: project_url + cron_secret — dispatch_due_notifications ile aynı).
create or replace function public._smart_edge_call(p_fn text, p_body jsonb)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_url text; v_secret text;
begin
  begin
    execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'project_url'$q$ into v_url;
    execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret'$q$ into v_secret;
  exception when others then
    return false;
  end;
  if v_url is null or v_secret is null then return false; end if;
  execute 'select net.http_post(url := $1, headers := $2, body := $3, timeout_milliseconds := 60000)'
    using v_url || '/functions/v1/' || p_fn,
          jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
          coalesce(p_body, '{}'::jsonb);
  return true;
exception when others then
  raise warning '_smart_edge_call %: %', p_fn, sqlerrm;
  return false;
end $$;

-- Bir kullanıcı grubuna TEK uygulama içi bildirim (+ push kuyruğu). Serenity altyapısı:
-- notifications (target 'user') + notification_recipients + push_queue (send-notification gönderir;
-- 'campaign' türünde push yalnız pazarlama izni olanlara gider — push_queue_claim).
create or replace function public._smart_notify(p_users uuid[], p_type text, p_title text, p_body text,
  p_href text default null, p_push boolean default true)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_n int;
begin
  if p_users is null or cardinality(p_users) = 0 or coalesce(btrim(p_title), '') = '' then return null; end if;
  insert into public.notifications (type, title, body, href, target, status, sent_at, send_push, recipient_count, icon)
  values (p_type, left(btrim(p_title), 120), left(coalesce(nullif(btrim(p_body), ''), btrim(p_title)), 500),
    case when public.valid_href(p_href) then p_href end, 'user', 'sent', now(), coalesce(p_push, true),
    cardinality(p_users),
    case p_type when 'loyalty' then 'gift' when 'game' then 'trophy' when 'campaign' then 'ticket-percent' else 'bell' end)
  returning id into v_id;
  insert into public.notification_recipients (notification_id, user_id)
  select v_id, u from (select distinct unnest(p_users) u) x
   where exists (select 1 from public.profiles p where p.id = x.u)
  on conflict do nothing;
  get diagnostics v_n = row_count;
  update public.notifications set recipient_count = v_n where id = v_id;
  if coalesce(p_push, true) then
    insert into public.push_queue (notification_id, user_id)
    select v_id, r.user_id from public.notification_recipients r where r.notification_id = v_id;
  end if;
  return v_id;
end $$;

-- Hediye yardımcıları (Serenity sadakat defteri). Ziyaret/satış DEĞİL: total_coffee artmaz.
create or replace function public._smart_grant(p_user uuid, p_type text, p_amount int, p_title text,
  p_valid_days int default 7)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_coupon uuid;
begin
  if p_user is null or coalesce(p_amount, 0) <= 0 then return null; end if;
  if p_type = 'stamps' then
    perform public._add_stamps(p_user, least(p_amount, 10), 'gift_received', left(p_title, 120),
      '+' || least(p_amount, 10) || ' yaprak hediye');
  elsif p_type = 'free_coffee' then
    insert into public.loyalty_accounts (user_id) values (p_user) on conflict (user_id) do nothing;
    update public.loyalty_accounts set rewards = rewards + least(p_amount, 3) where user_id = p_user;
    insert into public.loyalty_events (user_id, kind, rewards_delta, title, description)
    values (p_user, 'gift_received', least(p_amount, 3), left(p_title, 120),
      least(p_amount, 3) || ' ücretsiz kahve hediye');
  elsif p_type = 'discount' then
    -- Kasada tek kullanımlık indirim kuponu (çark kuponuyla aynı kullanım: QR → kupon).
    insert into public.user_coupons (user_id, prize_id, prize, source, expires_at)
    values (p_user, null, jsonb_build_object('id', 'smart-discount', 'icon', 'ticket-percent',
        'value', '%' || least(p_amount, 50), 'label', 'İndirim', 'title', '%' || least(p_amount, 50) || ' indirim',
        'detail', left(p_title, 160), 'tone', 'gold'),
      'admin', now() + make_interval(days => greatest(1, least(60, coalesce(p_valid_days, 7)))))
    returning id into v_coupon;
  end if;
  return v_coupon;
end $$;

-- Ziyaret = kasada yaprak alınan GÜN (Türkiye saati): loyalty_events kind 'purchase'.
create or replace function public._visit_days(p_since timestamptz)
returns table (user_id uuid, d date) language sql stable security definer set search_path = '' as $$
  select distinct e.user_id, (e.created_at at time zone 'Europe/Istanbul')::date
    from public.loyalty_events e
   where e.kind = 'purchase' and e.created_at > p_since
$$;


-- =============================================================================
-- 1) DİL — profiles.preferred_lang (uygulama yazar)
-- =============================================================================
alter table public.profiles add column if not exists preferred_lang text
  check (preferred_lang is null or preferred_lang in ('tr', 'en'));

create or replace function public.set_preferred_language(p_lang text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or p_lang is null or p_lang not in ('tr', 'en') then return; end if;
  update public.profiles set preferred_lang = p_lang
   where id = auth.uid() and preferred_lang is distinct from p_lang;
end $$;


-- =============================================================================
-- 2) İÇERİK TAKVİMİ
-- =============================================================================
-- Her tür KENDİ doğal yerinde saklanır (ilgili panel sayfalarında da görünür):
--   🔔 Bildirim       → notifications (status 'scheduled', serenity-dispatch gönderir).
--                       Tekrarlayan: content_notification_series; tik sıradaki turu
--                       zamanlanmış bildirim olarak oluşturur.
--   🖼️ Açılış ekranı  → content_calendar_events; pencere boyunca public ayar
--                       'smart.splash_live' etkinliğin görseliyle dolar (uygulama okur).
--   🎯 Fırsat kartı   → offers.starts_at/ends_at (tekrar: content_schedule; tik sıradaki
--                       pencereyi yazar).
--   📰 Hikâye kartı   → stories (+ content_schedule; tik is_active'i pencereye göre çevirir).
--   📝 Journal yazısı → posts.published_at (+ content_schedule.ends_at → yayından kaldırma).
-- Tekrar: { "freq": daily|weekly|monthly|yearly, "until": "YYYY-MM-DD" } — ilk pencere
-- [başlangıç, bitiş); sonrakiler başlangıcın Türkiye saatiyle 1 gün / 7 gün / N ay / N yıl sonrası.

-- [p_from, p_to) ile KESİŞEN pencereler (en çok p_max). Tekrarsız → tek pencere. Süre 0 → an.
create or replace function public._cc_occurrences(
  p_start timestamptz, p_end timestamptz, p_repeat jsonb,
  p_from timestamptz, p_to timestamptz, p_max int default 500)
returns table (occ_start timestamptz, occ_end timestamptz)
language plpgsql stable set search_path = '' as $$
declare
  tz      constant text := 'Europe/Istanbul';
  f       text := lower(coalesce(p_repeat ->> 'freq', ''));
  base    timestamp;
  dur     interval;
  until_d date := public._safe_date(p_repeat ->> 'until');
  step    interval;
  ref     timestamp;
  k       int;
  n       int := 0;
  s       timestamptz;
begin
  if p_start is null or p_from is null or p_to is null then return; end if;
  dur := greatest(coalesce(p_end - p_start, interval '0'), interval '0');
  if jsonb_typeof(p_repeat) is distinct from 'object' or f not in ('daily', 'weekly', 'monthly', 'yearly') then
    if p_start < p_to and (p_start + dur > p_from or (dur = interval '0' and p_start >= p_from)) then
      occ_start := p_start; occ_end := p_start + dur; return next;
    end if;
    return;
  end if;
  base := p_start at time zone tz;
  step := case f when 'daily' then interval '1 day' when 'weekly' then interval '7 days'
                 when 'monthly' then interval '1 month' else interval '1 year' end;
  ref := (p_from - dur) at time zone tz;
  k := case f
         when 'daily'   then floor(extract(epoch from (ref - base)) / 86400)::int
         when 'weekly'  then floor(extract(epoch from (ref - base)) / 604800)::int
         when 'monthly' then ((extract(year from ref) - extract(year from base)) * 12
                              + extract(month from ref) - extract(month from base))::int
         else (extract(year from ref) - extract(year from base))::int
       end - 1;
  if k < 0 then k := 0; end if;
  loop
    s := (base + step * k) at time zone tz;
    exit when s >= p_to or n >= greatest(coalesce(p_max, 500), 1);
    exit when until_d is not null and (s at time zone tz)::date > until_d;
    if s + dur > p_from or (dur = interval '0' and s >= p_from) then
      occ_start := s; occ_end := s + dur; n := n + 1;
      return next;
    end if;
    k := k + 1;
  end loop;
end $$;

create or replace function public._cc_window_live(p_start timestamptz, p_end timestamptz, p_repeat jsonb,
  p_now timestamptz default now())
returns boolean language sql stable set search_path = '' as $$
  select case
    when p_start is null then false
    when p_end is null then p_start <= p_now   -- süresiz: başladıysa yayında
    else exists (
      select 1 from public._cc_occurrences(p_start, p_end, p_repeat, p_now, p_now + interval '1 millisecond', 3) o
       where o.occ_start <= p_now and o.occ_end > p_now)
  end
$$;

-- Tekrar kuralını doğrula/normalize et ({freq, until?}); pencere tekrar aralığından uzun olamaz.
create or replace function public._cc_norm_repeat(p_repeat jsonb, p_start timestamptz, p_end timestamptz)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  v_freq text := lower(coalesce(p_repeat ->> 'freq', ''));
  v_until date;
  v_maxw interval;
begin
  if v_freq in ('', 'none') then return null; end if;
  if v_freq not in ('daily', 'weekly', 'monthly', 'yearly') then raise exception 'Geçersiz tekrar'; end if;
  if p_end is null or p_end <= p_start then raise exception 'Tekrarlı yayında bitiş saati gerekli'; end if;
  if coalesce(p_repeat ->> 'until', '') <> '' then
    v_until := public._safe_date(p_repeat ->> 'until');
    if v_until is null then raise exception 'Geçersiz tekrar bitiş tarihi'; end if;
    if v_until < (p_start at time zone 'Europe/Istanbul')::date then
      raise exception 'Tekrar bitişi başlangıçtan önce olamaz';
    end if;
  end if;
  v_maxw := case v_freq when 'daily' then interval '1 day' when 'weekly' then interval '7 days'
                        when 'monthly' then interval '28 days' else interval '365 days' end;
  if p_end - p_start > v_maxw then
    raise exception 'Pencere tekrar aralığından uzun olamaz (tekrarlar üst üste biner)';
  end if;
  return jsonb_strip_nulls(jsonb_build_object('freq', v_freq, 'until', to_char(v_until, 'YYYY-MM-DD')));
end $$;

-- Zamanlama kayıtları: fırsat kartı / hikâye / yazı için tekrar ve yayından kaldırma.
create table if not exists public.content_schedule (
  id           uuid primary key default gen_random_uuid(),
  target       text not null check (target in ('offers', 'stories', 'posts')),
  target_id    text not null,
  starts_at    timestamptz not null,
  ends_at      timestamptz,
  repeat       jsonb check (repeat is null or jsonb_typeof(repeat) = 'object'),
  applied_live boolean,
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (target, target_id),
  check (ends_at is null or ends_at > starts_at)
);
alter table public.content_schedule enable row level security;
drop policy if exists content_schedule_panel_read on public.content_schedule;
create policy content_schedule_panel_read on public.content_schedule for select to authenticated
  using (public.has_panel_perm_any(array['content', 'campaigns']));
revoke all on public.content_schedule from anon, authenticated;
grant select on public.content_schedule to authenticated;

-- Açılış ekranı etkinlikleri.
create table if not exists public.content_calendar_events (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null default 'splash' check (kind in ('splash')),
  title       text not null default '' check (char_length(title) <= 120),
  payload     jsonb not null default '{}'::jsonb
              check (jsonb_typeof(payload) = 'object' and length(payload::text) <= 20000),
  starts_at   timestamptz not null,
  ends_at     timestamptz not null,
  repeat      jsonb,
  enabled     boolean not null default true,
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_by  uuid references auth.users (id) on delete set null,
  updated_at  timestamptz not null default now(),
  constraint content_calendar_events_window_chk check (ends_at > starts_at)
);
create index if not exists content_calendar_events_kind_idx on public.content_calendar_events (kind, starts_at);
alter table public.content_calendar_events enable row level security;
drop policy if exists content_calendar_events_read on public.content_calendar_events;
create policy content_calendar_events_read on public.content_calendar_events for select to authenticated
  using (public.has_panel_perm('content'));
revoke all on public.content_calendar_events from anon, authenticated;
grant select on public.content_calendar_events to authenticated;

-- Tekrarlayan bildirim planları (tik, sıradaki turu notifications'a 'scheduled' olarak yazar).
create table if not exists public.content_notification_series (
  id            uuid primary key default gen_random_uuid(),
  payload       jsonb not null check (jsonb_typeof(payload) = 'object'),   -- {type, title, body, image_url, href, target, segment, title_en, body_en}
  recurrence    jsonb not null check (jsonb_typeof(recurrence) = 'object'),
  status        text not null default 'pending' check (status in ('pending', 'paused', 'cancelled', 'done')),
  next_run_at   timestamptz,
  run_count     int not null default 0,
  last_notification_id uuid references public.notifications (id) on delete set null,
  created_by    uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists content_notification_series_next_idx on public.content_notification_series (next_run_at)
  where status = 'pending';
alter table public.content_notification_series enable row level security;
drop policy if exists content_notification_series_read on public.content_notification_series;
create policy content_notification_series_read on public.content_notification_series for select to authenticated
  using (public.has_panel_perm('notifications'));
revoke all on public.content_notification_series from anon, authenticated;
grant select on public.content_notification_series to authenticated;

-- Tekrar kuralı (bildirim): {freq daily|weekly|monthly|yearly, time "HH:MM", days [1..7], day, month,
-- start "YYYY-MM-DD", until, count}.
create or replace function public._notif_recurrence_norm(r jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare f text; t text; days int[]; d int; m int; c int; u date; s date; outj jsonb;
begin
  if r is null or jsonb_typeof(r) <> 'object' then raise exception 'Geçersiz tekrar kuralı'; end if;
  f := r ->> 'freq';
  t := coalesce(r ->> 'time', '');
  if f is null or f not in ('daily', 'weekly', 'monthly', 'yearly') then raise exception 'Geçersiz tekrar sıklığı'; end if;
  if t !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'Geçersiz saat (SS:DD olmalı)'; end if;
  outj := jsonb_build_object('freq', f, 'time', t);
  if f = 'weekly' then
    if jsonb_typeof(r -> 'days') is distinct from 'array'
       or exists (select 1 from jsonb_array_elements_text(r -> 'days') x where x !~ '^[1-7]$') then
      raise exception 'Haftalık tekrar için geçerli gün(ler) seç';
    end if;
    select array_agg(distinct x::int order by x::int) into days from jsonb_array_elements_text(r -> 'days') x;
    if days is null then raise exception 'Haftalık tekrar için en az bir gün seç'; end if;
    outj := outj || jsonb_build_object('days', to_jsonb(days));
  elsif f in ('monthly', 'yearly') then
    if coalesce(r ->> 'day', '') !~ '^[0-9]{1,2}$' then raise exception 'Tekrar için ayın gününü seç'; end if;
    d := (r ->> 'day')::int;
    if d not between 1 and 31 then raise exception 'Ayın günü 1–31 arasında olmalı'; end if;
    outj := outj || jsonb_build_object('day', d);
    if f = 'yearly' then
      if coalesce(r ->> 'month', '') !~ '^[0-9]{1,2}$' then raise exception 'Yıllık tekrar için ayı seç'; end if;
      m := (r ->> 'month')::int;
      if m not between 1 and 12 then raise exception 'Ay 1–12 arasında olmalı'; end if;
      outj := outj || jsonb_build_object('month', m);
    end if;
  end if;
  if coalesce(r ->> 'start', '') <> '' then
    s := public._safe_date(r ->> 'start');
    if s is null then raise exception 'Geçersiz başlangıç tarihi'; end if;
    outj := outj || jsonb_build_object('start', to_char(s, 'YYYY-MM-DD'));
  end if;
  if coalesce(r ->> 'until', '') <> '' then
    u := public._safe_date(r ->> 'until');
    if u is null then raise exception 'Geçersiz bitiş tarihi'; end if;
    outj := outj || jsonb_build_object('until', to_char(u, 'YYYY-MM-DD'));
  end if;
  if coalesce(r ->> 'count', '') <> '' then
    if (r ->> 'count') !~ '^[0-9]{1,4}$' then raise exception 'Geçersiz gönderim sayısı'; end if;
    c := (r ->> 'count')::int;
    if c not between 1 and 1000 then raise exception 'Gönderim sayısı 1–1000 arasında olmalı'; end if;
    outj := outj || jsonb_build_object('count', c);
  end if;
  return outj;
end $$;

create or replace function public.notification_next_run(r jsonb, p_after timestamptz)
returns timestamptz language plpgsql stable set search_path = '' as $$
declare
  tz      constant text := 'Europe/Istanbul';
  d       date := greatest((p_after at time zone tz)::date, coalesce(public._safe_date(r ->> 'start'), '-infinity'::date));
  tm      time := (r ->> 'time')::time;
  until_d date := public._safe_date(r ->> 'until');
  cand    timestamptz;
  hit     boolean;
  last_d  int;
  i       int;
begin
  for i in 0..400 loop
    if until_d is not null and d > until_d then return null; end if;
    last_d := extract(day from (date_trunc('month', d) + interval '1 month - 1 day'))::int;
    hit := case r ->> 'freq'
             when 'daily'   then true
             when 'weekly'  then (r -> 'days') @> to_jsonb(extract(isodow from d)::int)
             when 'monthly' then extract(day from d)::int = least((r ->> 'day')::int, last_d)
             when 'yearly'  then extract(month from d)::int = (r ->> 'month')::int
                                 and extract(day from d)::int = least((r ->> 'day')::int, last_d)
             else false
           end;
    if hit then
      cand := (d + tm) at time zone tz;
      if cand > p_after then return cand; end if;
    end if;
    d := d + 1;
  end loop;
  return null;
end $$;

-- Açılış ekranı: şu an yayındaki etkinlik (çakışırsa en son kaydedilen).
create or replace function public._cc_active_splash(p_now timestamptz default now())
returns public.content_calendar_events language sql stable security definer set search_path = '' as $$
  select e.* from public.content_calendar_events e
   where e.kind = 'splash' and e.enabled and e.starts_at <= p_now
     and public._cc_window_live(e.starts_at, e.ends_at, e.repeat, p_now)
   order by e.updated_at desc, e.id
   limit 1
$$;

-- Yayındaki etkinliği uygulamanın okuduğu public ayara yazar ('smart.splash_live'); yoksa null.
-- Değişiklik olduysa true. (Asıl açılış ekranı ayarına dokunulmaz → geri yükleme gerekmez.)
create or replace function public._cc_apply_splash(p_active boolean default true)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_ev public.content_calendar_events; v_cur jsonb; v_target jsonb;
begin
  if p_active then v_ev := public._cc_active_splash(now()); end if;
  select value into v_cur from public.app_settings where key = 'smart.splash_live';
  v_target := case when v_ev.id is null then 'null'::jsonb else jsonb_strip_nulls(jsonb_build_object(
    'event_id', v_ev.id,
    'image_url', v_ev.payload ->> 'image_url',
    'background_color', v_ev.payload ->> 'background_color',
    'duration_ms', v_ev.payload -> 'duration_ms',
    'until', (select min(o.occ_end) from public._cc_occurrences(v_ev.starts_at, v_ev.ends_at, v_ev.repeat,
                now(), now() + interval '1 millisecond', 3) o where o.occ_start <= now()))) end;
  if v_cur is not distinct from v_target then return false; end if;
  if v_cur is null and v_target = 'null'::jsonb then return false; end if;
  insert into public.app_settings (key, value, is_public, description)
  values ('smart.splash_live', v_target, true, 'İçerik takvimi · şu an yayındaki açılış ekranı (otomatik)')
  on conflict (key) do update set value = excluded.value, is_public = true;
  return true;
end $$;

-- Bir zamanlama kaydını hedefine uygular. Değişiklik olduysa true.
create or replace function public._cc_apply_schedule(s public.content_schedule)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_live boolean; o record; v_changed boolean := false;
begin
  if s.target = 'offers' then
    -- Fırsat kartı: uygulama starts_at/ends_at'e göre süzer. Tekrarlıda sıradaki (ya da şu anki)
    -- pencere yazılır; tekrarsızda alanlar zaten doğrudan kayıtlıdır.
    if s.repeat is not null then
      select oc.occ_start, oc.occ_end into o
        from public._cc_occurrences(s.starts_at, s.ends_at, s.repeat, now(), now() + interval '800 days', 1) oc;
      if o.occ_start is not null then
        update public.offers set starts_at = o.occ_start, ends_at = o.occ_end
         where id = s.target_id and (starts_at is distinct from o.occ_start or ends_at is distinct from o.occ_end);
        v_changed := found;
      end if;
    end if;
    return v_changed;
  end if;

  v_live := case when s.target = 'posts' then s.ends_at is null or s.ends_at > now()
                 else public._cc_window_live(s.starts_at, s.ends_at, s.repeat) end;
  -- Yalnız GEÇİŞTE yazar: arada panelden elle değiştirilen durum ezilmez.
  if s.applied_live is distinct from v_live then
    if s.target = 'stories' then
      update public.stories set is_active = v_live where id = s.target_id and is_active is distinct from v_live;
    elsif s.target = 'posts' and not v_live then
      update public.posts set is_active = false where id = s.target_id and is_active;
    end if;
    update public.content_schedule set applied_live = v_live where id = s.id;
    v_changed := true;
  end if;
  return v_changed;
end $$;

-- Tekrarlayan bildirim planının sıradaki turunu zamanlanmış bildirim olarak oluşturur.
create or replace function public._cc_series_materialize(p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare r public.content_notification_series; v_nid uuid; p jsonb;
begin
  select * into r from public.content_notification_series where id = p_id for update;
  if not found or r.status <> 'pending' or r.next_run_at is null then return false; end if;
  -- Bu tur zaten oluşturulduysa (ve hâlâ bekliyorsa) bir şey yapma.
  if r.last_notification_id is not null and exists (
       select 1 from public.notifications n where n.id = r.last_notification_id and n.status = 'scheduled') then
    return false;
  end if;
  if r.next_run_at > now() + interval '10 minutes' then return false; end if;
  p := r.payload;
  insert into public.notifications (type, title, body, image_url, href, target, segment, send_push, status,
    scheduled_at, created_by)
  values (coalesce(p ->> 'type', 'campaign'), left(p ->> 'title', 120), left(p ->> 'body', 500),
    nullif(p ->> 'image_url', ''), nullif(p ->> 'href', ''), coalesce(p ->> 'target', 'all'),
    coalesce(p -> 'segment', '{}'::jsonb), coalesce((p ->> 'send_push')::boolean, true), 'scheduled',
    greatest(r.next_run_at, now()), r.created_by)
  returning id into v_nid;
  update public.content_notification_series set
    last_notification_id = v_nid, run_count = run_count + 1,
    next_run_at = public.notification_next_run(r.recurrence, r.next_run_at),
    status = case
      when public.notification_next_run(r.recurrence, r.next_run_at) is null then 'done'
      when (r.recurrence ? 'count') and run_count + 1 >= (r.recurrence ->> 'count')::int then 'done'
      else 'pending' end,
    updated_at = now()
  where id = r.id;
  return true;
end $$;

-- Dakikalık tik. Kapalıysa yalnız yayındaki açılış ekranı etkinliğini kaldırır (tek SELECT).
create or replace function public.content_calendar_tick()
returns int language plpgsql security definer set search_path = '' as $$
declare s public.content_schedule; v_n int := 0; v_id uuid;
begin
  if not public._mod_on('smart.content_calendar') then
    perform public._cc_apply_splash(false);
    return 0;
  end if;
  if public._cc_apply_splash(true) then v_n := v_n + 1; end if;
  for s in select * from public.content_schedule loop
    begin
      if public._cc_apply_schedule(s) then v_n := v_n + 1; end if;
    exception when others then
      raise warning 'content_calendar_tick %: %', s.id, sqlerrm;
    end;
  end loop;
  for v_id in select id from public.content_notification_series
               where status = 'pending' and next_run_at <= now() + interval '10 minutes' loop
    begin
      if public._cc_series_materialize(v_id) then v_n := v_n + 1; end if;
    exception when others then
      raise warning 'content_calendar_tick series %: %', v_id, sqlerrm;
    end;
  end loop;
  return v_n;
end $$;

-- ---------------------------------------------------------------- panel RPC'leri
-- Fırsat kartı / hikâye kartı: p = { kind: carousel|posters, id?, data: {image_url, title, eyebrow,
--   text, post_id?}, starts_at, ends_at?, repeat? }
create or replace function public.content_calendar_item_save(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_kind  text := p ->> 'kind';
  v_tbl   text := case p ->> 'kind' when 'carousel' then 'offers' when 'posters' then 'stories' end;
  v_id    text := nullif(p ->> 'id', '');
  d       jsonb := coalesce(p -> 'data', '{}'::jsonb);
  v_start timestamptz := public._safe_ts(p ->> 'starts_at');
  v_end   timestamptz := public._safe_ts(p ->> 'ends_at');
  v_rep   jsonb;
  v_img   text := nullif(btrim(d ->> 'image_url'), '');
  v_title text := btrim(coalesce(d ->> 'title', ''));
  s       public.content_schedule;
begin
  if v_tbl is null then raise exception 'Geçersiz tür'; end if;
  perform public._need(case when v_tbl = 'offers' then 'campaigns' else 'content' end, true);
  if v_start is null then raise exception 'Başlangıç zamanı gerekli'; end if;
  if v_end is not null and v_end <= v_start then raise exception 'Bitiş, başlangıçtan sonra olmalı'; end if;
  if v_img is null or v_img !~ '^https://' then raise exception 'Görsel zorunlu (https)'; end if;
  if v_title = '' then raise exception 'Başlık zorunlu'; end if;
  v_rep := public._cc_norm_repeat(p -> 'repeat', v_start, v_end);

  if v_id is null then
    v_id := 'takvim-' || lower(public.random_code(8, 'abcdefghjkmnpqrstuvwxyz23456789'));
  end if;
  if v_tbl = 'offers' then
    insert into public.offers (id, eyebrow, title, text, image_url, highlight, starts_at, ends_at, sort, is_active)
    values (v_id, nullif(left(btrim(coalesce(d ->> 'eyebrow', '')), 48), ''), left(v_title, 80),
      left(btrim(coalesce(d ->> 'text', '')), 120), v_img, coalesce((d ->> 'highlight')::boolean, false),
      v_start, v_end, -1, true)
    on conflict (id) do update set eyebrow = excluded.eyebrow, title = excluded.title, text = excluded.text,
      image_url = excluded.image_url, highlight = excluded.highlight,
      starts_at = excluded.starts_at, ends_at = excluded.ends_at, is_active = true, updated_at = now();
  else
    insert into public.stories (id, eyebrow, title, post_id, image_url, sort, is_active)
    values (v_id, nullif(left(btrim(coalesce(d ->> 'eyebrow', '')), 30), ''), left(v_title, 60),
      (select x.id from public.posts x where x.id = nullif(d ->> 'post_id', '')), v_img, -1,
      public._cc_window_live(v_start, v_end, v_rep))
    on conflict (id) do update set eyebrow = excluded.eyebrow, title = excluded.title, post_id = excluded.post_id,
      image_url = excluded.image_url, is_active = excluded.is_active, updated_at = now();
  end if;

  if v_tbl = 'offers' and v_rep is null then
    delete from public.content_schedule where target = 'offers' and target_id = v_id;
  else
    insert into public.content_schedule (target, target_id, starts_at, ends_at, repeat, applied_live, created_by)
    values (v_tbl, v_id, v_start, v_end, v_rep,
      case when v_tbl = 'stories' then public._cc_window_live(v_start, v_end, v_rep) end, auth.uid())
    on conflict (target, target_id) do update set starts_at = excluded.starts_at, ends_at = excluded.ends_at,
      repeat = excluded.repeat, applied_live = excluded.applied_live, updated_at = now()
    returning * into s;
    perform public._cc_apply_schedule(s);
  end if;
  return jsonb_build_object('ok', true, 'id', v_id, 'table', v_tbl);
end $$;

create or replace function public.content_calendar_item_delete(p_kind text, p_id text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_tbl text := case p_kind when 'carousel' then 'offers' when 'posters' then 'stories' end;
begin
  if v_tbl is null then raise exception 'Geçersiz tür'; end if;
  perform public._need(case when v_tbl = 'offers' then 'campaigns' else 'content' end, true);
  delete from public.content_schedule where target = v_tbl and target_id = p_id;
  if v_tbl = 'offers' then
    delete from public.offers where id = p_id;
  else
    delete from public.stories where id = p_id;
  end if;
  return found;
end $$;

-- Journal yazısı: yayın anı (+ isteğe bağlı yayından kaldırma). p_unpublish null → süresiz.
create or replace function public.content_calendar_post_schedule(p_post text, p_publish timestamptz,
  p_unpublish timestamptz default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s public.content_schedule;
begin
  perform public._need('content', true);
  if p_publish is null then raise exception 'Yayın zamanı gerekli'; end if;
  if p_unpublish is not null and p_unpublish <= p_publish then raise exception 'Kaldırma, yayından sonra olmalı'; end if;
  update public.posts set published_at = p_publish, is_active = true, updated_at = now() where id = p_post;
  if not found then raise exception 'Yazı bulunamadı'; end if;
  if p_unpublish is null then
    delete from public.content_schedule where target = 'posts' and target_id = p_post;
  else
    insert into public.content_schedule (target, target_id, starts_at, ends_at, applied_live, created_by)
    values ('posts', p_post, p_publish, p_unpublish, true, auth.uid())
    on conflict (target, target_id) do update set starts_at = excluded.starts_at, ends_at = excluded.ends_at,
      applied_live = true, updated_at = now()
    returning * into s;
    perform public._cc_apply_schedule(s);
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.content_calendar_post_unpublish(p_post text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform public._need('content', true);
  delete from public.content_schedule where target = 'posts' and target_id = p_post;
  update public.posts set is_active = false, updated_at = now() where id = p_post;
  return found;
end $$;

-- Açılış ekranı etkinliği: p_event = { id?, title, starts_at, ends_at, repeat?, enabled?,
--   payload: { image_url (https), background_color? (#RRGGBB), duration_ms? (1000–10000) } }
create or replace function public.content_calendar_event_save(p_event jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id    uuid := public._safe_uuid(p_event ->> 'id');
  v_start timestamptz := public._safe_ts(p_event ->> 'starts_at');
  v_end   timestamptz := public._safe_ts(p_event ->> 'ends_at');
  v_rep   jsonb;
  v_pay   jsonb := coalesce(p_event -> 'payload', '{}'::jsonb);
  v_img   text := v_pay ->> 'image_url';
  v_bg    text := nullif(v_pay ->> 'background_color', '');
  v_ms    numeric := public._safe_num(v_pay ->> 'duration_ms');
  v_row   public.content_calendar_events;
begin
  perform public._need('content', true);
  if coalesce(p_event ->> 'kind', 'splash') <> 'splash' then raise exception 'Bu tür takvim etkinliği desteklenmiyor'; end if;
  if v_start is null or v_end is null then raise exception 'Başlangıç ve bitiş zamanı gerekli'; end if;
  if v_end <= v_start then raise exception 'Bitiş, başlangıçtan sonra olmalı'; end if;
  if v_img is null or v_img !~* '^https://' then raise exception 'Açılış görseli gerekli (https)'; end if;
  if v_bg is not null and v_bg !~* '^#[0-9a-f]{6}$' then raise exception 'Zemin rengi #RRGGBB olmalı'; end if;
  v_rep := public._cc_norm_repeat(p_event -> 'repeat', v_start, v_end);
  v_pay := jsonb_strip_nulls(jsonb_build_object(
    'image_url', v_img, 'background_color', upper(v_bg),
    'duration_ms', case when v_ms is null then null else greatest(1000, least(10000, round(v_ms)))::int end));
  if v_id is null then
    insert into public.content_calendar_events (kind, title, payload, starts_at, ends_at, repeat, enabled, created_by, updated_by)
    values ('splash', left(coalesce(p_event ->> 'title', ''), 120), v_pay, v_start, v_end, v_rep,
            coalesce((p_event ->> 'enabled')::boolean, true), auth.uid(), auth.uid())
    returning * into v_row;
  else
    update public.content_calendar_events set
      title = left(coalesce(p_event ->> 'title', ''), 120), payload = v_pay, starts_at = v_start, ends_at = v_end,
      repeat = v_rep, enabled = coalesce((p_event ->> 'enabled')::boolean, true), updated_by = auth.uid(), updated_at = now()
    where id = v_id
    returning * into v_row;
    if v_row.id is null then raise exception 'Etkinlik bulunamadı'; end if;
  end if;
  if public._mod_on('smart.content_calendar') then perform public._cc_apply_splash(true); end if;
  return to_jsonb(v_row);
end $$;

create or replace function public.content_calendar_event_delete(p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform public._need('content', true);
  delete from public.content_calendar_events where id = p_id;
  if not found then return false; end if;
  perform public._cc_apply_splash(public._mod_on('smart.content_calendar'));
  return true;
end $$;

create or replace function public._safe_uuid(p text)
returns uuid language plpgsql immutable set search_path = '' as $$
begin
  if p is null or btrim(p) = '' then return null; end if;
  return p::uuid;
exception when others then
  return null;
end $$;

-- Bildirim (takvim): p = { id?, series_id?, title, body, image_url?, title_en?, body_en?, send_at?, recurrence? }
--   recurrence yoksa → tek seferlik notifications satırı ('scheduled'); varsa → plan (series).
--   Hedef kitle: herkes (hedefli kitle için Bildirimler sayfası). Tür: campaign (pazarlama izni).
create or replace function public.content_calendar_notification_save(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_title text := btrim(coalesce(p ->> 'title', ''));
  v_body  text := btrim(coalesce(p ->> 'body', ''));
  v_img   text := nullif(btrim(coalesce(p ->> 'image_url', '')), '');
  v_at    timestamptz := public._safe_ts(p ->> 'send_at');
  v_id    uuid := public._safe_uuid(p ->> 'id');
  v_sid   uuid := public._safe_uuid(p ->> 'series_id');
  v_rec   jsonb;
  v_next  timestamptz;
  v_pay   jsonb;
begin
  perform public._need('notifications', true);
  if v_title = '' or v_body = '' then raise exception 'Başlık ve mesaj zorunlu'; end if;
  if v_img is not null and v_img !~ '^https://' then raise exception 'Görsel https olmalı'; end if;
  if jsonb_typeof(p -> 'recurrence') = 'object' then
    v_rec := public._notif_recurrence_norm(p -> 'recurrence');
    v_next := public.notification_next_run(v_rec, now());
    if v_next is null then raise exception 'Bu tekrar kuralıyla gelecekte gönderim yok'; end if;
    v_pay := jsonb_strip_nulls(jsonb_build_object('type', 'campaign', 'title', left(v_title, 120), 'body', left(v_body, 500),
      'image_url', v_img, 'target', 'all', 'segment', '{}'::jsonb, 'send_push', true,
      'title_en', nullif(btrim(coalesce(p ->> 'title_en', '')), ''), 'body_en', nullif(btrim(coalesce(p ->> 'body_en', '')), '')));
    -- Tek seferlikten tekrarlıya çevrildiyse eski zamanlanmış bildirim iptal.
    if v_id is not null then
      update public.notifications set status = 'cancelled' where id = v_id and status = 'scheduled';
    end if;
    if v_sid is null then
      insert into public.content_notification_series (payload, recurrence, next_run_at, created_by)
      values (v_pay, v_rec, v_next, auth.uid()) returning id into v_sid;
    else
      -- Bekleyen (henüz gitmemiş) turu yeni metinle yeniden oluştur.
      update public.notifications set status = 'cancelled'
       where id = (select last_notification_id from public.content_notification_series where id = v_sid) and status = 'scheduled';
      update public.content_notification_series set payload = v_pay, recurrence = v_rec, next_run_at = v_next,
        status = 'pending', updated_at = now() where id = v_sid;
      if not found then raise exception 'Plan bulunamadı'; end if;
    end if;
    perform public._cc_series_materialize(v_sid);
    return jsonb_build_object('ok', true, 'series_id', v_sid, 'next_run_at', v_next);
  end if;

  if v_at is null then raise exception 'Gönderim zamanı gerekli'; end if;
  if v_at < now() + interval '30 seconds' then raise exception 'Bildirim için ileri bir zaman seç'; end if;
  if v_at > now() + interval '90 days' then raise exception 'Tek seferlik bildirim en fazla 90 gün sonrasına zamanlanabilir'; end if;
  if v_sid is not null then
    update public.content_notification_series set status = 'cancelled', updated_at = now() where id = v_sid;
    update public.notifications set status = 'cancelled'
     where id = (select last_notification_id from public.content_notification_series where id = v_sid) and status = 'scheduled';
  end if;
  if v_id is null then
    insert into public.notifications (type, title, body, image_url, target, segment, send_push, status, scheduled_at, created_by)
    values ('campaign', left(v_title, 120), left(v_body, 500), v_img, 'all', '{}'::jsonb, true, 'scheduled', v_at, auth.uid())
    returning id into v_id;
  else
    update public.notifications set title = left(v_title, 120), body = left(v_body, 500), image_url = v_img, scheduled_at = v_at
     where id = v_id and status = 'scheduled';
    if not found then raise exception 'Plan bu arada gönderilmiş ya da iptal edilmiş'; end if;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

create or replace function public.content_calendar_notification_cancel(p_id uuid, p_series uuid default null)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform public._need('notifications', true);
  if p_series is not null then
    update public.notifications set status = 'cancelled'
     where id = (select last_notification_id from public.content_notification_series where id = p_series) and status = 'scheduled';
    update public.content_notification_series set status = 'cancelled', updated_at = now()
     where id = p_series and status in ('pending', 'paused');
    return found;
  end if;
  update public.notifications set status = 'cancelled' where id = p_id and status = 'scheduled';
  return found;
end $$;

-- Panel takvimi: [p_from, p_to) aralığındaki tüm tekrarlar.
--   src: home | blog | splash | notification | notification_sent
create or replace function public.content_calendar_range(p_from timestamptz, p_to timestamptz)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_out   jsonb := '[]'::jsonb;
  v_notif boolean := public.has_panel_perm('notifications');
  r       record;
  t       timestamptz;
  i       int;
begin
  if not public.has_panel_perm_any(array['content', 'campaigns']) then raise exception 'Yetkisiz' using errcode = '42501'; end if;
  if p_to <= p_from or p_to - p_from > interval '62 days' then raise exception 'Geçersiz aralık'; end if;

  -- Fırsat kartları (offers): tekrarlıysa content_schedule'dan açılır, değilse kendi penceresi.
  select v_out || coalesce(jsonb_agg(jsonb_build_object(
           'src', 'home', 'kind', 'carousel', 'id', x.id, 'title', x.title, 'image', x.image_url,
           'start', o.occ_start, 'end', case when x.e is not null and x.e > x.p then o.occ_end end,
           'point', case when x.p is null then 'unpublish' when x.e is null then 'publish' end,
           'repeat', x.repeat, 'live', x.is_active and (x.starts_at is null or x.starts_at <= now()) and (x.ends_at is null or x.ends_at > now()),
           'item', jsonb_build_object('id', x.id, 'title', x.title, 'eyebrow', x.eyebrow, 'text', x.text,
                     'image_url', x.image_url, 'highlight', x.highlight))), '[]'::jsonb)
    into v_out
    from (
      select f.*, coalesce(cs.starts_at, f.starts_at) p, coalesce(cs.ends_at, f.ends_at) e, cs.repeat
        from public.offers f
        left join public.content_schedule cs on cs.target = 'offers' and cs.target_id = f.id
       where f.starts_at is not null or f.ends_at is not null or cs.id is not null
    ) x
    cross join lateral public._cc_occurrences(coalesce(x.p, x.e), case when x.p is not null and x.e > x.p then x.e end,
      case when x.p is not null and x.e > x.p then x.repeat end, p_from, p_to, 400) o;

  -- Hikâye kartları (stories) — yalnız takvimle zamanlananlar.
  select v_out || coalesce(jsonb_agg(jsonb_build_object(
           'src', 'home', 'kind', 'posters', 'id', st.id, 'title', st.title, 'image', st.image_url,
           'start', o.occ_start, 'end', case when cs.ends_at is not null then o.occ_end end,
           'point', case when cs.ends_at is null then 'publish' end,
           'repeat', cs.repeat, 'live', st.is_active,
           'item', jsonb_build_object('id', st.id, 'title', st.title, 'eyebrow', st.eyebrow, 'post_id', st.post_id,
                     'image_url', st.image_url))), '[]'::jsonb)
    into v_out
    from public.content_schedule cs
    join public.stories st on st.id = cs.target_id
    cross join lateral public._cc_occurrences(cs.starts_at, cs.ends_at, cs.repeat, p_from, p_to, 400) o
   where cs.target = 'stories';

  -- Journal yazıları (yayın anı; kaldırma varsa pencere).
  select v_out || coalesce(jsonb_agg(jsonb_build_object(
           'src', 'blog', 'kind', 'blog', 'id', b.id, 'title', b.title, 'image', b.image_url,
           'start', b.published_at, 'end', case when cs.ends_at > b.published_at then cs.ends_at end,
           'status', case when not b.is_active then 'draft' when b.published_at > now() then 'scheduled' else 'published' end,
           'live', b.is_active and b.published_at <= now() and (cs.ends_at is null or cs.ends_at > now()))), '[]'::jsonb)
    into v_out
    from public.posts b
    left join public.content_schedule cs on cs.target = 'posts' and cs.target_id = b.id
   where b.published_at < p_to and coalesce(cs.ends_at, b.published_at + interval '1 minute') > p_from
     and (b.is_active or cs.id is not null);

  -- Açılış ekranı etkinlikleri.
  select v_out || coalesce(jsonb_agg(jsonb_build_object(
           'src', 'splash', 'kind', 'splash', 'id', e.id, 'title', e.title,
           'image', e.payload ->> 'image_url', 'start', o.occ_start, 'end', o.occ_end,
           'repeat', e.repeat, 'enabled', e.enabled,
           'live', e.enabled and o.occ_start <= now() and o.occ_end > now(),
           'event', to_jsonb(e))), '[]'::jsonb)
    into v_out
    from public.content_calendar_events e
    cross join lateral public._cc_occurrences(e.starts_at, e.ends_at, e.repeat, p_from, p_to, 400) o
   where e.kind = 'splash';

  if v_notif then
    -- Tek seferlik zamanlanmış bildirimler (Bildirimler sayfasında planlananlar dahil; plan turları hariç).
    select v_out || coalesce(jsonb_agg(jsonb_build_object(
             'src', 'notification', 'kind', 'notification', 'id', n.id, 'title', n.title, 'image', n.image_url,
             'start', n.scheduled_at, 'status', n.status,
             'plan', jsonb_build_object('payload', jsonb_build_object('title', n.title, 'body', n.body,
                       'image_url', n.image_url, 'target', n.target, 'segment', n.segment, 'type', n.type),
                     'recurrence', null, 'status', n.status, 'send_at', n.scheduled_at))), '[]'::jsonb)
      into v_out
      from public.notifications n
     where n.status = 'scheduled' and n.scheduled_at >= p_from and n.scheduled_at < p_to
       and not exists (select 1 from public.content_notification_series s where s.last_notification_id = n.id);

    -- Tekrarlayan planlar: sıradaki tur + notification_next_run zinciri.
    for r in select s.* from public.content_notification_series s where s.status in ('pending', 'paused') loop
      t := coalesce((select n.scheduled_at from public.notifications n where n.id = r.last_notification_id and n.status = 'scheduled'),
                    r.next_run_at);
      i := 0;
      loop
        exit when t is null or t >= p_to or i >= 800;
        exit when (r.recurrence ? 'count') and r.run_count + i > (r.recurrence ->> 'count')::int;
        if t >= p_from then
          v_out := v_out || jsonb_build_array(jsonb_build_object(
            'src', 'notification', 'kind', 'notification', 'id', r.id, 'series', true,
            'title', r.payload ->> 'title', 'image', r.payload ->> 'image_url', 'start', t,
            'status', r.status, 'repeat', r.recurrence,
            'plan', jsonb_build_object('payload', r.payload, 'recurrence', r.recurrence, 'status', r.status, 'send_at', t)));
        end if;
        i := i + 1;
        t := public.notification_next_run(r.recurrence, t);
      end loop;
    end loop;

    -- Gönderilmiş genel bildirimler (geçmiş). Kişisel (target 'user') otomasyon mesajları hariç.
    select v_out || coalesce(jsonb_agg(jsonb_build_object(
             'src', 'notification_sent', 'kind', 'notification', 'id', n.id,
             'title', n.title, 'image', n.image_url, 'start', n.sent_at, 'status', 'sent',
             'message', n.body)), '[]'::jsonb)
      into v_out
      from public.notifications n
     where n.status in ('sending', 'sent') and n.target in ('all', 'segment')
       and n.sent_at >= p_from and n.sent_at < p_to;
  end if;

  return v_out;
end $$;


-- =============================================================================
-- 3) HAVA DURUMUNA DUYARLI MİKRO KAMPANYALAR
-- =============================================================================
-- Veri: weather-sync Edge Function'ı üç ücretsiz kaynaktan (Open-Meteo, MET Norway, wttr.in)
-- ANLIK havayı çeker, uzlaşıyı weather_snapshots'a yazar. Kampanya ancak en az N kaynak
-- (vars. 2) aynı durumu görüyorsa tetiklenir; veri bayatsa (vars. 40 dk) hava şartlı
-- kampanyalar KAPALI sayılır. Sabitleme (latch): pencere içinde koşul bir kez sağlanınca
-- kampanya o günün penceresi bitene kadar açık kalır.

create table if not exists public.weather_snapshots (
  id          bigint generated always as identity primary key,
  fetched_at  timestamptz not null default now(),
  lat         double precision,
  lon         double precision,
  sources     jsonb not null default '[]'::jsonb,
  consensus   jsonb not null default '{}'::jsonb,
  trigger     text not null default 'cron'
);
create index if not exists weather_snapshots_fetched_idx on public.weather_snapshots (fetched_at desc);
alter table public.weather_snapshots enable row level security;
drop policy if exists weather_snapshots_panel_read on public.weather_snapshots;
create policy weather_snapshots_panel_read on public.weather_snapshots for select to authenticated
  using (public.has_panel_perm('settings'));
revoke all on public.weather_snapshots from anon, authenticated;
grant select on public.weather_snapshots to authenticated;

create table if not exists public.micro_campaigns (
  id                   uuid primary key default gen_random_uuid(),
  name                 text not null check (char_length(name) between 1 and 80),
  title                text not null check (char_length(title) between 1 and 80),
  subtitle             text check (subtitle is null or char_length(subtitle) <= 160),
  title_en             text check (title_en is null or char_length(title_en) <= 80),
  subtitle_en          text check (subtitle_en is null or char_length(subtitle_en) <= 160),
  is_active            boolean not null default false,
  condition            text not null default 'rain'
                       check (condition in ('rain', 'snow', 'storm', 'cold', 'hot', 'clear', 'cloudy', 'any')),
  temp_below           numeric check (temp_below is null or temp_below between -30 and 40),
  temp_above           numeric check (temp_above is null or temp_above between -10 and 50),
  days                 int[] not null default '{1,2,3,4,5,6,7}',
  start_time           time not null default '15:00',
  end_time             time not null default '17:00',
  date_from            date,
  date_to              date,
  latch                boolean not null default true,
  bonus_stamps         int not null default 0 check (bonus_stamps between 0 and 5),
  min_coffees          int not null default 1 check (min_coffees between 1 and 10),
  bonus_repeat         boolean not null default false,
  free_coffees         int not null default 0 check (free_coffees between 0 and 3),
  discount_percent     int not null default 0 check (discount_percent between 0 and 50),
  discount_label       text check (discount_label is null or char_length(discount_label) <= 60),
  discount_label_en    text check (discount_label_en is null or char_length(discount_label_en) <= 60),
  discount_scope       text not null default 'item' check (discount_scope in ('item', 'order')),
  per_user_daily_limit int not null default 1 check (per_user_daily_limit between 1 and 10),
  daily_cap            int check (daily_cap is null or daily_cap between 1 and 10000),
  push_enabled         boolean not null default false,
  push_title           text check (push_title is null or char_length(push_title) <= 60),
  push_body            text check (push_body is null or char_length(push_body) <= 180),
  push_title_en        text check (push_title_en is null or char_length(push_title_en) <= 60),
  push_body_en         text check (push_body_en is null or char_length(push_body_en) <= 180),
  priority             int not null default 0,
  source               text not null default 'manual' check (source in ('manual', 'ai', 'autopilot')),
  needs_review         boolean not null default false,
  ai_note              text check (ai_note is null or char_length(ai_note) <= 400),
  auto_day             date,
  created_by           uuid references public.profiles (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  constraint micro_campaigns_has_reward check (bonus_stamps > 0 or discount_percent > 0 or free_coffees > 0
    or (push_enabled and coalesce(btrim(push_title), '') <> '')),
  constraint micro_campaigns_days_ok check (days <@ array[1,2,3,4,5,6,7] and cardinality(days) > 0),
  constraint micro_campaigns_dates_ok check (date_from is null or date_to is null or date_from <= date_to),
  constraint micro_campaigns_review_inactive check (not (needs_review and is_active))
);
create index if not exists micro_campaigns_auto_day_idx on public.micro_campaigns (auto_day) where source = 'autopilot';
alter table public.micro_campaigns enable row level security;
drop policy if exists micro_campaigns_panel_read on public.micro_campaigns;
create policy micro_campaigns_panel_read on public.micro_campaigns for select to authenticated
  using (public.has_panel_perm('settings'));
drop policy if exists micro_campaigns_panel_insert on public.micro_campaigns;
create policy micro_campaigns_panel_insert on public.micro_campaigns for insert to authenticated
  with check (public.has_panel_perm('settings', true));
drop policy if exists micro_campaigns_panel_update on public.micro_campaigns;
create policy micro_campaigns_panel_update on public.micro_campaigns for update to authenticated
  using (public.has_panel_perm('settings', true)) with check (public.has_panel_perm('settings', true));
drop policy if exists micro_campaigns_panel_delete on public.micro_campaigns;
create policy micro_campaigns_panel_delete on public.micro_campaigns for delete to authenticated
  using (public.has_panel_perm('settings', true));
revoke all on public.micro_campaigns from anon, authenticated;
grant select, insert, update, delete on public.micro_campaigns to authenticated;
drop trigger if exists micro_campaigns_updated on public.micro_campaigns;
create trigger micro_campaigns_updated before update on public.micro_campaigns
  for each row execute function public.set_updated_at();
drop trigger if exists micro_campaigns_audit on public.micro_campaigns;
create trigger micro_campaigns_audit after insert or update or delete on public.micro_campaigns
  for each row execute function public.audit_row_change();

create table if not exists public.micro_campaign_activations (
  campaign_id  uuid not null references public.micro_campaigns (id) on delete cascade,
  local_day    date not null,
  activated_at timestamptz not null default now(),
  weather      jsonb,
  pushed_at    timestamptz,
  push_result  jsonb,
  primary key (campaign_id, local_day)
);
alter table public.micro_campaign_activations enable row level security;
drop policy if exists micro_campaign_activations_read on public.micro_campaign_activations;
create policy micro_campaign_activations_read on public.micro_campaign_activations for select to authenticated
  using (public.has_panel_perm('settings'));
revoke all on public.micro_campaign_activations from anon, authenticated;
grant select on public.micro_campaign_activations to authenticated;

create table if not exists public.micro_campaign_awards (
  id               bigint generated always as identity primary key,
  campaign_id      uuid references public.micro_campaigns (id) on delete set null,
  campaign_title   text,
  user_id          uuid references public.profiles (id) on delete cascade,
  token            text unique,
  local_day        date not null,
  coffee_count     int not null default 1,
  bonus_stamps     int not null default 0,
  earned_free      int not null default 0,
  free_coffees     int not null default 0,
  discount_percent int not null default 0,
  discount_label   text,
  weather          jsonb,
  created_at       timestamptz not null default now()
);
create index if not exists micro_campaign_awards_lookup_idx on public.micro_campaign_awards (campaign_id, local_day, user_id);
create index if not exists micro_campaign_awards_day_idx on public.micro_campaign_awards (local_day);
create index if not exists micro_campaign_awards_created_idx on public.micro_campaign_awards (created_at desc);
alter table public.micro_campaign_awards enable row level security;
drop policy if exists micro_campaign_awards_read on public.micro_campaign_awards;
create policy micro_campaign_awards_read on public.micro_campaign_awards for select to authenticated
  using (user_id = auth.uid() or public.has_panel_perm_any(array['settings', 'analytics']));
revoke all on public.micro_campaign_awards from anon, authenticated;
grant select on public.micro_campaign_awards to authenticated;

-- Kasa okutmasının kampanya sonucu (uygulama micro_promo_for_token ile okur).
alter table public.qr_tokens add column if not exists result_promo jsonb;

-- Güncel hava uzlaşısı (bayatsa null).
create or replace function public._weather_now()
returns jsonb language sql stable security definer set search_path = '' as $$
  select s.consensus || jsonb_build_object('fetched_at', s.fetched_at)
    from public.weather_snapshots s
   where s.fetched_at > now() - make_interval(mins => greatest(10, least(180,
           coalesce(public._safe_num(public.setting('smart.weather') ->> 'stale_minutes')::int, 40))))
     and coalesce(public._safe_num(s.consensus ->> 'sources_ok')::int, 0) > 0
   order by s.fetched_at desc
   limit 1
$$;

create or replace function public._micro_weather_ok(c public.micro_campaigns, wx jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select case c.condition
    when 'any'    then true
    when 'rain'   then coalesce((wx ->> 'is_raining')::boolean, false)
    when 'snow'   then coalesce((wx ->> 'is_snowing')::boolean, false)
    when 'storm'  then wx ->> 'condition' = 'storm'
    when 'cold'   then coalesce(public._safe_num(wx ->> 'temp') <= coalesce(c.temp_below, 10), false)
    when 'hot'    then coalesce(public._safe_num(wx ->> 'temp') >= coalesce(c.temp_above, 28), false)
    when 'clear'  then wx ->> 'condition' in ('clear', 'partly') and not coalesce((wx ->> 'is_raining')::boolean, false)
    when 'cloudy' then wx ->> 'condition' in ('cloudy', 'fog')
    else false
  end
  and (c.condition = 'any' or wx is not null)
$$;

create or replace function public._micro_window_ok(c public.micro_campaigns, p_at timestamptz default now())
returns boolean language sql stable set search_path = '' as $$
  with l as (select (p_at at time zone 'Europe/Istanbul') as lt)
  select c.is_active
     and extract(isodow from l.lt)::int = any (c.days)
     and (c.date_from is null or l.lt::date >= c.date_from)
     and (c.date_to is null or l.lt::date <= c.date_to)
     and public._time_in_window(l.lt::time, c.start_time, c.end_time)
    from l
$$;

create or replace function public._micro_window_day(c public.micro_campaigns, p_at timestamptz default now())
returns date language sql stable set search_path = '' as $$
  with l as (select (p_at at time zone 'Europe/Istanbul') as lt)
  select case when c.start_time > c.end_time and l.lt::time < c.end_time then l.lt::date - 1 else l.lt::date end
    from l
$$;

create or replace function public._micro_window_end(c public.micro_campaigns, p_at timestamptz default now())
returns timestamptz language sql stable set search_path = '' as $$
  select ((public._micro_window_day(c, p_at) + case when c.start_time > c.end_time then 1 else 0 end)::timestamp
          + c.end_time) at time zone 'Europe/Istanbul'
$$;

create or replace function public._micro_is_live(c public.micro_campaigns, wx jsonb)
returns boolean language sql stable security definer set search_path = '' as $$
  select public._micro_window_ok(c)
     and ((c.latch and exists (select 1 from public.micro_campaign_activations a
                                where a.campaign_id = c.id and a.local_day = public._micro_window_day(c)))
          or public._micro_weather_ok(c, wx))
$$;

create or replace function public._micro_live_deals()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare wx jsonb := public._weather_now();
begin
  if not public._mod_on('smart.weather') then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', c.id, 'title', c.title, 'subtitle', c.subtitle, 'title_en', c.title_en, 'subtitle_en', c.subtitle_en,
             'ends_at', public._micro_window_end(c),
             'weather', jsonb_build_object('condition', case when c.condition = 'any' then wx ->> 'condition' else c.condition end,
                                           'temp', public._safe_num(wx ->> 'temp')),
             'reward', jsonb_build_object(
                'bonus_stamps', c.bonus_stamps, 'min_coffees', c.min_coffees, 'bonus_repeat', c.bonus_repeat,
                'discount_percent', c.discount_percent, 'discount_label', c.discount_label,
                'discount_label_en', c.discount_label_en, 'discount_scope', c.discount_scope,
                'free_coffees', c.free_coffees,
                'notify_only', (c.bonus_stamps = 0 and c.discount_percent = 0 and c.free_coffees = 0)))
           order by c.priority desc, c.created_at)
      from public.micro_campaigns c
     where public._micro_is_live(c, wx)), '[]'::jsonb);
end $$;

-- Kampanya bildirimi: Türkçe / İngilizce gruplar (İngilizce metin varsa), Serenity bildirim hattı.
create or replace function public._micro_push(c public.micro_campaigns, p_day date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_tr uuid[]; v_en uuid[]; v_has_en boolean := coalesce(btrim(c.push_title_en), '') <> ''; v_res jsonb := '{}'::jsonb; v_id uuid;
begin
  select coalesce(array_agg(p.id) filter (where not v_has_en or coalesce(p.preferred_lang, 'tr') <> 'en'), '{}'),
         coalesce(array_agg(p.id) filter (where v_has_en and p.preferred_lang = 'en'), '{}')
    into v_tr, v_en
    from public.profiles p
   where p.role = 'customer' and p.is_active and p.marketing_consent_at is not null
     and coalesce((p.notification_prefs ->> 'campaign')::boolean, true);
  if cardinality(v_tr) > 0 then
    v_id := public._smart_notify(v_tr, 'campaign', c.push_title, coalesce(c.push_body, c.subtitle, c.title), '/scan');
    v_res := v_res || jsonb_build_object('tr', jsonb_build_object('users', cardinality(v_tr), 'notification_id', v_id));
  end if;
  if cardinality(v_en) > 0 then
    v_id := public._smart_notify(v_en, 'campaign', c.push_title_en, coalesce(c.push_body_en, c.push_body, c.subtitle_en, c.title), '/scan');
    v_res := v_res || jsonb_build_object('en', jsonb_build_object('users', cardinality(v_en), 'notification_id', v_id));
  end if;
  update public.micro_campaign_activations set pushed_at = now(), push_result = v_res
   where campaign_id = c.id and local_day = p_day;
  return v_res;
end $$;

-- Değerlendirme (weather-sync her çekimden sonra çağırır): bugün ilk kez koşulu sağlanan
-- kampanyaları sabitler ve bildirimi açık olanlar için bildirim kuyruğa alır.
create or replace function public.micro_campaign_evaluate()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare wx jsonb := public._weather_now(); c public.micro_campaigns; v_day date; v_new jsonb := '[]'::jsonb; v_ins int; v_push jsonb;
begin
  if not public._mod_on('smart.weather') then return '[]'::jsonb; end if;
  for c in select * from public.micro_campaigns where is_active loop
    if not public._micro_window_ok(c) or not public._micro_weather_ok(c, wx) then continue; end if;
    v_day := public._micro_window_day(c);
    insert into public.micro_campaign_activations (campaign_id, local_day, weather)
    values (c.id, v_day, wx) on conflict (campaign_id, local_day) do nothing;
    get diagnostics v_ins = row_count;
    if v_ins > 0 then
      v_push := null;
      if c.push_enabled and coalesce(btrim(c.push_title), '') <> '' then
        begin
          v_push := public._micro_push(c, v_day);
        exception when others then
          v_push := jsonb_build_object('error', sqlerrm);
        end;
      end if;
      v_new := v_new || jsonb_build_array(jsonb_build_object('id', c.id, 'local_day', v_day, 'title', c.title, 'push', v_push));
    end if;
  end loop;
  return v_new;
end $$;

-- QR okutması → kampanya kazanımı. BEFORE UPDATE (used_at null → dolu, used_action 'stamp').
-- ⚠️ HER HATA YUTULUR: okutma asla bu yüzden başarısız olmaz.
create or replace function public._micro_campaign_on_scan()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  wx jsonb; c public.micro_campaigns; v_found boolean := false; v_count int; v_day date; v_used int;
  v_bonus int := 0; v_disc int := 0; v_freeg int := 0; v_fmax int; v_promo jsonb; v_label text;
  v_before int; v_after int;
begin
  if new.used_by is null or new.used_action is distinct from 'stamp' then return new; end if;
  if not public._mod_on('smart.weather') then return new; end if;
  begin
    wx := public._weather_now();
    v_count := greatest(1, coalesce(new.stamps, 1));
    for c in select * from public.micro_campaigns where is_active
              order by priority desc, (free_coffees * 30 + bonus_stamps * 10 + discount_percent) desc, created_at loop
      if not public._micro_is_live(c, wx) then continue; end if;
      v_day := public._micro_window_day(c);
      select count(*) into v_used from public.micro_campaign_awards
       where campaign_id = c.id and user_id = new.used_by and local_day = v_day;
      if v_used >= c.per_user_daily_limit then continue; end if;
      if c.daily_cap is not null and (select count(*) from public.micro_campaign_awards
                                        where campaign_id = c.id and local_day = v_day) >= c.daily_cap then
        continue;
      end if;
      v_bonus := case when c.bonus_stamps = 0 or v_count < c.min_coffees then 0
                      when c.bonus_repeat then least(5, c.bonus_stamps * (v_count / c.min_coffees))
                      else c.bonus_stamps end;
      v_disc := c.discount_percent;
      v_freeg := case when c.free_coffees = 0 or v_count < c.min_coffees then 0
                      when c.bonus_repeat then least(3, c.free_coffees * (v_count / c.min_coffees))
                      else c.free_coffees end;
      if v_freeg > 0 then
        v_fmax := greatest(0, least(1000, coalesce(public._safe_num(public.setting('smart.weather') ->> 'free_coffee_daily_max')::int, 30)));
        if (select coalesce(sum(free_coffees), 0) from public.micro_campaign_awards where local_day = v_day) + v_freeg > v_fmax then
          v_freeg := 0;
        end if;
      end if;
      if v_bonus = 0 and v_disc = 0 and v_freeg = 0 then continue; end if;
      v_found := true;
      exit;
    end loop;
    if not v_found then return new; end if;

    insert into public.micro_campaign_activations (campaign_id, local_day, weather)
    values (c.id, v_day, wx) on conflict do nothing;

    select rewards into v_before from public.loyalty_accounts where user_id = new.used_by;
    if v_bonus > 0 then perform public._smart_grant(new.used_by, 'stamps', v_bonus, 'Fırsat bonusu: ' || c.title); end if;
    if v_freeg > 0 then perform public._smart_grant(new.used_by, 'free_coffee', v_freeg, 'Fırsat hediyesi: ' || c.title); end if;
    select rewards into v_after from public.loyalty_accounts where user_id = new.used_by;

    insert into public.micro_campaign_awards (campaign_id, campaign_title, user_id, token, local_day, coffee_count,
      bonus_stamps, earned_free, free_coffees, discount_percent, discount_label, weather)
    values (c.id, c.title, new.used_by, new.token, v_day, v_count, v_bonus,
      greatest(0, coalesce(v_after, 0) - coalesce(v_before, 0) - v_freeg), v_freeg, v_disc, c.discount_label, wx);

    v_promo := jsonb_build_object('campaign_id', c.id, 'title', c.title, 'title_en', c.title_en,
      'bonus_stamps', v_bonus, 'free_coffees', v_freeg, 'discount_percent', v_disc,
      'discount_label', c.discount_label, 'discount_label_en', c.discount_label_en,
      'discount_scope', c.discount_scope, 'condition', c.condition);
    new.result_promo := v_promo;
    -- Kasa ekranı (realtime used_label) ödülü görür; indirim kasada uygulanır.
    v_label := concat_ws(', ',
      case when v_bonus > 0 then '+' || v_bonus || ' yaprak' end,
      case when v_freeg > 0 then v_freeg || ' ücretsiz kahve' end,
      case when v_disc > 0 then '%' || v_disc || ' indirim' || coalesce(' (' || c.discount_label || ')', '') end);
    new.used_label := left(coalesce(new.used_label, '') || ' · ☔ ' || c.title || ': ' || v_label, 160);
  exception when others then
    raise warning '_micro_campaign_on_scan: %', sqlerrm;
  end;
  return new;
end $$;

drop trigger if exists trg_qr_tokens_micro_campaign on public.qr_tokens;
create trigger trg_qr_tokens_micro_campaign
  before update of used_at on public.qr_tokens
  for each row
  when (old.used_at is null and new.used_at is not null)
  execute function public._micro_campaign_on_scan();

-- Uygulama: bu okutmada kampanya kazanıldı mı? (yalnız okutanın kendisi)
create or replace function public.micro_promo_for_token(p_token text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select q.result_promo || jsonb_build_object('stamps', a.stamps, 'rewards', a.rewards, 'goal', public._stamp_goal())
    from public.qr_tokens q
    join public.loyalty_accounts a on a.user_id = q.used_by
   where q.token = p_token and q.used_by = auth.uid() and q.result_promo is not null
$$;

create or replace function public.weather_panel_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare wx jsonb := public._weather_now();
begin
  if not public.has_panel_perm('settings') then raise exception 'Yetkisiz' using errcode = '42501'; end if;
  return jsonb_build_object(
    'enabled', public._mod_on('smart.weather'),
    'weather', wx,
    'last', (select to_jsonb(s) - 'id' from public.weather_snapshots s order by fetched_at desc limit 1),
    'history', coalesce((select jsonb_agg(jsonb_build_object('at', fetched_at, 'c', consensus) order by fetched_at)
                           from public.weather_snapshots where fetched_at > now() - interval '24 hours'), '[]'::jsonb),
    'live', coalesce((select jsonb_agg(c.id) from public.micro_campaigns c where public._micro_is_live(c, wx)), '[]'::jsonb),
    'stats', coalesce((
      select jsonb_object_agg(g.campaign_id, g.v)
        from (select campaign_id, jsonb_build_object(
                       'today', count(*) filter (where local_day = public.tr_today()),
                       'last30', count(*), 'bonus_stamps', sum(bonus_stamps), 'free_coffees', sum(free_coffees),
                       'users', count(distinct user_id)) as v
                from public.micro_campaign_awards
               where created_at > now() - interval '30 days' and campaign_id is not null
               group by campaign_id) g), '{}'::jsonb),
    'activations', coalesce((
      select jsonb_agg(jsonb_build_object('campaign_id', campaign_id, 'day', local_day,
               'at', activated_at, 'pushed_at', pushed_at, 'push', push_result) order by activated_at desc)
        from (select * from public.micro_campaign_activations order by activated_at desc limit 30) a), '[]'::jsonb));
end $$;

-- Cron: modül açık + yenileme aralığı dolmuş + yakında penceresi olan hava şartlı kampanya
-- (ya da otomatik pilot saatleri) varken weather-sync çağrılır — gereksiz dış istek yok.
create or replace function public.weather_cron_tick()
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_cfg   jsonb := public.setting('smart.weather');
  v_every int := greatest(5, least(60, coalesce(public._safe_num(v_cfg ->> 'refresh_minutes')::int, 10)));
  v_last  timestamptz;
  v_need  boolean;
begin
  if not public._mod_on('smart.weather') then return 'disabled'; end if;
  if (v_cfg -> 'location' ->> 'lat') is null or (v_cfg -> 'location' ->> 'lon') is null then return 'no_location'; end if;
  select max(fetched_at) into v_last from public.weather_snapshots;
  if v_last is not null and v_last > now() - make_interval(mins => v_every) - interval '30 seconds' then return 'fresh'; end if;
  select exists (
    select 1 from public.micro_campaigns c
     where c.is_active and c.condition <> 'any'
       and (public._micro_window_ok(c) or public._micro_window_ok(c, now() + interval '60 minutes'))
  ) into v_need;
  if not v_need and coalesce((v_cfg -> 'autopilot' ->> 'enabled')::boolean, false) then
    v_need := public._time_in_window((now() at time zone 'Europe/Istanbul')::time,
                coalesce(public._safe_time(v_cfg -> 'autopilot' ->> 'start_time'), '08:00'::time),
                coalesce(public._safe_time(v_cfg -> 'autopilot' ->> 'end_time'), '20:00'::time));
  end if;
  -- "any" koşullu (happy hour) kampanyalar hava verisi istemez; sabitleme için evaluate yeterli.
  if not v_need then
    perform public.micro_campaign_evaluate();
    return 'idle';
  end if;
  perform public._smart_edge_call('weather-sync', jsonb_build_object('trigger', 'cron'));
  return 'called';
end $$;

-- ---------------------------------------------------------------- OTOMATİK PİLOT
-- smart.weather.autopilot (VARSAYILAN KAPALI): enabled, mode (review|publish), conditions,
-- cold_below, hot_above, start_time/end_time, window_hours, allowed, max_stamps, max_free,
-- free_min_coffees, max_discount, per_day, per_week, push, brief.
create or replace function public.micro_autopilot_check()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  ap      jsonb := coalesce(public.setting('smart.weather') -> 'autopilot', '{}'::jsonb);
  wx      jsonb := public._weather_now();
  lt      timestamp := now() at time zone 'Europe/Istanbul';
  v_conds text[];
  v_temp  numeric;
  v_cond  text;
  v_day_n int;
  v_wk_n  int;
  v_pd    int := greatest(1, least(5, coalesce(public._safe_num(ap ->> 'per_day')::int, 1)));
  v_pw    int := greatest(1, least(21, coalesce(public._safe_num(ap ->> 'per_week')::int, 3)));
begin
  if not public._mod_on('smart.weather') then return jsonb_build_object('go', false, 'reason', 'disabled'); end if;
  if not coalesce((ap ->> 'enabled')::boolean, false) then return jsonb_build_object('go', false, 'reason', 'autopilot_off'); end if;
  if not public._time_in_window(lt::time, coalesce(public._safe_time(ap ->> 'start_time'), '08:00'::time),
           coalesce(public._safe_time(ap ->> 'end_time'), '20:00'::time)) then
    return jsonb_build_object('go', false, 'reason', 'outside_hours');
  end if;
  if wx is null then return jsonb_build_object('go', false, 'reason', 'no_weather'); end if;
  v_conds := array(select jsonb_array_elements_text(case when jsonb_typeof(ap -> 'conditions') = 'array' then ap -> 'conditions'
                    else '["rain","snow","cold","hot"]'::jsonb end));
  v_temp := public._safe_num(wx ->> 'temp');
  v_cond := case
    when 'snow' = any (v_conds) and coalesce((wx ->> 'is_snowing')::boolean, false) then 'snow'
    when 'rain' = any (v_conds) and coalesce((wx ->> 'is_raining')::boolean, false) then 'rain'
    when 'cold' = any (v_conds) and v_temp <= coalesce(public._safe_num(ap ->> 'cold_below'), 8) then 'cold'
    when 'hot'  = any (v_conds) and v_temp >= coalesce(public._safe_num(ap ->> 'hot_above'), 30) then 'hot'
  end;
  if v_cond is null then return jsonb_build_object('go', false, 'reason', 'nothing_notable'); end if;
  if v_cond in ('rain', 'snow') and coalesce(wx ->> 'confidence', 'none') not in ('high', 'medium') then
    return jsonb_build_object('go', false, 'reason', 'low_confidence', 'condition', v_cond);
  end if;
  if v_cond in ('cold', 'hot') and (coalesce(public._safe_num(wx ->> 'sources_ok'), 0) < 2
                                    or coalesce(public._safe_num(wx ->> 'temp_spread'), 99) > 4) then
    return jsonb_build_object('go', false, 'reason', 'low_confidence', 'condition', v_cond);
  end if;
  if exists (select 1 from public.micro_campaigns c where public._micro_is_live(c, wx)) then
    return jsonb_build_object('go', false, 'reason', 'campaign_live', 'condition', v_cond);
  end if;
  select count(*) filter (where auto_day = lt::date), count(*) into v_day_n, v_wk_n
    from public.micro_campaigns where source = 'autopilot' and auto_day > lt::date - 7;
  if v_day_n >= v_pd then return jsonb_build_object('go', false, 'reason', 'daily_limit', 'condition', v_cond); end if;
  if v_wk_n >= v_pw then return jsonb_build_object('go', false, 'reason', 'weekly_limit', 'condition', v_cond); end if;
  return jsonb_build_object(
    'go', true, 'condition', v_cond, 'weather', wx,
    'local_time', to_char(lt, 'HH24:MI'), 'local_day', lt::date, 'isodow', extract(isodow from lt)::int,
    'guardrails', jsonb_build_object(
      'mode', case when ap ->> 'mode' = 'publish' then 'publish' else 'review' end,
      'allowed', case when jsonb_typeof(ap -> 'allowed') = 'array' and jsonb_array_length(ap -> 'allowed') > 0
                      then ap -> 'allowed' else '["stamps","notify"]'::jsonb end,
      'max_stamps', greatest(1, least(5, coalesce(public._safe_num(ap ->> 'max_stamps')::int, 1))),
      'max_free', greatest(1, least(3, coalesce(public._safe_num(ap ->> 'max_free')::int, 1))),
      'free_min_coffees', greatest(1, least(10, coalesce(public._safe_num(ap ->> 'free_min_coffees')::int, 2))),
      'max_discount', greatest(5, least(50, coalesce(public._safe_num(ap ->> 'max_discount')::int, 15))),
      'window_hours', greatest(1, least(6, coalesce(public._safe_num(ap ->> 'window_hours')::int, 3))),
      'push', coalesce((ap ->> 'push')::boolean, true),
      'brief', left(coalesce(ap ->> 'brief', ''), 500),
      'cold_below', coalesce(public._safe_num(ap ->> 'cold_below'), 8),
      'hot_above', coalesce(public._safe_num(ap ->> 'hot_above'), 30)));
end $$;

create or replace function public.micro_autopilot_insert(p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  chk jsonb; g jsonb; lt timestamp := now() at time zone 'Europe/Istanbul';
  v_rt text := coalesce(p ->> 'reward_type', 'notify'); v_allow text[];
  v_start time; v_end time; v_last time;
  v_bonus int := 0; v_freec int := 0; v_disc int := 0; v_minc int; v_push boolean;
  v_title text := left(btrim(coalesce(p ->> 'title', '')), 80);
  v_ptitle text := left(btrim(coalesce(p ->> 'push_title', '')), 60);
  v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('micro_autopilot'));
  chk := public.micro_autopilot_check();
  if not coalesce((chk ->> 'go')::boolean, false) then return null; end if;
  g := chk -> 'guardrails';
  if v_title = '' then return null; end if;
  v_allow := array(select jsonb_array_elements_text(g -> 'allowed'));
  if not v_rt = any (v_allow) then v_rt := v_allow[1]; end if;
  v_minc := greatest(1, least(10, coalesce(public._safe_num(p ->> 'min_coffees')::int, 1)));
  case v_rt
    when 'stamps' then
      v_bonus := greatest(1, least((g ->> 'max_stamps')::int, coalesce(public._safe_num(p ->> 'bonus_stamps')::int, 1)));
    when 'free_coffee' then
      v_freec := greatest(1, least((g ->> 'max_free')::int, coalesce(public._safe_num(p ->> 'free_coffees')::int, 1)));
      v_minc := greatest(v_minc, (g ->> 'free_min_coffees')::int);
    when 'discount' then
      v_disc := greatest(5, least((g ->> 'max_discount')::int, coalesce(public._safe_num(p ->> 'discount_percent')::int, 10)));
    else
      v_rt := 'notify';
  end case;
  v_push := (g ->> 'push')::boolean or v_rt = 'notify';
  if v_push and v_ptitle = '' then
    if v_rt = 'notify' then return null; end if;
    v_push := false;
  end if;
  v_start := (date_trunc('hour', lt) + make_interval(mins => (extract(minute from lt)::int / 15) * 15))::time;
  v_last  := coalesce(public._safe_time(public.setting('smart.weather') -> 'autopilot' ->> 'end_time'), '20:00'::time);
  v_end   := (v_start + make_interval(hours => (g ->> 'window_hours')::int));
  if v_end <= v_start then v_end := '23:59'::time; end if;
  if v_last > v_start and v_end > v_last then v_end := v_last; end if;
  if v_end <= v_start then return null; end if;
  insert into public.micro_campaigns (
    name, title, subtitle, title_en, subtitle_en, is_active, needs_review, source, auto_day, ai_note,
    condition, temp_below, temp_above, days, start_time, end_time, date_from, date_to, latch,
    bonus_stamps, min_coffees, bonus_repeat, free_coffees, discount_percent,
    discount_label, discount_label_en, discount_scope, per_user_daily_limit, daily_cap,
    push_enabled, push_title, push_body, push_title_en, push_body_en, priority)
  values (
    left('🤖 ' || v_title, 80), v_title,
    nullif(left(btrim(coalesce(p ->> 'subtitle', '')), 160), ''),
    nullif(left(btrim(coalesce(p ->> 'title_en', '')), 80), ''),
    nullif(left(btrim(coalesce(p ->> 'subtitle_en', '')), 160), ''),
    g ->> 'mode' = 'publish', g ->> 'mode' <> 'publish', 'autopilot', lt::date,
    nullif(left(btrim(coalesce(p ->> 'ai_note', '')), 400), ''),
    chk ->> 'condition',
    case when chk ->> 'condition' = 'cold' then (g ->> 'cold_below')::numeric end,
    case when chk ->> 'condition' = 'hot' then (g ->> 'hot_above')::numeric end,
    array[(chk ->> 'isodow')::int], v_start, v_end, lt::date, lt::date, true,
    v_bonus, v_minc, false, v_freec, v_disc,
    case when v_disc > 0 then nullif(left(btrim(coalesce(p ->> 'discount_label', '')), 60), '') end,
    case when v_disc > 0 then nullif(left(btrim(coalesce(p ->> 'discount_label_en', '')), 60), '') end,
    'item', 1, case when v_freec > 0 then 30 end,
    v_push, nullif(v_ptitle, ''),
    nullif(left(btrim(coalesce(p ->> 'push_body', '')), 180), ''),
    nullif(left(btrim(coalesce(p ->> 'push_title_en', '')), 60), ''),
    nullif(left(btrim(coalesce(p ->> 'push_body_en', '')), 180), ''),
    10)
  returning id into v_id;
  return v_id;
end $$;


-- =============================================================================
-- 4) MÜŞTERİ KAYBI TAHMİNİ (CHURN) + "SENİ ÖZLEDİK" KAMPANYASI
-- =============================================================================
-- Her gece, düzenli müşterilerin (temel dönemde ≥ N ziyaret günü) risk puanı:
--   düşüş   = 1 − (son pencere ziyaret / temel dönemden beklenen)
--   gecikme = (son ziyaretten beri gün / kişinin tipik ziyaret aralığı − 1) / 2
--   puan    = 100 × (0,5·düşüş + 0,5·gecikme)
-- Kişisel veri AI'a GİTMEZ: kampanya metni smart-ai'de yalnız segment açıklaması + kişi
-- SAYISIYLA yazılır; alıcıları SQL seçer. Gönderim her zaman panelde onayla.

create table if not exists public.churn_scores (
  user_id         uuid primary key references public.profiles (id) on delete cascade,
  score           int not null check (score between 0 and 100),
  level           text not null check (level in ('low', 'medium', 'high')),
  visits_recent   int not null,
  visits_expected numeric not null,
  last_visit_at   timestamptz,
  days_since      int,
  typical_gap     numeric,
  total_visits    int,
  computed_at     timestamptz not null default now()
);
create index if not exists churn_scores_score_idx on public.churn_scores (score desc);
alter table public.churn_scores enable row level security;
drop policy if exists churn_scores_panel_read on public.churn_scores;
create policy churn_scores_panel_read on public.churn_scores for select to authenticated
  using (public.has_panel_perm('analytics'));
revoke all on public.churn_scores from anon, authenticated;
grant select on public.churn_scores to authenticated;

create table if not exists public.churn_runs (
  id          bigint generated always as identity primary key,
  ran_at      timestamptz not null default now(),
  scored      int not null default 0,
  high        int not null default 0,
  medium      int not null default 0,
  suggested   boolean not null default false,
  note        text
);
alter table public.churn_runs enable row level security;
drop policy if exists churn_runs_panel_read on public.churn_runs;
create policy churn_runs_panel_read on public.churn_runs for select to authenticated
  using (public.has_panel_perm('analytics'));
revoke all on public.churn_runs from anon, authenticated;
grant select on public.churn_runs to authenticated;

-- Segment kampanyaları (AI taslak → panel onayı → gönderim; sonuç ölçümü).
create table if not exists public.smart_campaigns (
  id                uuid primary key default gen_random_uuid(),
  name              text not null check (char_length(name) between 1 and 80),
  segment           text not null,
  segment_params    jsonb not null default '{}'::jsonb check (jsonb_typeof(segment_params) = 'object'),
  reward_type       text not null default 'none' check (reward_type in ('none', 'stamps', 'free_coffee', 'discount')),
  reward_amount     int not null default 0 check (reward_amount between 0 and 50),
  reward_valid_days int not null default 7 check (reward_valid_days between 1 and 60),
  variants          jsonb not null default '[]'::jsonb check (jsonb_typeof(variants) = 'array'),
  chosen_variant    text not null default 'A' check (chosen_variant in ('A', 'B')),
  ab_test           boolean not null default false,
  holdout_pct       int not null default 10 check (holdout_pct in (0, 10, 20)),
  measure_days      int not null default 14 check (measure_days between 3 and 60),
  status            text not null default 'draft' check (status in ('draft', 'sending', 'sent', 'cancelled')),
  audience_count    int,
  results           jsonb not null default '{}'::jsonb,
  auto              text,
  goal              text check (goal is null or char_length(goal) <= 600),
  created_by        uuid references auth.users (id) on delete set null,
  sent_by           uuid references auth.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  sent_at           timestamptz
);
create index if not exists smart_campaigns_segment_idx on public.smart_campaigns (segment, created_at desc);
alter table public.smart_campaigns enable row level security;
drop policy if exists smart_campaigns_panel_read on public.smart_campaigns;
create policy smart_campaigns_panel_read on public.smart_campaigns for select to authenticated
  using (public.has_panel_perm('analytics'));
revoke all on public.smart_campaigns from anon, authenticated;
grant select on public.smart_campaigns to authenticated;
drop trigger if exists smart_campaigns_updated on public.smart_campaigns;
create trigger smart_campaigns_updated before update on public.smart_campaigns
  for each row execute function public.set_updated_at();

create table if not exists public.smart_campaign_recipients (
  campaign_id  uuid not null references public.smart_campaigns (id) on delete cascade,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  variant      text not null check (variant in ('A', 'B', 'holdout')),
  rewarded     boolean not null default false,
  coupon_id    uuid references public.user_coupons (id) on delete set null,
  sent_at      timestamptz not null default now(),
  converted_at timestamptz,
  primary key (campaign_id, user_id)
);
create index if not exists smart_campaign_recipients_user_idx on public.smart_campaign_recipients (user_id, sent_at desc);
alter table public.smart_campaign_recipients enable row level security;
drop policy if exists smart_campaign_recipients_panel_read on public.smart_campaign_recipients;
create policy smart_campaign_recipients_panel_read on public.smart_campaign_recipients for select to authenticated
  using (public.has_panel_perm('analytics'));
revoke all on public.smart_campaign_recipients from anon, authenticated;
grant select on public.smart_campaign_recipients to authenticated;

create or replace function public.churn_recompute()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_cfg   jsonb := public.setting('smart.churn');
  v_win   int := greatest(7, least(90, coalesce(public._safe_num(v_cfg ->> 'window_days')::int, 30)));
  v_base  int := greatest(30, least(365, coalesce(public._safe_num(v_cfg ->> 'baseline_days')::int, 90)));
  v_min   int := greatest(2, least(30, coalesce(public._safe_num(v_cfg ->> 'min_baseline_visits')::int, 3)));
  v_thr   int := greatest(30, least(100, coalesce(public._safe_num(v_cfg ->> 'risk_threshold')::int, 60)));
  v_today date := public.tr_today();
  v_n int; v_high int; v_med int;
begin
  if auth.uid() is not null and not public.has_panel_perm('analytics', true) then
    raise exception 'Yetkisiz' using errcode = '42501';
  end if;
  if not public._mod_on('smart.churn') then return jsonb_build_object('skipped', true, 'reason', 'disabled'); end if;

  delete from public.churn_scores where true;
  with days as (
    select v.user_id, v.d from public._visit_days(now() - make_interval(days => v_win + v_base + 1)) v
      join public.profiles p on p.id = v.user_id and p.role = 'customer' and p.is_active
  ), g as (
    select user_id, d, d - lag(d) over (partition by user_id order by d) as gap from days
  ), agg as (
    select user_id,
           count(*) filter (where d > v_today - v_win) as recent,
           count(*) filter (where d <= v_today - v_win) as base_visits,
           count(*) as total, max(d) as last_d,
           coalesce(percentile_cont(0.5) within group (order by gap) filter (where gap is not null), v_win)::numeric as gap
      from g group by user_id
  )
  insert into public.churn_scores (user_id, score, level, visits_recent, visits_expected, last_visit_at, days_since, typical_gap, total_visits)
  select a.user_id, s.score,
         case when s.score >= v_thr then 'high' when s.score >= greatest(20, v_thr - 25) then 'medium' else 'low' end,
         a.recent, round(e.expected, 2), (a.last_d)::timestamp at time zone 'Europe/Istanbul',
         (v_today - a.last_d), round(greatest(a.gap, 1), 1), a.total
    from agg a
    cross join lateral (select a.base_visits::numeric * v_win / v_base as expected) e
    cross join lateral (
      select round(100 * (
               0.5 * greatest(0, least(1, 1 - a.recent / greatest(e.expected, 0.5))) +
               0.5 * greatest(0, least(1, ((v_today - a.last_d)::numeric / greatest(a.gap, 1) - 1) / 2))))::int as score) s
   where a.base_visits >= v_min;
  get diagnostics v_n = row_count;
  select count(*) filter (where level = 'high'), count(*) filter (where level = 'medium') into v_high, v_med from public.churn_scores;
  insert into public.churn_runs (scored, high, medium) values (v_n, v_high, v_med);
  return jsonb_build_object('scored', v_n, 'high', v_high, 'medium', v_med);
end $$;

-- ---------------------------------------------------- segment kataloğu
-- Koordinat ai_campaigns segmentleri (Serenity verisiyle) + "churn_risk" (YALNIZ modül açıkken).
create or replace function public.smart_segment_catalog()
returns jsonb language sql stable security definer set search_path = '' as $$
  select '[
    {"key":"never_scanned","title":"Kayıt olup hiç gelmeyenler",
     "description":"Uygulamaya kayıt olmuş, en az N gündür hesabı olan ama hiç yaprak almamış kullanıcılar.",
     "params":[{"key":"min_days","label":"En az kaç gündür kayıtlı","default":14,"min":1,"max":365}]},
    {"key":"one_visit","title":"Tek kez gelip bir daha gelmeyenler",
     "description":"Yalnızca bir gün yaprak almış ve o ziyaretin üzerinden en az N gün geçmiş kullanıcılar.",
     "params":[{"key":"min_days","label":"İlk ziyaretten bu yana en az (gün)","default":7,"min":1,"max":180}]},
    {"key":"near_reward","title":"Kartı dolmak üzere olanlar",
     "description":"Ücretsiz kahveye en fazla N yaprak kalmış kullanıcılar.",
     "params":[{"key":"stamps_left","label":"En fazla kalan yaprak","default":1,"min":1,"max":5}]},
    {"key":"lapsed","title":"Gelmeyi bırakan müdavimler",
     "description":"Son ziyareti min–max gün önce olan kullanıcılar (ör. 30–60, 60–90, 90–365).",
     "params":[{"key":"min_days","label":"Son ziyaret en az (gün önce)","default":30,"min":7,"max":365},
               {"key":"max_days","label":"Son ziyaret en fazla (gün önce)","default":60,"min":14,"max":730}]},
    {"key":"regulars","title":"Sadık müdavimler",
     "description":"Son 30 günde en az N farklı gün gelen kullanıcılar (teşekkür / sadakat kampanyası).",
     "params":[{"key":"min_visits","label":"Son 30 günde en az ziyaret (gün)","default":4,"min":2,"max":30}]},
    {"key":"all","title":"Tüm kullanıcılar","description":"Kampanya bildirimine izin veren herkes.","params":[]}
  ]'::jsonb
  || case when public._mod_on('smart.churn') then '[
    {"key":"churn_risk","title":"Kaybetme riski olan müdavimler (AI tahmini)",
     "description":"Son 30 günde ziyaret sıklığı kendi alışkanlığına göre belirgin düşen ya da tipik ziyaret aralığını aşan düzenli müşteriler (gecelik risk puanı ≥ N).",
     "params":[{"key":"min_score","label":"En az risk puanı (0–100)","default":60,"min":30,"max":100}]}
  ]'::jsonb else '[]'::jsonb end
$$;

create or replace function public._segment_param(p_segment text, p_params jsonb, p_key text)
returns int language sql stable security definer set search_path = '' as $$
  select greatest((d ->> 'min')::int, least((d ->> 'max')::int,
           coalesce(public._safe_num(p_params ->> p_key)::int, (d ->> 'default')::int)))
    from jsonb_array_elements(public.smart_segment_catalog()) s, jsonb_array_elements(s -> 'params') d
   where s ->> 'key' = p_segment and d ->> 'key' = p_key
$$;

-- Segmentin kişileri: aktif müşteri + kampanya bildirim tercihi açık + pazarlama izni (ticari ileti),
-- son N günde hediyeli kampanya alanlar hariç.
create or replace function public.smart_segment_users(p_segment text, p_params jsonb default '{}'::jsonb)
returns table (user_id uuid) language plpgsql stable security definer set search_path = '' as $$
declare
  v_ex   int := greatest(0, least(90, coalesce(public._safe_num(p_params ->> 'exclude_recent_days')::int, 14)));
  v_card int := public._stamp_goal();
begin
  if p_segment is null or not exists (
       select 1 from jsonb_array_elements(public.smart_segment_catalog()) s where s ->> 'key' = p_segment) then
    raise exception 'Bilinmeyen segment: %', p_segment;
  end if;
  return query
  with base as (
    select p.id, p.created_at, coalesce(a.stamps, 0) as stamps
      from public.profiles p
      left join public.loyalty_accounts a on a.user_id = p.id
     where p.role = 'customer' and p.is_active and p.marketing_consent_at is not null
       and coalesce((p.notification_prefs ->> 'campaign')::boolean, true)
       and not exists (
         select 1 from public.smart_campaign_recipients r join public.smart_campaigns c on c.id = r.campaign_id
          where r.user_id = p.id and c.reward_type <> 'none' and r.variant <> 'holdout'
            and r.sent_at > now() - make_interval(days => v_ex))
  ), visits as (
    select e.user_id,
           count(distinct (e.created_at at time zone 'Europe/Istanbul')::date) as days,
           count(distinct (e.created_at at time zone 'Europe/Istanbul')::date) filter (where e.created_at > now() - interval '30 days') as days_30,
           max(e.created_at) as last_at
      from public.loyalty_events e where e.kind = 'purchase' group by e.user_id
  )
  select b.id from base b left join visits v on v.user_id = b.id
   where case p_segment
     when 'never_scanned' then v.user_id is null
          and b.created_at < now() - make_interval(days => public._segment_param(p_segment, p_params, 'min_days'))
     when 'one_visit' then v.days = 1
          and v.last_at < now() - make_interval(days => public._segment_param(p_segment, p_params, 'min_days'))
     when 'near_reward' then b.stamps > 0 and b.stamps < v_card
          and b.stamps >= v_card - public._segment_param(p_segment, p_params, 'stamps_left')
     when 'lapsed' then v.last_at < now() - make_interval(days => public._segment_param(p_segment, p_params, 'min_days'))
          and v.last_at >= now() - make_interval(days => greatest(public._segment_param(p_segment, p_params, 'max_days'),
                public._segment_param(p_segment, p_params, 'min_days') + 1))
     when 'regulars' then coalesce(v.days_30, 0) >= public._segment_param(p_segment, p_params, 'min_visits')
     when 'churn_risk' then exists (select 1 from public.churn_scores cs where cs.user_id = b.id
          and cs.score >= public._segment_param(p_segment, p_params, 'min_score'))
     when 'all' then true
     else false
   end;
end $$;

create or replace function public.smart_segment_count(p_segment text, p_params jsonb default '{}'::jsonb)
returns int language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.has_panel_perm('analytics') then raise exception 'Yetkisiz' using errcode = '42501'; end if;
  return (select count(*) from public.smart_segment_users(p_segment, coalesce(p_params, '{}'::jsonb)));
end $$;

-- Taslağı güncelle (yalnız 'draft'). p: alanlar (campaign_id zorunlu).
create or replace function public.smart_campaign_update(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid := public._safe_uuid(p ->> 'campaign_id'); v_rt text := coalesce(p ->> 'reward_type', 'none'); v_amt int;
  v_row public.smart_campaigns; v_vars jsonb;
begin
  perform public._need('analytics', true);
  if v_rt not in ('none', 'stamps', 'free_coffee', 'discount') then raise exception 'Geçersiz hediye'; end if;
  v_amt := coalesce(public._safe_num(p ->> 'reward_amount')::int, 0);
  v_amt := case v_rt when 'stamps' then greatest(1, least(5, v_amt)) when 'free_coffee' then greatest(1, least(3, v_amt))
                     when 'discount' then greatest(5, least(50, v_amt)) else 0 end;
  if not exists (select 1 from jsonb_array_elements(public.smart_segment_catalog()) s where s ->> 'key' = p ->> 'segment') then
    raise exception 'Bilinmeyen segment';
  end if;
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('key', v ->> 'key', 'angle', left(v ->> 'angle', 60),
           'title', left(coalesce(v ->> 'title', ''), 60), 'message', left(coalesce(v ->> 'message', ''), 180)))), '[]'::jsonb)
    into v_vars from jsonb_array_elements(coalesce(p -> 'variants', '[]'::jsonb)) v where v ->> 'key' in ('A', 'B');
  update public.smart_campaigns set
    name = left(coalesce(nullif(btrim(p ->> 'name'), ''), name), 80),
    segment = p ->> 'segment',
    segment_params = coalesce(p -> 'segment_params', '{}'::jsonb),
    reward_type = v_rt, reward_amount = v_amt,
    reward_valid_days = greatest(1, least(60, coalesce(public._safe_num(p ->> 'reward_valid_days')::int, 7))),
    variants = v_vars,
    chosen_variant = case when p ->> 'chosen_variant' = 'B' then 'B' else 'A' end,
    ab_test = coalesce((p ->> 'ab_test')::boolean, false),
    holdout_pct = case when public._safe_num(p ->> 'holdout_pct')::int in (0, 10, 20) then public._safe_num(p ->> 'holdout_pct')::int else 10 end,
    measure_days = greatest(3, least(60, coalesce(public._safe_num(p ->> 'measure_days')::int, 14))),
    audience_count = (select count(*) from public.smart_segment_users(p ->> 'segment', coalesce(p -> 'segment_params', '{}'::jsonb)))
  where id = v_id and status = 'draft'
  returning * into v_row;
  if v_row.id is null then raise exception 'Taslak bulunamadı ya da gönderilmiş'; end if;
  return to_jsonb(v_row);
end $$;

-- Kendine test bildirimi (hediyesiz).
create or replace function public.smart_campaign_test_send(p_id uuid, p_variant text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.smart_campaigns; v jsonb; v_uid uuid := auth.uid(); v_nid uuid;
begin
  perform public._need('analytics', true);
  if not public._rate_ok(v_uid, 'smart_test', 10, interval '10 minutes') then raise exception '10 dakikada en fazla 10 test'; end if;
  select * into c from public.smart_campaigns where id = p_id;
  if not found then raise exception 'Kampanya bulunamadı'; end if;
  select x into v from jsonb_array_elements(c.variants) x where x ->> 'key' = p_variant limit 1;
  if v is null or coalesce(v ->> 'title', '') = '' then raise exception 'Metin boş'; end if;
  v_nid := public._smart_notify(array[v_uid], 'system', '[TEST] ' || (v ->> 'title'), v ->> 'message', '/notifications');
  return jsonb_build_object('notification_id', v_nid,
    'push', jsonb_build_object('sent', (select count(*) from public.push_tokens t where t.user_id = v_uid and t.is_active)));
end $$;

-- Gönderim: kitle yeniden hesaplanır; varyant/kontrol grubu atanır; hediye + bildirim tek işlemde.
create or replace function public.smart_campaign_send(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.smart_campaigns; v jsonb; v_users uuid[]; v_hold int := 0; v_n int := 0; r record; v_coupon uuid;
  v_desc text;
begin
  if auth.uid() is not null then perform public._need('analytics', true); end if;
  select * into c from public.smart_campaigns where id = p_id for update;
  if not found or c.status <> 'draft' then raise exception 'Kampanya gönderilebilir durumda değil'; end if;
  if exists (select 1 from jsonb_array_elements(c.variants) x
              where (c.ab_test or x ->> 'key' = c.chosen_variant)
                and (coalesce(btrim(x ->> 'title'), '') = '' or coalesce(btrim(x ->> 'message'), '') = '')) then
    raise exception 'Bildirim metni eksik';
  end if;
  update public.smart_campaigns set status = 'sending' where id = p_id;

  insert into public.smart_campaign_recipients (campaign_id, user_id, variant)
  select p_id, u.user_id,
         case when (abs(hashtext(p_id::text || u.user_id::text)) % 100) < c.holdout_pct then 'holdout'
              when c.ab_test then (case when random() < 0.5 then 'A' else 'B' end)
              else c.chosen_variant end
    from public.smart_segment_users(c.segment, c.segment_params) u
  on conflict do nothing;

  v_desc := case c.segment when 'churn_risk' then 'Seni özledik hediyesi' else 'Kampanya hediyesi: ' || c.name end;
  for r in select user_id from public.smart_campaign_recipients where campaign_id = p_id and variant <> 'holdout' loop
    begin
      v_coupon := public._smart_grant(r.user_id, c.reward_type, c.reward_amount, v_desc, c.reward_valid_days);
      update public.smart_campaign_recipients set rewarded = c.reward_type <> 'none', coupon_id = v_coupon
       where campaign_id = p_id and user_id = r.user_id;
    exception when others then
      raise warning 'smart_campaign_send reward %: %', r.user_id, sqlerrm;
    end;
  end loop;

  for v in select x from jsonb_array_elements(c.variants) x where x ->> 'key' in ('A', 'B') loop
    select array_agg(user_id) into v_users from public.smart_campaign_recipients
     where campaign_id = p_id and variant = v ->> 'key';
    if v_users is not null then
      perform public._smart_notify(v_users, 'campaign', v ->> 'title', v ->> 'message',
        case when c.reward_type = 'discount' then '/rewards' else '/card' end);
      v_n := v_n + cardinality(v_users);
    end if;
  end loop;
  select count(*) into v_hold from public.smart_campaign_recipients where campaign_id = p_id and variant = 'holdout';
  update public.smart_campaigns set status = 'sent', sent_at = now(), sent_by = auth.uid(), audience_count = v_n + v_hold
   where id = p_id;
  return jsonb_build_object('ok', true, 'audience', v_n, 'holdout', v_hold);
end $$;

-- Sonuç ölçümü: gönderimden sonraki measure_days içinde ziyaret = dönüşüm.
create or replace function public.smart_campaign_refresh_results()
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.smart_campaign_recipients r set converted_at = (
           select min(e.created_at) from public.loyalty_events e
            where e.user_id = r.user_id and e.kind = 'purchase' and e.created_at > r.sent_at
              and e.created_at <= r.sent_at + make_interval(days => c.measure_days))
    from public.smart_campaigns c
   where c.id = r.campaign_id and r.converted_at is null and c.status = 'sent'
     and r.sent_at > now() - make_interval(days => c.measure_days + 2);
  update public.smart_campaigns c set results = jsonb_build_object('updated_at', now(), 'variants', (
           select coalesce(jsonb_object_agg(x.variant, jsonb_build_object('recipients', x.n, 'converted', x.cv)), '{}'::jsonb)
             from (select variant, count(*) n, count(converted_at) cv from public.smart_campaign_recipients
                    where campaign_id = c.id group by variant) x))
   where c.status = 'sent' and c.sent_at > now() - make_interval(days => c.measure_days + 3);
end $$;

-- Gece işi: puanla; otomatik öneri açıksa ve yeterli riskli müşteri varsa AI'a taslak yazdırır.
create or replace function public.churn_nightly()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_cfg jsonb := public.setting('smart.churn'); v_res jsonb; v_cnt int;
  v_thr int := greatest(30, least(100, coalesce(public._safe_num(v_cfg ->> 'risk_threshold')::int, 60)));
begin
  if not public._mod_on('smart.churn') then return jsonb_build_object('skipped', true); end if;
  v_res := public.churn_recompute();
  if coalesce((v_cfg ->> 'auto_suggest')::boolean, true) then
    select count(*) into v_cnt from public.smart_segment_users('churn_risk', jsonb_build_object('min_score', v_thr));
    if v_cnt >= greatest(1, coalesce(public._safe_num(v_cfg ->> 'suggest_min_users')::int, 5))
       and not exists (select 1 from public.smart_campaigns where segment = 'churn_risk' and status <> 'cancelled'
            and created_at > now() - make_interval(days => greatest(1, least(90, coalesce(public._safe_num(v_cfg ->> 'cooldown_days')::int, 21)))))
    then
      perform public._smart_edge_call('smart-ai', jsonb_build_object(
        'action', 'campaign_draft', 'auto', 'churn', 'name', 'Seni özledik — otomatik öneri',
        'segment', 'churn_risk', 'segment_params', jsonb_build_object('min_score', v_thr),
        'reward_type', coalesce(v_cfg ->> 'reward_type', 'discount'),
        'reward_amount', coalesce(public._safe_num(v_cfg ->> 'reward_amount')::int, 20),
        'reward_valid_days', coalesce(public._safe_num(v_cfg ->> 'reward_valid_days')::int, 10),
        'goal', 'Ziyaret sıklığı düşen müdavimlere "Seni özledik" mesajı: sıcak, kısa, hediyeyi öne çıkar.'));
      update public.churn_runs set suggested = true, note = v_cnt || ' kişi için taslak istendi'
       where id = (select max(id) from public.churn_runs);
      v_res := v_res || jsonb_build_object('suggested', v_cnt);
    end if;
  end if;
  return v_res;
end $$;

create or replace function public.churn_overview(p_limit int default 100)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_panel_perm('analytics') then raise exception 'Yetkisiz' using errcode = '42501'; end if;
  return jsonb_build_object(
    'enabled', public._mod_on('smart.churn'),
    'last_run', (select to_jsonb(r) from public.churn_runs r order by ran_at desc limit 1),
    'runs', coalesce((select jsonb_agg(jsonb_build_object('at', ran_at, 'high', high, 'medium', medium, 'scored', scored) order by ran_at)
                        from (select * from public.churn_runs order by ran_at desc limit 30) r), '[]'::jsonb),
    'counts', (select jsonb_build_object('high', count(*) filter (where level = 'high'), 'medium', count(*) filter (where level = 'medium'),
                 'low', count(*) filter (where level = 'low'), 'total', count(*)) from public.churn_scores),
    'top', coalesce((
      select jsonb_agg(jsonb_build_object(
               'user_id', s.user_id, 'name', public.short_name(p.first_name, p.last_name),
               'score', s.score, 'level', s.level, 'recent', s.visits_recent, 'expected', s.visits_expected,
               'days_since', s.days_since, 'typical_gap', s.typical_gap, 'total', s.total_visits,
               'total_coffees', coalesce(a.total_coffee, 0),
               'campaign_ok', coalesce((p.notification_prefs ->> 'campaign')::boolean, true) and p.marketing_consent_at is not null)
             order by s.score desc, s.days_since desc)
        from (select * from public.churn_scores order by score desc, days_since desc limit greatest(1, least(500, coalesce(p_limit, 100)))) s
        join public.profiles p on p.id = s.user_id
        left join public.loyalty_accounts a on a.user_id = s.user_id), '[]'::jsonb),
    'campaigns', coalesce((
      select jsonb_agg(to_jsonb(c) order by c.created_at desc)
        from (select id, name, status, audience_count, reward_type, reward_amount, reward_valid_days,
                     created_at, sent_at, results, created_by
                from public.smart_campaigns where segment = 'churn_risk' and status <> 'cancelled'
               order by created_at desc limit 10) c), '[]'::jsonb));
end $$;

-- Uygulama kartı: kullanıcı yakın zamanda "Seni özledik" hediyesi aldıysa ve o günden beri
-- gelmediyse (indirimde: kupon kullanılmamış ve süresi geçmemişse).
create or replace function public._churn_welcome(p_uid uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('campaign_id', c.id, 'reward_type', c.reward_type, 'reward_amount', c.reward_amount,
           'expires_at', coalesce(uc.expires_at, r.sent_at + make_interval(days => c.reward_valid_days)))
    from public.smart_campaign_recipients r
    join public.smart_campaigns c on c.id = r.campaign_id
    left join public.user_coupons uc on uc.id = r.coupon_id and uc.used_at is null and uc.expires_at > now()
   where r.user_id = p_uid and c.segment = 'churn_risk' and r.variant <> 'holdout' and r.rewarded
     and r.sent_at > now() - make_interval(days => c.reward_valid_days)
     and coalesce((public.setting('smart.churn') ->> 'welcome_card')::boolean, true)
     and not exists (select 1 from public.loyalty_events e where e.user_id = p_uid and e.kind = 'purchase' and e.created_at > r.sent_at)
     and (c.reward_type <> 'discount' or uc.id is not null)
   order by r.sent_at desc
   limit 1
$$;


-- =============================================================================
-- 5) OTOMASYON AKIŞLARI — tetikleyiciye bağlı otomatik mesajlar
-- =============================================================================
-- AKIŞ = tetikleyici + sıralı ADIMLAR (gecikme, TR/EN metin + uygulama içi bildirim/push,
-- isteğe bağlı hediye). Tetikleyiciler: welcome · first_visit · near_reward_idle · winback ·
-- unused_free. "Boşta" tetikleyicilerde çapa = son ziyaret + D gün; döngü anahtarı = son ziyaret
-- anı → müşteri gelirse akış biter, sonraki boşlukta yeniden başlar. Hoş geldin / ilk ziyaret
-- akışları yalnız akış AÇILDIKTAN SONRA kaydolan / ilk kez gelenlere işler.
-- Gönderim (automation_tick, 10 dk): adım zamanı geldi + en çok catchup_hours gecikmiş +
-- gönderim saatleri içinde + kişi son min_gap_hours saatte başka otomasyon almadı + kampanya
-- tercihi ve pazarlama izni var. Kontrol grubu (holdout %): gönderilmez, yalnız ölçülür.

create table if not exists public.automation_flows (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (char_length(name) between 1 and 80),
  trigger      text not null check (trigger in ('welcome', 'first_visit', 'near_reward_idle', 'winback', 'unused_free')),
  params       jsonb not null default '{}'::jsonb check (jsonb_typeof(params) = 'object'),
  steps        jsonb not null default '[]'::jsonb check (jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) <= 6),
  is_active    boolean not null default false,
  activated_at timestamptz,
  holdout_pct  int not null default 0 check (holdout_pct between 0 and 30),
  source       text not null default 'manual' check (source in ('manual', 'template', 'ai')),
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
alter table public.automation_flows enable row level security;
drop policy if exists automation_flows_panel_read on public.automation_flows;
create policy automation_flows_panel_read on public.automation_flows for select to authenticated
  using (public.has_panel_perm('settings'));
revoke all on public.automation_flows from anon, authenticated;
grant select on public.automation_flows to authenticated;
drop trigger if exists automation_flows_audit on public.automation_flows;
create trigger automation_flows_audit after insert or update or delete on public.automation_flows
  for each row execute function public.audit_row_change();

create table if not exists public.automation_sends (
  id              bigint generated always as identity primary key,
  flow_id         uuid not null references public.automation_flows (id) on delete cascade,
  step_id         text not null,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  cycle_key       text not null,
  sent_at         timestamptz not null default now(),
  holdout         boolean not null default false,
  lang            text,
  reward_type     text,
  reward_amount   int,
  notification_id uuid,
  converted_at    timestamptz,
  unique (flow_id, step_id, user_id, cycle_key)
);
create index if not exists automation_sends_user_idx on public.automation_sends (user_id, sent_at desc);
create index if not exists automation_sends_flow_idx on public.automation_sends (flow_id, sent_at desc);
alter table public.automation_sends enable row level security;
drop policy if exists automation_sends_panel_read on public.automation_sends;
create policy automation_sends_panel_read on public.automation_sends for select to authenticated
  using (public.has_panel_perm('settings'));
revoke all on public.automation_sends from anon, authenticated;
grant select on public.automation_sends to authenticated;

create or replace function public._automation_norm_steps(p jsonb)
returns jsonb language plpgsql volatile set search_path = '' as $$
declare s jsonb; outj jsonb := '[]'::jsonb; rt text; amt int; i int := 0; prev int := -1; d int;
begin
  if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p) = 0 then raise exception 'En az bir adım gerekli'; end if;
  if jsonb_array_length(p) > 6 then raise exception 'En fazla 6 adım'; end if;
  for s in select value from jsonb_array_elements(p) loop
    i := i + 1;
    d := greatest(0, least(2160, coalesce(public._safe_num(s ->> 'delay_hours')::int, 0)));
    if d <= prev then raise exception '%. adımın zamanı bir öncekinden sonra olmalı', i; end if;
    prev := d;
    if coalesce(btrim(s ->> 'title'), '') = '' or coalesce(btrim(s ->> 'body'), '') = '' then
      raise exception '%. adımın başlığı ve mesajı gerekli', i;
    end if;
    rt := coalesce(nullif(s ->> 'reward_type', ''), 'none');
    if rt not in ('none', 'stamps', 'free_coffee', 'discount') then raise exception 'Geçersiz hediye'; end if;
    amt := coalesce(public._safe_num(s ->> 'reward_amount')::int, 0);
    amt := case rt when 'stamps' then greatest(1, least(5, amt)) when 'free_coffee' then greatest(1, least(2, amt))
                   when 'discount' then greatest(5, least(50, amt)) else 0 end;
    outj := outj || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
      'id', coalesce(nullif(left(s ->> 'id', 40), ''), 's' || i || '-' || substr(md5(random()::text), 1, 6)),
      'delay_hours', d,
      'title', left(btrim(s ->> 'title'), 60),
      'body', left(btrim(s ->> 'body'), 180),
      'title_en', nullif(left(btrim(coalesce(s ->> 'title_en', '')), 60), ''),
      'body_en', nullif(left(btrim(coalesce(s ->> 'body_en', '')), 180), ''),
      'reward_type', rt,
      'reward_amount', case when rt = 'none' then null else amt end,
      'reward_valid_days', case when rt = 'discount' then greatest(1, least(60, coalesce(public._safe_num(s ->> 'reward_valid_days')::int, 7))) end,
      'only_if_no_visit', coalesce((s ->> 'only_if_no_visit')::boolean, false))));
  end loop;
  return outj;
end $$;

create or replace function public._automation_norm_params(p_trigger text, p jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select case p_trigger
    when 'near_reward_idle' then jsonb_build_object(
      'stamps_left', greatest(1, least(5, coalesce(public._safe_num(p ->> 'stamps_left')::int, 1))),
      'idle_days',   greatest(1, least(60, coalesce(public._safe_num(p ->> 'idle_days')::int, 5))))
    when 'winback' then jsonb_build_object(
      'idle_days',  greatest(7, least(365, coalesce(public._safe_num(p ->> 'idle_days')::int, 30))),
      'min_visits', greatest(1, least(50, coalesce(public._safe_num(p ->> 'min_visits')::int, 2))))
    when 'unused_free' then jsonb_build_object(
      'idle_days', greatest(1, least(120, coalesce(public._safe_num(p ->> 'idle_days')::int, 10))))
    else '{}'::jsonb
  end
$$;

create or replace function public.automation_flow_save(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid := public._safe_uuid(p ->> 'id'); v_trg text := p ->> 'trigger';
  v_act boolean := coalesce((p ->> 'is_active')::boolean, false); v_old public.automation_flows; v_row public.automation_flows;
begin
  perform public._need('settings', true);
  if v_trg is null or v_trg not in ('welcome', 'first_visit', 'near_reward_idle', 'winback', 'unused_free') then
    raise exception 'Geçersiz tetikleyici';
  end if;
  if coalesce(btrim(p ->> 'name'), '') = '' then raise exception 'Akış adı gerekli'; end if;
  if v_id is not null then
    select * into v_old from public.automation_flows where id = v_id for update;
    if v_old.id is null then raise exception 'Akış bulunamadı'; end if;
  end if;
  if v_old.id is null then
    insert into public.automation_flows (name, trigger, params, steps, is_active, activated_at, holdout_pct, source, created_by)
    values (left(btrim(p ->> 'name'), 80), v_trg, public._automation_norm_params(v_trg, coalesce(p -> 'params', '{}'::jsonb)),
            public._automation_norm_steps(p -> 'steps'), v_act, case when v_act then now() end,
            greatest(0, least(30, coalesce(public._safe_num(p ->> 'holdout_pct')::int, 0))),
            case when p ->> 'source' in ('template', 'ai') then p ->> 'source' else 'manual' end, auth.uid())
    returning * into v_row;
  else
    update public.automation_flows set
      name = left(btrim(p ->> 'name'), 80), trigger = v_trg,
      params = public._automation_norm_params(v_trg, coalesce(p -> 'params', '{}'::jsonb)),
      steps = public._automation_norm_steps(p -> 'steps'),
      is_active = v_act,
      activated_at = case when v_act and not v_old.is_active then now() when v_act then coalesce(v_old.activated_at, now()) end,
      holdout_pct = greatest(0, least(30, coalesce(public._safe_num(p ->> 'holdout_pct')::int, 0))),
      updated_at = now()
    where id = v_id
    returning * into v_row;
  end if;
  return to_jsonb(v_row);
end $$;

create or replace function public.automation_flow_delete(p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform public._need('settings', true);
  delete from public.automation_flows where id = p_id;
  return found;
end $$;

-- Kişi metnini doldur: {ad} {damga} {kalan} {bedava} {gun}
create or replace function public._automation_render(p_text text, u jsonb)
returns text language sql immutable set search_path = '' as $$
  select replace(replace(replace(replace(replace(coalesce(p_text, ''),
           '{ad}', coalesce(nullif(u ->> 'first_name', ''), case when u ->> 'lang' = 'en' then 'there' else 'dostum' end)),
           '{damga}', coalesce(u ->> 'stamps', '0')),
           '{kalan}', coalesce(u ->> 'stamps_left', '0')),
           '{bedava}', coalesce(u ->> 'free', '0')),
           '{gun}', coalesce(u ->> 'days_since', '0'))
$$;

-- Kişi tablosu (tik başına BİR kez).
create or replace function public._automation_build_users()
returns void language plpgsql security definer set search_path = '' as $$
begin
  drop table if exists pg_temp._auto_users;
  create temp table _auto_users on commit drop as
    select p.id, p.created_at, nullif(btrim(p.first_name), '') as first_name,
           coalesce(a.stamps, 0) as stamps, coalesce(a.rewards, 0) as free,
           case when p.preferred_lang = 'en' then 'en' else 'tr' end as lang,
           (coalesce((p.notification_prefs ->> 'campaign')::boolean, true) and p.marketing_consent_at is not null) as campaign_ok,
           v.first_at, v.last_at, coalesce(v.visits, 0) as visits
      from public.profiles p
      left join public.loyalty_accounts a on a.user_id = p.id
      left join (
        select e.user_id, min(e.created_at) as first_at, max(e.created_at) as last_at,
               count(distinct (e.created_at at time zone 'Europe/Istanbul')::date)::int as visits
          from public.loyalty_events e where e.kind = 'purchase' group by e.user_id
      ) v on v.user_id = p.id
     where p.role = 'customer' and p.is_active;
end $$;

create or replace function public._automation_candidates(f public.automation_flows)
returns table (user_id uuid, cycle_key text, anchor timestamptz, u jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare v_card int := public._stamp_goal(); p jsonb := f.params;
begin
  return query
  select a.id, k.cycle_key, k.anchor,
         jsonb_build_object('first_name', a.first_name, 'stamps', a.stamps, 'stamps_left', v_card - a.stamps,
                            'free', a.free, 'visits', a.visits, 'lang', a.lang,
                            'days_since', case when a.last_at is null then null
                                               else (public.tr_today() - (a.last_at at time zone 'Europe/Istanbul')::date) end,
                            'first_at', a.first_at, 'last_at', a.last_at)
    from pg_temp._auto_users a
    cross join lateral (
      select case f.trigger when 'welcome' then 'once' when 'first_visit' then 'once'
               else coalesce(to_char(a.last_at at time zone 'UTC', 'YYYYMMDDHH24MISS'), 'never') end as cycle_key,
             case f.trigger when 'welcome' then a.created_at when 'first_visit' then a.first_at
               else a.last_at + make_interval(days => coalesce((p ->> 'idle_days')::int, 30)) end as anchor
    ) k
   where k.anchor is not null
     and case f.trigger
       when 'welcome'          then a.created_at >= f.activated_at
       when 'first_visit'      then a.first_at >= f.activated_at
       when 'near_reward_idle' then a.stamps > 0 and v_card - a.stamps between 1 and coalesce((p ->> 'stamps_left')::int, 1)
       when 'winback'          then a.visits >= coalesce((p ->> 'min_visits')::int, 2)
       when 'unused_free'      then a.free > 0
       else false
     end;
end $$;

-- ANA İŞ (cron, 10 dk). Modül kapalıysa ya da aktif akış yoksa anında döner.
create or replace function public.automation_tick()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  cfg    jsonb := public.setting('smart.automations');
  lt     time := (now() at time zone 'Europe/Istanbul')::time;
  v_gap  int := greatest(0, least(168, coalesce(public._safe_num(cfg ->> 'min_gap_hours')::int, 20)));
  v_max  int := greatest(10, least(5000, coalesce(public._safe_num(cfg ->> 'max_per_tick')::int, 500)));
  v_late interval := make_interval(hours => greatest(6, least(168, coalesce(public._safe_num(cfg ->> 'catchup_hours')::int, 48))));
  f public.automation_flows; s jsonb; r record; g record;
  v_sent int := 0; v_hold int := 0; v_desc text; v_nid uuid; v_h int;
begin
  if not public._mod_on('smart.automations') then return jsonb_build_object('skipped', 'disabled'); end if;

  -- Dönüşüm ölçümü: gönderimden sonraki 7 gün içinde ziyaret.
  update public.automation_sends s2 set converted_at = (
           select min(e.created_at) from public.loyalty_events e
            where e.user_id = s2.user_id and e.kind = 'purchase'
              and e.created_at > s2.sent_at and e.created_at <= s2.sent_at + interval '7 days')
   where s2.converted_at is null and s2.sent_at > now() - interval '8 days';

  if not exists (select 1 from public.automation_flows where is_active) then
    return jsonb_build_object('skipped', 'no_active_flow');
  end if;
  if coalesce(public._safe_time(cfg ->> 'send_start'), '10:00'::time) <> coalesce(public._safe_time(cfg ->> 'send_end'), '21:00'::time)
     and not public._time_in_window(lt, coalesce(public._safe_time(cfg ->> 'send_start'), '10:00'::time),
                                    coalesce(public._safe_time(cfg ->> 'send_end'), '21:00'::time)) then
    return jsonb_build_object('skipped', 'quiet_hours');
  end if;

  perform public._automation_build_users();

  for f in select * from public.automation_flows where is_active order by created_at loop
    for s in select value from jsonb_array_elements(f.steps) loop
      exit when v_sent + v_hold >= v_max;
      drop table if exists pg_temp._auto_due;
      create temp table _auto_due on commit drop as
        select c.user_id, c.cycle_key, c.u,
               (abs(hashtext(f.id::text || c.user_id::text)) % 100) < f.holdout_pct as is_holdout
          from public._automation_candidates(f) c
          join pg_temp._auto_users a on a.id = c.user_id
         where now() >= c.anchor + make_interval(hours => (s ->> 'delay_hours')::int)
           and now() <  c.anchor + make_interval(hours => (s ->> 'delay_hours')::int) + v_late
           and a.campaign_ok
           and (not coalesce((s ->> 'only_if_no_visit')::boolean, false)
                or a.last_at is null or a.last_at <= c.anchor
                or (f.trigger = 'first_visit' and (a.last_at at time zone 'Europe/Istanbul')::date
                                                  = (a.first_at at time zone 'Europe/Istanbul')::date))
           and not exists (select 1 from public.automation_sends x
                            where x.flow_id = f.id and x.step_id = s ->> 'id' and x.user_id = c.user_id and x.cycle_key = c.cycle_key)
           and (v_gap = 0 or not exists (select 1 from public.automation_sends y
                            where y.user_id = c.user_id and not y.holdout and y.sent_at > now() - make_interval(hours => v_gap)))
         limit v_max - v_sent - v_hold;

      drop table if exists pg_temp._auto_new;
      create temp table _auto_new on commit drop as
        with ins as (
          insert into public.automation_sends (flow_id, step_id, user_id, cycle_key, holdout, lang, reward_type, reward_amount)
          select f.id, s ->> 'id', d.user_id, d.cycle_key, d.is_holdout, d.u ->> 'lang',
                 case when d.is_holdout then null else s ->> 'reward_type' end,
                 case when d.is_holdout then null else (s ->> 'reward_amount')::int end
            from pg_temp._auto_due d
          on conflict (flow_id, step_id, user_id, cycle_key) do nothing
          returning id, user_id, holdout
        )
        select ins.id, ins.user_id, ins.holdout, d.u from ins join pg_temp._auto_due d on d.user_id = ins.user_id;

      select count(*) filter (where holdout) into v_h from pg_temp._auto_new;
      v_hold := v_hold + coalesce(v_h, 0);

      v_desc := 'Otomasyon: ' || f.name;
      for r in select user_id from pg_temp._auto_new where not holdout loop
        begin
          perform public._smart_grant(r.user_id, s ->> 'reward_type', coalesce((s ->> 'reward_amount')::int, 0), v_desc,
            coalesce((s ->> 'reward_valid_days')::int, 7));
        exception when others then
          raise warning 'automation reward %: %', r.user_id, sqlerrm;
        end;
      end loop;

      for g in
        select m.title, m.body, array_agg(m.user_id) as users, array_agg(m.send_id) as ids
          from (select n.id as send_id, n.user_id,
                       public._automation_render(case when n.u ->> 'lang' = 'en' and s ->> 'title_en' is not null
                                                       then s ->> 'title_en' else s ->> 'title' end, n.u) as title,
                       public._automation_render(case when n.u ->> 'lang' = 'en' and s ->> 'body_en' is not null
                                                       then s ->> 'body_en' else s ->> 'body' end, n.u) as body
                  from pg_temp._auto_new n where not n.holdout) m
         group by m.title, m.body
      loop
        v_nid := public._smart_notify(g.users, 'campaign', g.title, g.body,
          case when s ->> 'reward_type' = 'discount' then '/rewards' else '/card' end);
        update public.automation_sends set notification_id = v_nid where id = any (g.ids);
        v_sent := v_sent + cardinality(g.users);
      end loop;
    end loop;
  end loop;
  return jsonb_build_object('sent', v_sent, 'holdout', v_hold);
end $$;

create or replace function public.automation_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_panel_perm('settings') then raise exception 'Yetkisiz' using errcode = '42501'; end if;
  return jsonb_build_object(
    'enabled', public._mod_on('smart.automations'),
    'flows', coalesce((select jsonb_agg(to_jsonb(f) order by f.created_at) from public.automation_flows f), '[]'::jsonb),
    'stats', coalesce((
      select jsonb_object_agg(x.flow_id, x.v) from (
        select flow_id, jsonb_build_object(
                 'sent', count(*) filter (where not holdout),
                 'sent_30', count(*) filter (where not holdout and sent_at > now() - interval '30 days'),
                 'converted', count(converted_at) filter (where not holdout),
                 'holdout', count(*) filter (where holdout),
                 'holdout_converted', count(converted_at) filter (where holdout),
                 'last_at', max(sent_at),
                 'steps', (select jsonb_object_agg(step_id, jsonb_build_object('sent', n, 'converted', c))
                             from (select step_id, count(*) filter (where not holdout) n, count(converted_at) filter (where not holdout) c
                                     from public.automation_sends z where z.flow_id = s.flow_id group by step_id) q)) as v
          from public.automation_sends s group by flow_id) x), '{}'::jsonb));
end $$;

-- Kitle tahmini — taslak akış için şu an uyan kişi ve son 7 günde her adımı alacak kişi.
create or replace function public.automation_estimate(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare f public.automation_flows; s jsonb; outj jsonb := '[]'::jsonb; v_n int;
begin
  if not public.has_panel_perm('settings') then raise exception 'Yetkisiz' using errcode = '42501'; end if;
  f.id := gen_random_uuid();
  f.trigger := p ->> 'trigger';
  f.params := public._automation_norm_params(f.trigger, coalesce(p -> 'params', '{}'::jsonb));
  f.activated_at := now() - interval '7 days';
  f.steps := coalesce(p -> 'steps', '[]'::jsonb);
  perform public._automation_build_users();
  for s in select value from jsonb_array_elements(f.steps) loop
    select count(*) into v_n from public._automation_candidates(f) c join pg_temp._auto_users a on a.id = c.user_id
     where a.campaign_ok
       and c.anchor + make_interval(hours => coalesce(public._safe_num(s ->> 'delay_hours')::int, 0)) between now() - interval '7 days' and now();
    outj := outj || jsonb_build_array(v_n);
  end loop;
  select count(*) into v_n from public._automation_candidates(f);
  return jsonb_build_object('matching_now', v_n, 'per_step_last7', outj);
end $$;

create or replace function public.automation_test_send(p_step jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); u jsonb; v_t text; v_b text; v_card int := public._stamp_goal();
begin
  perform public._need('settings', true);
  if not public._rate_ok(v_uid, 'automation_test', 10, interval '10 minutes') then raise exception '10 dakikada en fazla 10 test'; end if;
  select jsonb_build_object('first_name', nullif(btrim(p.first_name), ''), 'stamps', coalesce(a.stamps, 0),
           'stamps_left', v_card - coalesce(a.stamps, 0), 'free', coalesce(a.rewards, 0), 'days_since', 5,
           'lang', case when p.preferred_lang = 'en' then 'en' else 'tr' end)
    into u from public.profiles p left join public.loyalty_accounts a on a.user_id = p.id where p.id = v_uid;
  v_t := public._automation_render(case when u ->> 'lang' = 'en' and nullif(p_step ->> 'title_en', '') is not null
                                         then p_step ->> 'title_en' else p_step ->> 'title' end, u);
  v_b := public._automation_render(case when u ->> 'lang' = 'en' and nullif(p_step ->> 'body_en', '') is not null
                                         then p_step ->> 'body_en' else p_step ->> 'body' end, u);
  if coalesce(v_t, '') = '' then raise exception 'Başlık boş'; end if;
  perform public._smart_notify(array[v_uid], 'system', '[TEST] ' || v_t, v_b, '/notifications');
  return jsonb_build_object('title', v_t, 'body', v_b,
    'devices', (select count(*) from public.push_tokens t where t.user_id = v_uid and t.is_active));
end $$;


-- =============================================================================
-- UYGULAMA — anasayfa için TEK RPC. Kapalı modülün anahtarı yanıtta YOKTUR.
-- =============================================================================
create or replace function public.home_smart_feed(p_lang text default 'tr')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_out jsonb := '{}'::jsonb; v_w jsonb;
begin
  if v_uid is null then return v_out; end if;
  if public._mod_on('smart.weather') then
    begin
      v_out := v_out || jsonb_build_object('weather', jsonb_build_object('deals', public._micro_live_deals()));
    exception when others then
      raise warning 'home_smart_feed weather: %', sqlerrm;
    end;
  end if;
  if public._mod_on('smart.churn') then
    begin
      v_w := public._churn_welcome(v_uid);
      if v_w is not null then v_out := v_out || jsonb_build_object('welcome_back', v_w); end if;
    exception when others then
      raise warning 'home_smart_feed churn: %', sqlerrm;
    end;
  end if;
  return v_out;
end $$;


-- =============================================================================
-- ZAMANLAYICILAR (pg_cron) — her iş modül kapalıyken anında döner
-- =============================================================================
create or replace function public.smart_modules_nightly()
returns void language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform public.churn_nightly();
  exception when others then raise warning 'churn_nightly: %', sqlerrm;
  end;
  begin
    perform public.smart_campaign_refresh_results();
  exception when others then raise warning 'smart_campaign_refresh_results: %', sqlerrm;
  end;
  delete from public.weather_snapshots where fetched_at < now() - interval '14 days';
  delete from public.micro_campaign_awards where created_at < now() - interval '400 days';
  delete from public.micro_campaign_activations where activated_at < now() - interval '400 days';
  delete from public.churn_runs where ran_at < now() - interval '180 days';
  delete from public.automation_sends where sent_at < now() - interval '400 days';
  delete from public.content_notification_series where status in ('cancelled', 'done') and updated_at < now() - interval '180 days';
end $$;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') or exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('serenity-content-calendar', '* * * * *', 'select public.content_calendar_tick()');
    perform cron.schedule('serenity-weather', '*/5 * * * *', 'select public.weather_cron_tick()');
    perform cron.schedule('serenity-automation', '*/10 * * * *', 'select public.automation_tick()');
    -- 00:30 UTC = 03:30 TSİ
    perform cron.schedule('serenity-smart-nightly', '30 0 * * *', 'select public.smart_modules_nightly()');
  end if;
end $$;


-- =============================================================================
-- Fonksiyon yetkileri (varsayılan: kimse; yalnız gerekenler açılır)
-- =============================================================================
-- (Varsayılan yetkiler 20261210100700_platform.sql'de: yeni fonksiyonlar anon/authenticated'a kapalı.)
grant execute on all functions in schema public to service_role;

-- Uygulama
grant execute on function
  public.set_preferred_language(text),
  public.home_smart_feed(text),
  public.micro_promo_for_token(text)
to authenticated;

-- Panel (her biri yetkiyi kendisi kontrol eder)
grant execute on function
  public.content_calendar_range(timestamptz, timestamptz),
  public.content_calendar_item_save(jsonb),
  public.content_calendar_item_delete(text, text),
  public.content_calendar_post_schedule(text, timestamptz, timestamptz),
  public.content_calendar_post_unpublish(text),
  public.content_calendar_event_save(jsonb),
  public.content_calendar_event_delete(uuid),
  public.content_calendar_notification_save(jsonb),
  public.content_calendar_notification_cancel(uuid, uuid),
  public.weather_panel_status(),
  public.churn_recompute(),
  public.churn_overview(int),
  public.smart_segment_catalog(),
  public.smart_segment_count(text, jsonb),
  public.smart_campaign_update(jsonb),
  public.smart_campaign_test_send(uuid, text),
  public.smart_campaign_send(uuid),
  public.automation_flow_save(jsonb),
  public.automation_flow_delete(uuid),
  public.automation_overview(),
  public.automation_estimate(jsonb),
  public.automation_test_send(jsonb)
to authenticated;
