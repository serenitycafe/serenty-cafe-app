-- =============================================================================
-- Serenity Cafe — Uygulama Sağlığı (Koordinat app_health* ile birebir)
-- =============================================================================
-- Mobil uygulamanın hata / çökme / donma / performans / istek kayıtları,
-- otomatik uyarılar ve panel (Uygulama Sağlığı) RPC'leri. Koordinat'taki
-- app_health.sql + app_health_panel.sql + app_health_alerts.sql +
-- app_health_export.sql bu tek dosyada, Serenity şemasına uyarlanmış hâlde.
--
-- TABLOLAR (yalnız log; iş verisine YAZILMAZ)
--   app_error_events          ham hata/çökme olayları ............. 7 GÜN
--   app_error_groups          kök nedene göre gruplar (durum, sayaçlar) — 90/180 gün hareketsizlikte silinir
--   app_error_group_installs  grup ↔ etkilenen kurulum (tekil sayım)
--   app_performance_events    performans + işlem sonucu ölçümleri ... 7 GÜN
--   app_health_installs_daily günlük aktif kurulum (crash-free paydası) 7 GÜN
--   app_health_daily_stats    günlük ANONİM özet ...................... 400 GÜN
--   app_health_cleanup_runs   temizlik işi denetim kaydı .............. 90 GÜN
--   app_health_alert_rules / app_health_alerts   otomatik uyarılar (180 gün)
--
-- YAZMA: yalnız app_health_ingest() (anon + authenticated, security definer;
--   istemci: serentycafe-app/src/lib/health/crashLog.js) ve edge function'ların
--   app_health_server_error() kaydı (service_role).
-- OKUMA: panel RPC'leri, has_panel_perm('app_health'). Kullanıcı kimliği yalnız
--   yöneticiye (is_admin) gösterilir; tutarlılık raporu iş tablolarını
--   (qr_tokens, loyalty_events, loyalty_accounts, coffee_gifts, profiles) YALNIZ OKUR.
--
-- ZAMANLANMIŞ İŞLER (pg_cron varsa)
--   app-health-nightly  03:17 TSİ  günlük özet + 7 günlük kayan silme
--   app-health-alerts   10 dk'da   uyarı kuralları + otomatik kaynak haritası
-- Edge function çağrıları (app-health-alert, app-health-symbolicate) pg_net ile,
-- Vault'taki project_url + cron_secret kullanılarak yapılır (dispatch_due_notifications
-- ile aynı kalıp; docs/features/app-health.md).
-- =============================================================================

-- Edge function tetikleyici (pg_net). Vault sırları yoksa sessizce atlanır.
create or replace function public._ah_edge_call(p_fn text, p_body jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_url text; v_secret text;
begin
  begin
    execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'project_url'$q$ into v_url;
    execute $q$select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret'$q$ into v_secret;
  exception when others then
    return;
  end;
  if v_url is null or v_secret is null then
    return;
  end if;
  execute 'select net.http_post(url := $1, headers := $2, body := $3, timeout_milliseconds := 30000)'
    using rtrim(v_url, '/') || '/functions/v1/' || p_fn,
          jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
          coalesce(p_body, '{}'::jsonb);
exception when others then
  raise warning 'app_health edge call % failed: %', p_fn, sqlerrm;
end;
$$;
revoke all on function public._ah_edge_call(text, jsonb) from public, anon, authenticated;

-- =============================================================================
-- 1) TABLOLAR
-- =============================================================================
create table if not exists public.app_error_groups (
  id                  bigserial primary key,
  fingerprint         text not null unique,
  category            text not null,
  kind                text not null,
  severity            text not null default 'error'
                        check (severity in ('critical', 'error', 'warning')),
  title               text not null,
  module              text,
  top_frame           text,
  status              text not null default 'new'
                        check (status in ('new', 'investigating', 'resolved', 'regressed', 'ignored')),
  status_note         text,
  status_changed_at   timestamptz,
  status_changed_by   uuid references auth.users(id) on delete set null,
  resolved_in_version text,
  regressed_at        timestamptz,
  first_seen          timestamptz not null default now(),
  last_seen           timestamptz not null default now(),
  events_total        bigint not null default 0,
  installs_total      int not null default 0,
  platforms           text[] not null default '{}',
  last_app_version    text,
  last_update_id      text,
  symbolicated        jsonb,
  symbolicated_at     timestamptz,
  ai_analysis         jsonb,
  ai_analyzed_at      timestamptz
);
create index if not exists app_error_groups_last_idx on public.app_error_groups (last_seen desc);
create index if not exists app_error_groups_status_idx on public.app_error_groups (status, severity);

create table if not exists public.app_error_events (
  id                  bigserial primary key,
  event_id            uuid not null unique,
  group_id            bigint not null references public.app_error_groups(id) on delete cascade,
  created_at          timestamptz not null default now(),
  occurred_at         timestamptz not null,
  source              text not null default 'client' check (source in ('client', 'native', 'server')),
  user_id             uuid references auth.users(id) on delete cascade,
  install_id          text not null,
  session_id          text,
  category            text not null,
  kind                text not null,
  severity            text not null,
  fatal               boolean not null default false,
  message             text,
  stack               text,
  component_stack     text,
  top_frame           text,
  screen              text,
  module              text,
  op                  text,
  endpoint            text,
  http_status         int,
  request_id          text,
  duration_ms         int,
  breadcrumbs         jsonb not null default '[]'::jsonb,
  native              jsonb,
  consent             boolean not null default false,
  platform            text,
  os_version          text,
  device_brand        text,
  device_manufacturer text,
  device_model        text,
  device_model_id     text,
  device_memory_mb    int,
  is_device           boolean,
  app_version         text,
  build_number        text,
  runtime_version     text,
  update_id           text,
  update_created_at   timestamptz,
  update_channel      text,
  is_embedded_launch  boolean,
  network_type        text,
  locale              text,
  extra               jsonb not null default '{}'::jsonb
);
create index if not exists app_error_events_created_idx on public.app_error_events (created_at desc);
create index if not exists app_error_events_group_idx on public.app_error_events (group_id, created_at desc);
create index if not exists app_error_events_install_idx on public.app_error_events (install_id, created_at desc);
create index if not exists app_error_events_user_idx on public.app_error_events (user_id) where user_id is not null;

create table if not exists public.app_error_group_installs (
  group_id    bigint not null references public.app_error_groups(id) on delete cascade,
  install_id  text not null,
  user_id     uuid references auth.users(id) on delete cascade,
  first_seen  timestamptz not null default now(),
  last_seen   timestamptz not null default now(),
  primary key (group_id, install_id)
);

create table if not exists public.app_performance_events (
  id                bigserial primary key,
  created_at        timestamptz not null default now(),
  occurred_at       timestamptz not null,
  install_id        text not null,
  session_id        text,
  kind              text not null,   -- startup|screen|api|op|game|js_stall|memory|push|native_metric
  name              text not null,
  value_ms          numeric,
  outcome           text,            -- op/game: success|failure|uncertain|rejected …
  code              text,
  data              jsonb not null default '{}'::jsonb,
  platform          text,
  os_version        text,
  device_brand      text,
  device_model      text,
  device_memory_mb  int,
  app_version       text,
  build_number      text,
  update_id         text,
  network_type      text
);
create index if not exists app_perf_created_idx on public.app_performance_events (created_at desc);
create index if not exists app_perf_kind_idx on public.app_performance_events (kind, name, created_at desc);
create index if not exists app_perf_install_idx on public.app_performance_events (install_id, created_at desc);
alter table public.app_error_groups add column if not exists symbolicate_tried_at timestamptz;
alter table public.app_performance_events add column if not exists metric_id uuid;
create unique index if not exists app_perf_metric_id_key on public.app_performance_events (metric_id);

create table if not exists public.app_health_installs_daily (
  day           date not null,
  install_id    text not null,
  app_version   text not null default '',
  platform      text,
  build_number  text,
  update_id     text,
  os_version    text,
  device_brand  text,
  device_model  text,
  sessions      int not null default 0,
  crashed       boolean not null default false,
  fatal_events  int not null default 0,
  error_events  int not null default 0,
  last_seen     timestamptz not null default now(),
  primary key (day, install_id, app_version)
);

create table if not exists public.app_health_daily_stats (
  day               date not null,
  platform          text not null default '',
  app_version       text not null default '',
  active_installs   int not null default 0,
  crashed_installs  int not null default 0,
  sessions          int not null default 0,
  fatal_events      int not null default 0,
  error_events      int not null default 0,
  by_category       jsonb not null default '{}'::jsonb,
  api               jsonb not null default '{}'::jsonb,
  perf              jsonb not null default '{}'::jsonb,
  computed_at       timestamptz not null default now(),
  primary key (day, platform, app_version)
);

create table if not exists public.app_health_cleanup_runs (
  id           bigserial primary key,
  job          text not null,
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  ok           boolean,
  deleted      jsonb not null default '{}'::jsonb,
  error        text
);

-- =============================================================================
-- 2) ERİŞİM — RLS açık; yazma yalnız RPC'lerden, okuma panel izniyle
-- =============================================================================
alter table public.app_error_groups          enable row level security;
alter table public.app_error_events          enable row level security;
alter table public.app_error_group_installs  enable row level security;
alter table public.app_performance_events    enable row level security;
alter table public.app_health_installs_daily enable row level security;
alter table public.app_health_daily_stats    enable row level security;
alter table public.app_health_cleanup_runs   enable row level security;

revoke all on public.app_error_groups, public.app_error_events, public.app_error_group_installs,
  public.app_performance_events, public.app_health_installs_daily, public.app_health_daily_stats,
  public.app_health_cleanup_runs from anon, authenticated;

-- Panel doğrudan tablo okumaz; tüm okuma app_health_panel.sql RPC'lerinden
-- (izin kontrolü + toplama sunucuda). Yine de RLS, yanlışlıkla verilecek bir
-- grant'e karşı ikinci kilit:
drop policy if exists app_error_groups_panel on public.app_error_groups;
create policy app_error_groups_panel on public.app_error_groups
  for select to authenticated using (public.has_panel_perm('app_health', false));

-- =============================================================================
-- 3) YARDIMCILAR
-- =============================================================================
-- Hassas desen maskesi (istemci de maskeler; burası ikinci savunma hattı).
create or replace function public._ah_scrub(p text)
returns text
language sql
immutable
as $$
  select case when p is null then null else
    regexp_replace(
    regexp_replace(
    regexp_replace(
    regexp_replace(
    regexp_replace(
    regexp_replace(
    regexp_replace(p,
      'eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}', '<jwt>', 'g'),
      '(?i)bearer\s+[A-Za-z0-9._~+/=-]+', 'Bearer <token>', 'g'),
      '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '<email>', 'g'),
      '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}', '<uuid>', 'g'),
      '(?i)SRN-[A-Z0-9]{6}', '<kod>', 'g'),
      'SERENITY:QR:[A-Za-z0-9]+', 'SERENITY:QR:<qr>', 'g'),
      '(\+?90[\s-]?)?\m0?5[0-9]{2}[\s-]?[0-9]{3}[\s-]?[0-9]{2}[\s-]?[0-9]{2}\M', '<tel>', 'g')
  end
$$;

-- Gruplama için mesaj normalizasyonu: değişken parçalar sabitlenir.
create or replace function public._ah_norm(p text)
returns text
language sql
immutable
as $$
  select regexp_replace(
         regexp_replace(
         regexp_replace(lower(left(coalesce(p, ''), 240)),
           '<[a-z]+>', '_', 'g'),
           '0x[0-9a-f]+', 'H', 'g'),
           '[0-9]+', 'N', 'g')
$$;

-- jsonb → int güvenli
create or replace function public._ah_int(p jsonb)
returns int
language sql
immutable
as $$
  select case when jsonb_typeof(p) = 'number' and (p::text)::numeric between -2147483648 and 2147483647
              then (p::text)::numeric::int
              when jsonb_typeof(p) = 'string' and (p #>> '{}') ~ '^-?[0-9]{1,9}$'
              then (p #>> '{}')::int end
$$;

create or replace function public._ah_ts(p text)
returns timestamptz
language plpgsql
immutable
as $$
declare v timestamptz;
begin
  begin
    v := p::timestamptz;
  exception when others then
    return null;
  end;
  return v;
end;
$$;

-- Kırpılmış izler (breadcrumbs): dizi, en fazla 50 öğe, her metin maskeli.
create or replace function public._ah_crumbs(p jsonb)
returns jsonb
language sql
immutable
as $$
  select case when jsonb_typeof(p) <> 'array' then '[]'::jsonb else
    coalesce((
      select jsonb_agg(
               jsonb_strip_nulls(jsonb_build_object(
                 't', case when jsonb_typeof(e->'t') = 'number' then e->'t' end,
                 'c', left(e->>'c', 12),
                 'm', left(public._ah_scrub(e->>'m'), 160),
                 'd', case when jsonb_typeof(e->'d') = 'object' and length((e->'d')::text) <= 600
                           then (public._ah_scrub((e->'d')::text))::jsonb end))
               order by ord)
        from (select e, ord from jsonb_array_elements(p) with ordinality as x(e, ord)
               order by ord desc limit 50) s
    ), '[]'::jsonb)
  end
$$;

-- =============================================================================
-- 4) YAZMA — tek giriş noktası
-- =============================================================================
-- p = {
--   ctx:     { install_id, session_id, platform, os_version, device_*, app_version,
--              build_number, runtime_version, update_id, update_created_at,
--              update_channel, is_embedded_launch, network_type, locale, consent },
--   errors:  [ { event_id, occurred_at, source, category, kind, severity, fatal,
--                message, stack, component_stack, top_frame, screen, module, op,
--                endpoint, http_status, request_id, duration_ms, breadcrumbs,
--                native, extra } ],               (≤ 20)
--   metrics: [ { id, kind, name, occurred_at, value_ms, outcome, code, data } ],  (≤ 100)
--   session: { start: bool }                      (günlük aktif kurulum kaydı)
-- }
-- Dönüş: { errors: n, metrics: n }
create or replace function public.app_health_ingest(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c          jsonb := coalesce(p->'ctx', '{}'::jsonb);
  v_uid      uuid := auth.uid();
  v_inst     text := left(nullif(c->>'install_id', ''), 64);
  v_day      date := (now() at time zone 'Europe/Istanbul')::date;
  v_ver      text := coalesce(left(c->>'app_version', 32), '');
  e          jsonb;
  v_err_cap  int;
  v_met_cap  int;
  n_err      int := 0;
  n_met      int := 0;
  v_cat      text;
  v_kind     text;
  v_sev      text;
  v_fatal    boolean;
  v_msg      text;
  v_top      text;
  v_fp       text;
  v_gid      bigint;
  v_eid      uuid;
  v_ts       timestamptz;
  v_ins      int;
begin
  if v_inst is null or jsonb_typeof(p) <> 'object' then
    return jsonb_build_object('errors', 0, 'metrics', 0);
  end if;

  -- EMÜLATÖR / SİMÜLATÖR HİÇ YAZILMAZ (2026-10-17). İstemci (10.4.7+ OTA)
  -- zaten göndermiyor; eski paketler ve yerel release APK'sı için sunucu da
  -- reddeder. Android emülatörü: sdk_gphone*/emulator_*; iOS simülatörü:
  -- model kimliği işlemci mimarisi (arm64 / x86_64).
  if (c->>'is_device') = 'false'
     or coalesce(c->>'device_model', '') ~* '^(sdk_gphone|google_sdk|emulator|android sdk built for|generic|simulator)'
     or coalesce(c->>'device_model_id', '') ~* '(emulator|^generic|^ranchu|^goldfish|^vbox|^(x86_64|arm64|i386)$)' then
    return jsonb_build_object('errors', 0, 'metrics', 0, 'skipped', 'emulator');
  end if;

  -- Kurulum başına saatlik tavanlar.
  select greatest(0, 60 - count(*)) into v_err_cap
    from public.app_error_events
   where install_id = v_inst and created_at > now() - interval '1 hour';
  select greatest(0, 300 - count(*)) into v_met_cap
    from public.app_performance_events
   where install_id = v_inst and created_at > now() - interval '1 hour';

  -- --- Günlük aktif kurulum (crash-free paydası) ---------------------------
  if coalesce((p->'session'->>'start')::boolean, false) then
    insert into public.app_health_installs_daily as d
      (day, install_id, app_version, platform, build_number, update_id, os_version,
       device_brand, device_model, sessions)
    values (v_day, v_inst, v_ver, left(c->>'platform', 16), left(c->>'build_number', 32),
            left(c->>'update_id', 64), left(c->>'os_version', 32),
            left(c->>'device_brand', 64), left(c->>'device_model', 96), 1)
    on conflict (day, install_id, app_version) do update
      set sessions = least(d.sessions + 1, 500),
          update_id = coalesce(excluded.update_id, d.update_id),
          last_seen = now();
  end if;

  -- --- Hatalar --------------------------------------------------------------
  if jsonb_typeof(p->'errors') = 'array' then
    for e in select value from jsonb_array_elements(p->'errors') limit least(20, v_err_cap) loop
      begin
        v_eid := case when (e->>'event_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                      then (e->>'event_id')::uuid else gen_random_uuid() end;
        -- Aynı olay daha önce geldiyse (tekrar gönderim) hiçbir sayaç artmaz.
        if exists (select 1 from public.app_error_events where event_id = v_eid) then
          continue;
        end if;

        v_cat   := lower(left(coalesce(nullif(e->>'category', ''), 'js'), 16));
        v_kind  := lower(left(coalesce(nullif(e->>'kind', ''), 'error'), 32));
        v_fatal := coalesce((e->>'fatal')::boolean, false);
        -- HATA OLMAYAN KAYITLAR YAZILMAZ (2026-10-17) — panel yalnız gerçek
        -- sorunları göstermeli. Yeni istemci bunları zaten göndermiyor; OTA
        -- almamış paketler için sunucu da süzer:
        --   • ağ hatası / zaman aşımı: cihazın bağlantısı (sunucuya hiç gelmemiş)
        --   • HTTP 4xx: yalnız kod/şema kusuru (PGRST1xx/2xx, 42xxx, 22xxx,
        --     23502) kalır; oturum, kullanıcı girdisi, iş kuralı reddi gider
        --   • QR'da beklenen red (süresi dolmuş / başka müşteride kullanılmış)
        if not v_fatal and (
             v_kind in ('network_error', 'timeout')
          or (v_kind = 'http_error' and coalesce(public._ah_int(e->'http_status'), 0) < 500 and (
                coalesce(e->>'endpoint', '') !~ '^(rpc|rest):'
                or coalesce(e->>'message', '') !~ '"code":"(PGRST[12][0-9][0-9]|42[0-9A-Z]{3}|22[0-9A-Z]{3}|23502)"'
                or coalesce(e->>'message', '') ~ '"code":"PGRST116"'))
          or (v_kind = 'issue' and coalesce(e->'extra'->>'serverMessage', '') ~* '(süresi|expired|başka bir müşteri|kullanıldı)')
          or coalesce(e->>'message', '') ~* '^(TypeError: )?(Network request failed|Network request timed out|Aborted|AbortError|Failed to fetch)\.?$'
        ) then
          continue;
        end if;
        -- Android REASON_OTHER ÇÖKME DEĞİL (2026-10-17). Xiaomi/HyperOS
        -- kullanıcı uygulamayı son uygulamalardan kaydırınca "SwipeUpClean"
        -- açıklamasıyla OTHER yazıyor; 10.4.7'nin crash-free oranı tek
        -- cihazın 4 kaydırmasıyla %97,78'e düşmüş, regresyon uyarısı
        -- açılmıştı. 10.4.7 istemcisi bunları ölümcül gönderiyor → sunucu da
        -- süzer: temizleyici/kaydırma hiç yazılmaz, diğer OTHER uyarıdır.
        if v_kind = 'exit_other' then
          if coalesce(e->'native'->>'description', '') ~* '(clean|swipe|kill|stop|remove|recent)' then
            continue;
          end if;
          v_fatal := false;
        end if;
        v_sev   := case
                     when v_kind = 'exit_other' then 'warning'
                     when v_fatal or v_kind in ('native_crash', 'js_fatal', 'unclean_exit', 'anr', 'oom', 'watchdog')
                       then 'critical'
                     when e->>'severity' in ('critical', 'error', 'warning') then e->>'severity'
                     else 'error' end;
        v_msg   := left(public._ah_scrub(e->>'message'), 1000);
        v_top   := left(public._ah_scrub(e->>'top_frame'), 200);
        v_ts    := coalesce(public._ah_ts(e->>'occurred_at'), now());
        if v_ts > now() + interval '1 day' or v_ts < now() - interval '14 days' then
          v_ts := now();
        end if;

        v_fp := md5(v_cat || '|' || v_kind || '|' || public._ah_norm(v_msg) || '|' ||
                    coalesce(public._ah_norm(v_top), ''));

        insert into public.app_error_groups as g
          (fingerprint, category, kind, severity, title, module, top_frame,
           first_seen, last_seen, events_total, platforms, last_app_version, last_update_id)
        values (v_fp, v_cat, v_kind, v_sev, coalesce(left(v_msg, 160), v_kind),
                left(e->>'module', 64), v_top, v_ts, v_ts, 1,
                array_remove(array[left(c->>'platform', 16)], null),
                nullif(v_ver, ''), left(c->>'update_id', 64))
        on conflict (fingerprint) do update
          set events_total     = g.events_total + 1,
              last_seen        = greatest(g.last_seen, excluded.last_seen),
              severity         = case when excluded.severity = 'critical' then 'critical' else g.severity end,
              platforms        = coalesce((select array_agg(distinct x) from unnest(g.platforms || excluded.platforms) x), '{}'),
              last_app_version = coalesce(excluded.last_app_version, g.last_app_version),
              last_update_id   = coalesce(excluded.last_update_id, g.last_update_id),
              -- Çözüldü denmiş hata yeniden geldi → otomatik "tekrar ortaya çıktı".
              status           = case when g.status = 'resolved' then 'regressed' else g.status end,
              regressed_at     = case when g.status = 'resolved' then now() else g.regressed_at end,
              status_changed_at = case when g.status = 'resolved' then now() else g.status_changed_at end
        returning id into v_gid;

        insert into public.app_error_events (
          event_id, group_id, occurred_at, source, user_id, install_id, session_id,
          category, kind, severity, fatal, message, stack, component_stack, top_frame,
          screen, module, op, endpoint, http_status, request_id, duration_ms,
          breadcrumbs, native, consent,
          platform, os_version, device_brand, device_manufacturer, device_model,
          device_model_id, device_memory_mb, is_device, app_version, build_number,
          runtime_version, update_id, update_created_at, update_channel,
          is_embedded_launch, network_type, locale, extra)
        values (
          v_eid, v_gid, v_ts,
          case when e->>'source' in ('client', 'native') then e->>'source' else 'client' end,
          v_uid, v_inst, left(c->>'session_id', 64),
          v_cat, v_kind, v_sev, v_fatal, v_msg,
          left(public._ah_scrub(e->>'stack'), 6000),
          left(public._ah_scrub(e->>'component_stack'), 3000),
          v_top,
          left(e->>'screen', 200), left(e->>'module', 64), left(e->>'op', 64),
          left(public._ah_scrub(e->>'endpoint'), 200),
          public._ah_int(e->'http_status'),
          left(e->>'request_id', 64),
          public._ah_int(e->'duration_ms'),
          public._ah_crumbs(e->'breadcrumbs'),
          case when jsonb_typeof(e->'native') = 'object' and length((e->'native')::text) <= 20000
               then (public._ah_scrub((e->'native')::text))::jsonb end,
          coalesce((c->>'consent')::boolean, false),
          left(c->>'platform', 16), left(c->>'os_version', 32),
          left(c->>'device_brand', 64), left(c->>'device_manufacturer', 64),
          left(c->>'device_model', 96), left(c->>'device_model_id', 64),
          public._ah_int(c->'device_memory_mb'),
          (c->>'is_device')::boolean,
          nullif(v_ver, ''), left(c->>'build_number', 32), left(c->>'runtime_version', 32),
          left(c->>'update_id', 64),
          public._ah_ts(c->>'update_created_at'),
          left(c->>'update_channel', 32),
          (c->>'is_embedded_launch')::boolean,
          left(c->>'network_type', 16), left(c->>'locale', 16),
          case when jsonb_typeof(e->'extra') = 'object' and length((e->'extra')::text) <= 4000
               then (public._ah_scrub((e->'extra')::text))::jsonb else '{}'::jsonb end);
        n_err := n_err + 1;

        -- Etkilenen kurulum (tekil sayım): ilk kez görülen kurulum sayacı artırır.
        insert into public.app_error_group_installs (group_id, install_id, user_id, first_seen, last_seen)
        values (v_gid, v_inst, v_uid, v_ts, v_ts)
        on conflict (group_id, install_id) do nothing;
        get diagnostics v_ins = row_count;
        if v_ins = 1 then
          update public.app_error_groups set installs_total = installs_total + 1 where id = v_gid;
        else
          update public.app_error_group_installs
             set last_seen = greatest(last_seen, v_ts), user_id = coalesce(v_uid, user_id)
           where group_id = v_gid and install_id = v_inst;
        end if;

        -- Günlük kurulum kaydına çökme/hata işareti (olayın günü).
        insert into public.app_health_installs_daily as d
          (day, install_id, app_version, platform, build_number, update_id, os_version,
           device_brand, device_model, sessions, crashed, fatal_events, error_events)
        values ((v_ts at time zone 'Europe/Istanbul')::date, v_inst, v_ver,
                left(c->>'platform', 16), left(c->>'build_number', 32), left(c->>'update_id', 64),
                left(c->>'os_version', 32), left(c->>'device_brand', 64), left(c->>'device_model', 96),
                0, v_sev = 'critical' and v_fatal, case when v_fatal then 1 else 0 end, 1)
        on conflict (day, install_id, app_version) do update
          set crashed      = d.crashed or excluded.crashed,
              fatal_events = d.fatal_events + excluded.fatal_events,
              error_events = d.error_events + 1,
              last_seen    = now();
      exception when others then
        null; -- bozuk tek olay diğerlerini düşürmez; kayıt hattı istemciyi bozmaz
      end;
    end loop;
  end if;

  -- --- Performans / işlem sonuçları ----------------------------------------
  if jsonb_typeof(p->'metrics') = 'array' and v_met_cap > 0 then
    insert into public.app_performance_events (
      metric_id, occurred_at, install_id, session_id, kind, name, value_ms, outcome, code, data,
      platform, os_version, device_brand, device_model, device_memory_mb,
      app_version, build_number, update_id, network_type)
    select
      case when (m->>'id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
           then (m->>'id')::uuid end,
      coalesce(case when public._ah_ts(m->>'occurred_at') between now() - interval '14 days' and now() + interval '1 day'
                    then public._ah_ts(m->>'occurred_at') end, now()),
      v_inst, left(c->>'session_id', 64),
      lower(left(m->>'kind', 16)), left(public._ah_scrub(m->>'name'), 120),
      case when jsonb_typeof(m->'value_ms') = 'number'
           then least(greatest((m->>'value_ms')::numeric, 0), 86400000) end,
      left(m->>'outcome', 24), left(public._ah_scrub(m->>'code'), 80),
      case when jsonb_typeof(m->'data') = 'object' and length((m->'data')::text) <= 3000
           then (public._ah_scrub((m->'data')::text))::jsonb else '{}'::jsonb end,
      left(c->>'platform', 16), left(c->>'os_version', 32), left(c->>'device_brand', 64),
      left(c->>'device_model', 96), public._ah_int(c->'device_memory_mb'),
      nullif(v_ver, ''), left(c->>'build_number', 32), left(c->>'update_id', 64),
      left(c->>'network_type', 16)
    from (select value as m from jsonb_array_elements(p->'metrics') limit least(100, v_met_cap)) s
    where nullif(m->>'kind', '') is not null and nullif(m->>'name', '') is not null
    -- Tekrar gönderim (eski sürümler kimliksiz → null, tekillik yok).
    on conflict (metric_id) do nothing;
    get diagnostics n_met = row_count;
  end if;

  return jsonb_build_object('errors', n_err, 'metrics', n_met);
exception when others then
  return jsonb_build_object('errors', n_err, 'metrics', n_met, 'failed', true);
end;
$$;

revoke all on function public.app_health_ingest(jsonb) from public;
grant execute on function public.app_health_ingest(jsonb) to anon, authenticated, service_role;

-- Sunucu tarafı (edge function) hata kaydı — yalnız service_role.
-- request_id ile istemci olayıyla ilişkilendirilir.
create or replace function public.app_health_server_error(
  p_function text, p_message text, p_stack text default null,
  p_request_id text default null, p_status int default null,
  p_user_id uuid default null, p_extra jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_msg text := left(public._ah_scrub(p_message), 1000);
  v_fp  text := md5('edge|server_error|' || public._ah_norm(v_msg) || '|' || coalesce(p_function, ''));
  v_gid bigint;
begin
  insert into public.app_error_groups as g
    (fingerprint, category, kind, severity, title, module, top_frame, events_total, platforms)
  values (v_fp, 'edge', 'server_error', 'error', coalesce(left(v_msg, 160), 'edge error'),
          'edge:' || left(p_function, 48), left(p_function, 64), 1, '{server}')
  on conflict (fingerprint) do update
    set events_total = g.events_total + 1, last_seen = now(),
        status = case when g.status = 'resolved' then 'regressed' else g.status end,
        regressed_at = case when g.status = 'resolved' then now() else g.regressed_at end
  returning id into v_gid;

  insert into public.app_error_events (event_id, group_id, occurred_at, source, user_id,
    install_id, category, kind, severity, message, stack, module, op, endpoint,
    http_status, request_id, platform, extra)
  values (gen_random_uuid(), v_gid, now(), 'server', p_user_id, 'server',
    'edge', 'server_error', 'error', v_msg, left(public._ah_scrub(p_stack), 6000),
    'edge:' || left(p_function, 48), left(p_function, 64), '/functions/v1/' || left(p_function, 64),
    p_status, left(p_request_id, 64), 'server',
    case when length(coalesce(p_extra, '{}'::jsonb)::text) <= 4000
         then (public._ah_scrub(p_extra::text))::jsonb else '{}'::jsonb end);
exception when others then
  null;
end;
$$;
revoke all on function public.app_health_server_error(text, text, text, text, int, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.app_health_server_error(text, text, text, text, int, uuid, jsonb)
  to service_role;

-- =============================================================================
-- 5) GÜNLÜK ÖZET + 7 GÜNLÜK KAYAN SAKLAMA
-- =============================================================================
-- Bir günün anonim özeti (kurulum/kullanıcı kimliği İÇERMEZ). Ham veri 7 gün
-- tutulduğu için özet, ham veri silinmeden önce (gece) hesaplanır; aynı gün
-- tekrar hesaplanırsa üzerine yazılır (idempotent).
create or replace function public._ah_compute_daily(p_day date)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare v_n int;
begin
  with a as (
    select coalesce(platform, '') platform, app_version,
           count(distinct install_id) active_installs,
           count(distinct install_id) filter (where crashed) crashed_installs,
           sum(sessions) sessions, sum(fatal_events) fatal_events, sum(error_events) error_events
      from public.app_health_installs_daily
     where day = p_day
     group by 1, 2
  ), cat as (
    select coalesce(platform, '') platform, coalesce(app_version, '') app_version,
           jsonb_object_agg(category, n) by_category
      from (select platform, app_version, category, count(*) n
              from public.app_error_events
             where (occurred_at at time zone 'Europe/Istanbul')::date = p_day
             group by 1, 2, 3) x
     group by 1, 2
  ), api as (
    select coalesce(platform, '') platform, coalesce(app_version, '') app_version,
           jsonb_build_object(
             'requests', sum(coalesce((data->>'n')::int, 0)),
             'errors',   sum(coalesce((data->>'err')::int, 0)),
             'timeouts', sum(coalesce((data->>'to')::int, 0))) api
      from public.app_performance_events
     where kind = 'api' and (occurred_at at time zone 'Europe/Istanbul')::date = p_day
     group by 1, 2
  ), perf as (
    select coalesce(platform, '') platform, coalesce(app_version, '') app_version,
           jsonb_build_object(
             'startup_p50', percentile_cont(0.5) within group (order by value_ms),
             'startup_p95', percentile_cont(0.95) within group (order by value_ms),
             'startup_n', count(*)) perf
      from public.app_performance_events
     where kind = 'startup' and name in ('interactive', 'interactive_js')
       and (occurred_at at time zone 'Europe/Istanbul')::date = p_day
     group by 1, 2
  )
  insert into public.app_health_daily_stats as s
    (day, platform, app_version, active_installs, crashed_installs, sessions,
     fatal_events, error_events, by_category, api, perf, computed_at)
  select p_day, a.platform, a.app_version, a.active_installs, a.crashed_installs,
         a.sessions, a.fatal_events, a.error_events,
         coalesce(cat.by_category, '{}'), coalesce(api.api, '{}'), coalesce(perf.perf, '{}'), now()
    from a
    left join cat on cat.platform = a.platform and cat.app_version = a.app_version
    left join api on api.platform = a.platform and api.app_version = a.app_version
    left join perf on perf.platform = a.platform and perf.app_version = a.app_version
  on conflict (day, platform, app_version) do update
    set active_installs = excluded.active_installs, crashed_installs = excluded.crashed_installs,
        sessions = excluded.sessions, fatal_events = excluded.fatal_events,
        error_events = excluded.error_events, by_category = excluded.by_category,
        api = excluded.api, perf = excluded.perf, computed_at = now();
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke all on function public._ah_compute_daily(date) from public, anon, authenticated;

-- Gece işi: dünün (ve bugünün) özeti → ham kayıtların 7 günden eskisini sil.
-- Her çalışma app_health_cleanup_runs'a yazılır; hata da kaydedilir (uyarı
-- kuralı "temizlik 26 saattir başarılı çalışmadı" buna bakar).
create or replace function public.app_health_nightly()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run   bigint;
  v_today date := (now() at time zone 'Europe/Istanbul')::date;
  d_ev int; d_pf int; d_inst int; d_gi int; d_gr int; d_st int; d_al int; d_runs int;
begin
  insert into public.app_health_cleanup_runs (job) values ('nightly') returning id into v_run;
  begin
    perform public._ah_compute_daily(v_today - 1);
    perform public._ah_compute_daily(v_today);

    delete from public.app_error_events where created_at < now() - interval '7 days';
    get diagnostics d_ev = row_count;
    delete from public.app_performance_events where created_at < now() - interval '7 days';
    get diagnostics d_pf = row_count;
    delete from public.app_health_installs_daily where day < v_today - 7;
    get diagnostics d_inst = row_count;
    delete from public.app_error_group_installs where last_seen < now() - interval '90 days';
    get diagnostics d_gi = row_count;
    -- Gruplar ham veri değil (sayaç + durum); uzun süre sessiz kalanlar silinir.
    delete from public.app_error_groups
     where (status in ('resolved', 'ignored') and last_seen < now() - interval '90 days')
        or last_seen < now() - interval '180 days';
    get diagnostics d_gr = row_count;
    delete from public.app_health_daily_stats where day < v_today - 400;
    get diagnostics d_st = row_count;
    d_al := 0;
    if to_regclass('public.app_health_alerts') is not null then
      execute 'delete from public.app_health_alerts where opened_at < now() - interval ''180 days''';
      get diagnostics d_al = row_count;
    end if;
    delete from public.app_health_cleanup_runs where started_at < now() - interval '90 days';
    get diagnostics d_runs = row_count;

    update public.app_health_cleanup_runs
       set finished_at = now(), ok = true,
           deleted = jsonb_build_object('error_events', d_ev, 'performance_events', d_pf,
             'installs_daily', d_inst, 'group_installs', d_gi, 'groups', d_gr,
             'daily_stats', d_st, 'alerts', d_al, 'cleanup_runs', d_runs)
     where id = v_run;
  exception when others then
    update public.app_health_cleanup_runs
       set finished_at = now(), ok = false, error = left(sqlerrm, 500)
     where id = v_run;
  end;
end;
$$;
revoke all on function public.app_health_nightly() from public, anon, authenticated;

-- =============================================================================
-- 6) KAYNAK HARİTALARI — özel kova (scripts/upload-embedded-sourcemap.js yükler,
--    app-health-symbolicate okur)
-- =============================================================================
-- Haritalar sourcesContent'siz (kaynak kod yok). Politika YOK → yalnız
-- service_role (edge function) ve CLI (yönetici) erişir.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sourcemaps', 'sourcemaps', false, 52428800, array['application/json', 'application/octet-stream', 'text/plain'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

-- --- Ortak yardımcılar -------------------------------------------------------
create or replace function public._ah_from(p jsonb)
returns timestamptz language sql immutable as $$
  select coalesce(public._ah_ts(p->>'from'), now() - interval '7 days')
$$;
create or replace function public._ah_to(p jsonb)
returns timestamptz language sql immutable as $$
  select coalesce(public._ah_ts(p->>'to'), now())
$$;

-- Satır filtreye uyuyor mu? (boş filtre = her şey)
create or replace function public._ah_match(p jsonb, platform text, brand text, model text,
  os text, ver text, build text, upd text, module text, category text, severity text)
returns boolean language sql immutable as $$
  select (nullif(p->>'platform', '') is null or platform = p->>'platform')
     and (nullif(p->>'brand', '')    is null or brand = p->>'brand')
     and (nullif(p->>'model', '')    is null or model = p->>'model')
     and (nullif(p->>'os', '')       is null or os = p->>'os')
     and (nullif(p->>'version', '')  is null or ver = p->>'version')
     and (nullif(p->>'build', '')    is null or build = p->>'build')
     and (nullif(p->>'update_id', '') is null or upd = p->>'update_id')
     and (nullif(p->>'module', '')   is null or module = p->>'module')
     and (nullif(p->>'category', '') is null or category = p->>'category')
     and (nullif(p->>'severity', '') is null or severity = p->>'severity')
$$;

-- Gecikme histogramından yüzdelik (kova üst sınırları ms; son kova açık uçlu).
-- İstemci config/health/api.js ile AYNI sınırlar: 100,250,500,1000,2000,5000,10000,∞
create or replace function public._ah_hist_pct(h numeric[], pct numeric)
returns numeric language plpgsql immutable as $$
declare
  bounds numeric[] := array[100, 250, 500, 1000, 2000, 5000, 10000, 20000];
  total numeric := 0; acc numeric := 0; i int;
begin
  if h is null then return null; end if;
  for i in 1..coalesce(array_length(h, 1), 0) loop total := total + coalesce(h[i], 0); end loop;
  if total = 0 then return null; end if;
  for i in 1..array_length(h, 1) loop
    acc := acc + coalesce(h[i], 0);
    if acc >= total * pct then return bounds[least(i, 8)]; end if;
  end loop;
  return bounds[8];
end $$;

-- Histogram dizilerini topla (jsonb dizi → numeric[]).
create or replace function public._ah_hist_sum_state(acc numeric[], h jsonb)
returns numeric[] language plpgsql immutable as $$
declare i int; out numeric[] := coalesce(acc, array[0,0,0,0,0,0,0,0]::numeric[]);
begin
  if jsonb_typeof(h) <> 'array' then return out; end if;
  for i in 0..least(jsonb_array_length(h), 8) - 1 loop
    if jsonb_typeof(h->i) = 'number' then out[i + 1] := out[i + 1] + (h->>i)::numeric; end if;
  end loop;
  return out;
end $$;
drop aggregate if exists public._ah_hist_sum(jsonb);
create aggregate public._ah_hist_sum(jsonb) (sfunc = public._ah_hist_sum_state, stype = numeric[]);

-- Sürüm sıralaması ("10.4.10" > "10.4.9").
create or replace function public._ah_ver_key(v text)
returns int[] language sql immutable as $$
  select coalesce(array(select coalesce(nullif(regexp_replace(x, '[^0-9]', '', 'g'), ''), '0')::int
                          from unnest(string_to_array(coalesce(v, ''), '.')) x), '{}')
$$;

create or replace function public._ah_guard(p_edit boolean default false)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_panel_perm('app_health', p_edit) then
    raise exception 'yetki yok' using errcode = '42501';
  end if;
end $$;

-- Sürüm başına crash-free için asgari örneklem (altında "yetersiz veri").
create or replace function public._ah_min_sample() returns int language sql immutable as $$ select 30 $$;

-- Panel varsayılanı: yalnız GERÇEK SORUNLAR (kritik + hata). Uyarılar yalnız
-- önem filtresi açıkça "warning" seçilince görünür.
create or replace function public._ah_visible(p jsonb, severity text)
returns boolean language sql immutable as $$
  select nullif(p->>'severity', '') is not null or severity <> 'warning'
$$;

-- =============================================================================
-- OTOMATİK TEŞHİS — olay başına "olası neden" maddeleri
-- =============================================================================
-- Kural tabanlı (AI değil): sinyal, yığındaki kütüphane, olay anı bellek
-- durumu, son adımlar, ekranda geçen süre, OTA durumu. Panel sorun sayfası ve
-- dışa aktarma aynı fonksiyonu kullanır. Kesin teşhis DEĞİL — nereye
-- bakılacağını söyler. Dönüş: jsonb dizi [{ k: neden|bağlam|eylem, t: metin }]
create or replace function public._ah_diagnose(e public.app_error_events)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  out    jsonb := '[]'::jsonb;
  nat    jsonb := coalesce(e.native, '{}'::jsonb);
  nx     jsonb := coalesce(e.native->'extra', '{}'::jsonb);
  cx     jsonb := coalesce(e.extra->'ctx', '{}'::jsonb);
  stk    text := coalesce(e.stack, nat->>'stack', '');
  sig    text := coalesce(nat->>'signal', nx->>'signal');
  rss_mb numeric;
  v      numeric;
  last_c jsonb;
  prev_c jsonb;
  n      int;
begin
  rss_mb := round(greatest(coalesce((nx->>'rssKb')::numeric, 0), coalesce((nat->>'memoryKb')::numeric, 0)) / 1024);

  -- --- Ne oldu ------------------------------------------------------------
  if e.kind = 'native_crash' then
    if sig in ('SIGSEGV', 'SIGBUS') then
      out := out || jsonb_build_object('k', 'neden', 't', 'Native kodda geçersiz bellek erişimi (' || sig || '). JS hatası değil; bir native kütüphane (WebView, kamera, bildirim, Hermes) içinde.');
    elsif sig = 'SIGABRT' then
      out := out || jsonb_build_object('k', 'neden', 't', 'Native kod kendini sonlandırdı (SIGABRT) — genelde bir assert / yakalanmamış C++ istisnası.'
        || coalesce(' Abort mesajı: ' || left(nx->>'abortMessage', 200), ''));
    else
      out := out || jsonb_build_object('k', 'neden', 't', 'Native çökme' || coalesce(' (' || sig || ')', '') || '.');
    end if;
    if stk = '' then
      out := out || jsonb_build_object('k', 'eylem', 't', 'Native yığın yok: tombstone okunamadı (Android 12 altı ya da tombstone okuyucusu olmayan eski binary). Yeni binary çöken thread''in yığınını getirir.');
    end if;
  elsif e.kind = 'java_exception' then
    if coalesce(nat->>'exceptionName', '') <> '' then
      out := out || jsonb_build_object('k', 'neden', 't', 'Yakalanmamış Java/Kotlin istisnası: ' || (nat->>'exceptionName')
        || coalesce(' — ' || left(nullif(nat->>'description', 'crash'), 200), ''));
    end if;
    if stk ~* 'OutOfMemoryError' or coalesce(nat->>'exceptionName', '') ~* 'OutOfMemory' then
      out := out || jsonb_build_object('k', 'neden', 't', 'Java heap belleği tükendi (OutOfMemoryError) — büyük bitmap / görsel çözme olası.');
    end if;
    if stk = '' then
      out := out || jsonb_build_object('k', 'eylem', 't', 'Java yığını yok: çökme yakalayıcı raporu eşleşmedi. Yakalayıcının olmadığı eski bir binary ya da yakalayıcıyı devre dışı bırakan başka bir kütüphane olabilir.');
    end if;
  elsif e.kind in ('anr', 'hang', 'watchdog') then
    out := out || jsonb_build_object('k', 'neden', 't', case e.kind
      when 'anr' then 'Ana (UI) thread en az 5 sn yanıt vermedi — Android sistemi "Uygulama yanıt vermiyor" dedi.'
      when 'watchdog' then 'iOS izleyicisi uygulamayı çok uzun yanıt vermediği için sonlandırdı.'
      else 'Ana thread uzun süre bloklandı (iOS hang).' end);
    if stk ~ 'nativePollOnce' then
      out := out || jsonb_build_object('k', 'bağlam', 't', 'Rapor anında ana thread boştaydı (nativePollOnce): blok kısa sürmüş ya da sistem yükü kaynaklı olabilir; tek başına kod hatası göstermeyebilir.');
    elsif stk <> '' then
      out := out || jsonb_build_object('k', 'eylem', 't', 'Yığındaki ilk uygulama çerçevesi (com.serenitycafe, expo., com.facebook.react, com.swmansion, com.reactnativecommunity) ana thread''i bloklayan işi gösterir.');
    end if;
  elsif e.kind in ('oom', 'low_memory') then
    out := out || jsonb_build_object('k', 'neden', 't', 'Sistem belleği yetersiz kaldı; uygulama ' || case when coalesce((nat->>'foreground')::boolean, true) then 'ÖN PLANDA' else 'arka planda' end || ' sonlandırıldı.');
  elsif e.kind = 'js_hang' then
    v := coalesce((e.extra->>'hang_ms')::numeric, e.duration_ms);
    out := out || jsonb_build_object('k', 'neden', 't', 'JS thread ' || coalesce(round(v / 1000.0, 1)::text, '?') || ' sn boyunca hiçbir iş yapamadı: bu sürede dokunuşlar, JS animasyonları ve ağ yanıtlarının işlenmesi durdu. Uzun senkron iş (büyük liste render''ı, JSON işleme, senkron depolama, döngü) olası.');
  elsif e.kind = 'ui_freeze' then
    v := coalesce((e.extra->>'freeze_ms')::numeric, e.duration_ms);
    out := out || jsonb_build_object('k', 'neden', 't', 'Oyunun UI thread''inde tek bir kare ' || coalesce(round(v)::text, '?') || ' ms sürdü (oyuncu ekranı donmuş gördü). WebView çizimi, büyük görsel çözme ya da ana thread''de senkron native iş olası.');
  elsif e.kind = 'cpu_exception' then
    out := out || jsonb_build_object('k', 'neden', 't', 'Android, uygulamayı ' || case when coalesce((nat->>'foreground')::boolean, false) then 'ön planda' else 'arka planda' end || ' aşırı CPU kullandığı için sonlandırdı (' || left(coalesce(nat->>'description', ''), 120) || '). Arka planda çalışmaya devam eden döngü / zamanlayıcı / ses akışı olası.');
  elsif e.kind = 'unclean_exit' then
    out := out || jsonb_build_object('k', 'neden', 't', 'Uygulama ön plandayken kapandı ama native rapor yok (eski binary). Native çökme ya da bellek yetersizliği olası.');
  elsif e.kind = 'http_error' then
    if e.message ~ 'PGRST202' then
      out := out || jsonb_build_object('k', 'neden', 't', 'Sunucuda bu imzayla fonksiyon yok — SQL henüz uygulanmamış ya da istemci daha yeni/eski bir imza çağırıyor.');
    elsif e.message ~ '"code":"42501"' then
      out := out || jsonb_build_object('k', 'neden', 't', 'Yetki reddi (RLS politikası ya da GRANT eksik).');
    elsif e.message ~ '"code":"42703"' then
      out := out || jsonb_build_object('k', 'neden', 't', 'Sorgu, tabloda olmayan bir kolona başvuruyor (şema ile istemci uyumsuz).');
    elsif e.message ~ '"code":"42P01"' then
      out := out || jsonb_build_object('k', 'neden', 't', 'Sorgu, olmayan bir tabloya başvuruyor.');
    elsif e.message ~ '"code":"22' then
      out := out || jsonb_build_object('k', 'neden', 't', 'Sunucu gönderilen değeri kabul etmedi (veri biçimi hatası) — istemcinin gönderdiği parametreyi kontrol edin.');
    elsif coalesce(e.http_status, 0) >= 500 then
      out := out || jsonb_build_object('k', 'neden', 't', 'Sunucu tarafı hata (HTTP ' || e.http_status || ').');
    end if;
    if e.request_id is not null then
      out := out || jsonb_build_object('k', 'eylem', 't', 'Supabase loglarında x-request-id = ' || e.request_id || ' ile sunucu tarafı kaydı bulunabilir.');
    end if;
  elsif e.kind in ('js_fatal', 'js_error', 'render_error', 'unhandled_promise') then
    if e.kind = 'render_error' then
      out := out || jsonb_build_object('k', 'neden', 't', 'Bir bileşen render sırasında hata fırlattı; bileşen yığını hangi ekranda/bileşende olduğunu gösterir.');
    elsif e.fatal then
      out := out || jsonb_build_object('k', 'neden', 't', 'Yakalanmamış JS hatası uygulamayı kapattı.');
    end if;
    if stk ~ '(main\.jsbundle|index\.android\.bundle|address at)' then
      out := out || jsonb_build_object('k', 'eylem', 't', 'Yığın derlenmiş paket satırları içeriyor — dosya/satır için kaynak haritasıyla çözün (otomatik denenir; sonuç "Kaynak konumu" kartında). Harita: scripts/upload-embedded-sourcemap.js.');
    end if;
  end if;

  -- --- Bellek ------------------------------------------------------------
  if rss_mb >= 800 then
    out := out || jsonb_build_object('k', 'bağlam', 't', 'Çökme anında sürecin belleği ~' || rss_mb || ' MB — çok yüksek. Oyun WebView''i / görseller / önbellek kaynaklı bellek baskısı olası.');
  end if;
  if coalesce((cx->>'mem_low')::boolean, false) or coalesce((cx->>'mem_avail_mb')::numeric, 1e9) < 300 then
    out := out || jsonb_build_object('k', 'bağlam', 't', 'Olay anında cihazın boş belleği düşüktü' || coalesce(' (' || (cx->>'mem_avail_mb') || ' MB)', '') || '.');
  end if;
  if (cx->>'mem_used_mb') is not null then
    out := out || jsonb_build_object('k', 'bağlam', 't', 'Uygulamanın son ölçülen bellek kullanımı ' || (cx->>'mem_used_mb') || ' MB' || coalesce(' (' || (cx->>'mem_age_s') || ' sn önce)', '') || '.');
  end if;
  if coalesce(e.device_memory_mb, 99999) < 3500 then
    out := out || jsonb_build_object('k', 'bağlam', 't', 'Düşük RAM''li cihaz (' || e.device_memory_mb || ' MB).');
  end if;

  -- --- Zamanlama ve son adımlar -------------------------------------------
  if (cx->>'up_s') is not null and (cx->>'up_s')::numeric < 15 then
    out := out || jsonb_build_object('k', 'bağlam', 't', 'Uygulama açıldıktan ' || (cx->>'up_s') || ' sn sonra — açılış yükü sırasında.');
  end if;
  if (cx->>'screen_s') is not null and (cx->>'screen_s')::numeric < 3 and e.screen is not null then
    out := out || jsonb_build_object('k', 'bağlam', 't', '"' || e.screen || '" ekranı açıldıktan ' || (cx->>'screen_s') || ' sn sonra — ekranın ilk render / veri yükleme anı.');
  end if;
  n := coalesce(jsonb_array_length(e.breadcrumbs), 0);
  if n > 0 then
    last_c := e.breadcrumbs->(n - 1);
    if last_c->>'c' = 'app' and last_c->>'m' in ('background', 'inactive') then
      out := out || jsonb_build_object('k', 'bağlam', 't', 'Son adım uygulamanın arka plana geçmesi — kapanırken / arka plana alınırken oldu (kamera, ses, animasyon temizliği şüpheli).');
    elsif last_c->>'c' in ('nav', 'tap', 'op', 'event') then
      out := out || jsonb_build_object('k', 'bağlam', 't', 'Hemen öncesindeki adım: ' || coalesce(last_c->>'m', '?')
        || case when n > 1 then coalesce(' (öncesi: ' || ((e.breadcrumbs->(n - 2))->>'m') || ')', '') else '' end || '.');
    end if;
    select count(*) into v from jsonb_array_elements(e.breadcrumbs) b
     where b->>'c' = 'net' and b->>'m' ~ '(ağ hatası|zaman aşımı)';
    if v >= 3 then
      out := out || jsonb_build_object('k', 'bağlam', 't', 'Öncesinde ' || v || ' istek bağlantı nedeniyle düşmüştü (zayıf ağ).');
    end if;
  end if;

  -- --- Süreç / sürüm -------------------------------------------------------
  if (e.extra->>'ran_app') = 'false' then
    out := out || jsonb_build_object('k', 'bağlam', 't', 'Ölen süreç arayüzü hiç açmamış (bildirim / widget ile arka planda başlatılmış).');
  elsif e.source = 'native' and (nat->>'foreground') = 'false' then
    out := out || jsonb_build_object('k', 'bağlam', 't', 'Uygulama arka plandaydı — kullanıcı çökmeyi doğrudan görmedi.');
  end if;
  if e.is_embedded_launch then
    out := out || jsonb_build_object('k', 'bağlam', 't', 'Mağaza paketi çalışıyordu (OTA almamış) — sorun sonraki bir güncellemede düzelmiş olabilir.');
  end if;
  return out;
exception when others then
  return out;
end;
$$;
revoke all on function public._ah_diagnose(public.app_error_events) from public, anon, authenticated;

-- İşlem sonucu "beklenen" mi? (hata değil: sunucu kuralı doğru çalıştı ya da
-- işlem kuyrukta bekliyor, kaybolmadı). Panel yalnız beklenmeyenleri sorun sayar.
create or replace function public._ah_op_expected(p_outcome text, p_code text)
returns boolean language sql immutable as $$
  select case
    when p_outcome = 'success' then false
    when p_outcome in ('skipped', 'queued') then true
    -- Serenity RPC iş kuralı kodları (claim_qr_token, gift_free_coffee,
    -- lookup_member, submit_game_score, spin_wheel) + oturum durumları.
    when p_outcome = 'rejected' then coalesce(p_code, '') in (
      'expired', 'used', 'already_yours', 'invalid', 'invalid_mode', 'rate_limited', 'daily_limit',
      'no_reward', 'coupon_not_found', 'coupon_used', 'coupon_expired', 'disabled', 'not_found', 'own',
      'invalid_game', 'invalid_score', 'cooldown', 'no_prizes', 'network',
      'not_authenticated', 'account_disabled', 'not_configured')
    else false end
$$;

-- =============================================================================
-- GENEL BAKIŞ
-- =============================================================================
create or replace function public.app_health_overview(p jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_from timestamptz := public._ah_from(p);
  v_to   timestamptz := public._ah_to(p);
  d_from date := (v_from at time zone 'Europe/Istanbul')::date;
  d_to   date := (v_to at time zone 'Europe/Istanbul')::date;
  out jsonb;
begin
  perform public._ah_guard();

  with ev as (
    select e.*, g.status as g_status
      from public.app_error_events e join public.app_error_groups g on g.id = e.group_id
     where e.occurred_at between v_from and v_to
       and public._ah_match(p, e.platform, e.device_brand, e.device_model, e.os_version,
             e.app_version, e.build_number, e.update_id, e.module, e.category, e.severity)
       and public._ah_visible(p, e.severity)
  ), inst as (
    select * from public.app_health_installs_daily d
     where d.day between d_from and d_to
       and public._ah_match(p, d.platform, d.device_brand, d.device_model, d.os_version,
             d.app_version, d.build_number, d.update_id, null, null, null)
  ), kpi as (
    select
      (select count(distinct install_id) from inst where sessions > 0) active_installs,
      (select count(distinct install_id) from inst where crashed) crashed_installs,
      (select count(*) from ev) total_errors,
      (select count(*) from ev where fatal) fatal_events,
      (select count(distinct install_id) from ev where source <> 'server') affected_installs,
      (select count(distinct user_id) from ev) affected_users,
      (select count(*) from public.app_error_groups g
        where g.severity = 'critical' and g.status in ('new', 'investigating', 'regressed')
          and g.last_seen between v_from and v_to) active_critical
  ), grp as (
    select g.id, g.title, g.category, g.kind, g.severity, g.status, g.module,
           count(*) events, count(distinct ev.install_id) installs, max(ev.occurred_at) last_seen,
           bool_or(ev.fatal) fatal
      from ev join public.app_error_groups g on g.id = ev.group_id
     group by g.id
  ), days as (
    select gs::date as day from generate_series(d_from, d_to, interval '1 day') gs
  ), trend as (
    select d.day,
           (select count(*) from ev where (ev.occurred_at at time zone 'Europe/Istanbul')::date = d.day) errors,
           (select count(*) from ev where fatal and (ev.occurred_at at time zone 'Europe/Istanbul')::date = d.day) fatal,
           (select count(distinct install_id) from inst where inst.day = d.day and sessions > 0) active,
           (select count(distinct install_id) from inst where inst.day = d.day and crashed) crashed
      from days d
  ), plat as (
    select coalesce(i.platform, '?') platform,
           count(distinct i.install_id) filter (where i.sessions > 0) active,
           count(distinct i.install_id) filter (where i.crashed) crashed,
           (select count(*) from ev where ev.platform = i.platform) events
      from inst i group by i.platform
  ), ver as (
    select i.app_version,
           count(distinct i.install_id) filter (where i.sessions > 0) active,
           count(distinct i.install_id) filter (where i.crashed) crashed,
           (select count(*) from ev where coalesce(ev.app_version, '') = i.app_version) events,
           (select count(*) from ev where fatal and coalesce(ev.app_version, '') = i.app_version) fatal
      from inst i group by i.app_version
  )
  select jsonb_build_object(
    'range', jsonb_build_object('from', v_from, 'to', v_to),
    'kpi', (select jsonb_build_object(
              'active_installs', active_installs,
              'crashed_installs', crashed_installs,
              'crash_free_rate', case when active_installs > 0
                then round(100.0 * (1 - crashed_installs::numeric / active_installs), 2) end,
              'sample_ok', active_installs >= public._ah_min_sample(),
              'total_errors', total_errors, 'fatal_events', fatal_events,
              'affected_installs', affected_installs, 'affected_users', affected_users,
              'active_critical', active_critical) from kpi),
    'trend', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'errors', errors, 'fatal', fatal,
              'active', active, 'crashed', crashed,
              'crash_free', case when active > 0 then round(100.0 * (1 - crashed::numeric / active), 2) end)
              order by day) from trend), '[]'),
    'top_frequent', coalesce((select jsonb_agg(to_jsonb(x) order by x.events desc)
              from (select * from grp order by events desc limit 8) x), '[]'),
    'top_affecting', coalesce((select jsonb_agg(to_jsonb(x) order by x.installs desc)
              from (select * from grp order by installs desc, events desc limit 8) x), '[]'),
    'top_critical', coalesce((select jsonb_agg(to_jsonb(x) order by x.last_seen desc)
              from (select * from grp where severity = 'critical'
                       and status in ('new', 'investigating', 'regressed')
                     order by last_seen desc limit 8) x), '[]'),
    'platforms', coalesce((select jsonb_agg(jsonb_build_object('platform', platform, 'active', active,
              'crashed', crashed, 'events', events,
              'crash_free', case when active > 0 then round(100.0 * (1 - crashed::numeric / active), 2) end,
              'sample_ok', active >= public._ah_min_sample())) from plat), '[]'),
    'versions', coalesce((select jsonb_agg(jsonb_build_object('version', nullif(app_version, ''),
              'active', active, 'crashed', crashed, 'events', events, 'fatal', fatal,
              'crash_free', case when active > 0 then round(100.0 * (1 - crashed::numeric / active), 2) end,
              'sample_ok', active >= public._ah_min_sample())
              order by public._ah_ver_key(app_version) desc) from ver), '[]'),
    'last_cleanup', (select jsonb_build_object('started_at', started_at, 'ok', ok, 'deleted', deleted, 'error', error)
              from public.app_health_cleanup_runs order by id desc limit 1),
    'min_sample', public._ah_min_sample()
  ) into out;
  return out;
end;
$$;

-- =============================================================================
-- SORUN LİSTESİ (gruplar) — arama, filtre, sıralama, sayfalama
-- =============================================================================
create or replace function public.app_health_issues(
  p jsonb default '{}'::jsonb, p_sort text default 'last_seen',
  p_limit int default 25, p_offset int default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_from timestamptz := public._ah_from(p);
  v_to   timestamptz := public._ah_to(p);
  v_lim  int := least(greatest(coalesce(p_limit, 25), 1), 100);
  out jsonb;
begin
  perform public._ah_guard();
  with ev as (
    select e.group_id, e.install_id, e.user_id, e.occurred_at, e.fatal, e.platform, e.app_version
      from public.app_error_events e
     where e.occurred_at between v_from and v_to
       and public._ah_match(p, e.platform, e.device_brand, e.device_model, e.os_version,
             e.app_version, e.build_number, e.update_id, e.module, e.category, e.severity)
       and public._ah_visible(p, e.severity)
  ), agg as (
    select group_id, count(*) events, count(distinct install_id) installs,
           count(distinct user_id) users, max(occurred_at) last_in_range,
           array_agg(distinct app_version) filter (where app_version is not null) versions
      from ev group by group_id
  ), rows as (
    select g.id, g.title, g.category, g.kind, g.severity, g.status, g.module, g.top_frame,
           g.first_seen, g.last_seen, g.events_total, g.installs_total, g.platforms,
           g.last_app_version, g.regressed_at, g.status_changed_at,
           a.events, a.installs, a.users, a.versions
      from agg a join public.app_error_groups g on g.id = a.group_id
     where (nullif(p->>'status', '') is null or g.status = p->>'status')
       and (nullif(p->>'q', '') is null
            or g.title ilike '%' || (p->>'q') || '%'
            or g.module ilike '%' || (p->>'q') || '%'
            or g.top_frame ilike '%' || (p->>'q') || '%')
  )
  select jsonb_build_object(
    'total', (select count(*) from rows),
    'rows', coalesce((select jsonb_agg(to_jsonb(r)) from (
        select * from rows
        order by
          case when p_sort = 'events'   then events end desc nulls last,
          case when p_sort = 'installs' then installs end desc nulls last,
          case when p_sort = 'severity' then case severity when 'critical' then 3 when 'error' then 2 else 1 end end desc nulls last,
          case when p_sort = 'first_seen' then first_seen end desc nulls last,
          last_seen desc
        limit v_lim offset greatest(coalesce(p_offset, 0), 0)) r), '[]')
  ) into out;
  return out;
end;
$$;

-- =============================================================================
-- SORUN DETAYI
-- =============================================================================
create or replace function public.app_health_issue(p_id bigint, p_events int default 20)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_admin boolean := public.is_admin();
  out jsonb;
begin
  perform public._ah_guard();
  if not exists (select 1 from public.app_error_groups where id = p_id) then
    return null;
  end if;
  with ev as (select * from public.app_error_events where group_id = p_id)
  select jsonb_build_object(
    'group', (select to_jsonb(g) - 'ai_analysis' - 'symbolicated' ||
                jsonb_build_object('ai_analysis', g.ai_analysis, 'ai_analyzed_at', g.ai_analyzed_at,
                  'symbolicated', g.symbolicated, 'symbolicated_at', g.symbolicated_at)
                from public.app_error_groups g where g.id = p_id),
    'window', jsonb_build_object(
       'events', (select count(*) from ev),
       'installs', (select count(distinct install_id) from ev),
       'users', (select count(distinct user_id) from ev),
       'first', (select min(occurred_at) from ev), 'last', (select max(occurred_at) from ev)),
    'by_day', coalesce((select jsonb_agg(jsonb_build_object('day', d, 'n', n) order by d) from (
       select (occurred_at at time zone 'Europe/Istanbul')::date d, count(*) n from ev group by 1) x), '[]'),
    'devices', coalesce((select jsonb_agg(jsonb_build_object('model', m, 'brand', b, 'n', n, 'installs', i) order by n desc)
       from (select device_model m, device_brand b, count(*) n, count(distinct install_id) i from ev
              where device_model is not null group by 1, 2 order by 3 desc limit 15) x), '[]'),
    'versions', coalesce((select jsonb_agg(jsonb_build_object('version', v, 'build', bld, 'update_id', u, 'n', n) order by n desc)
       from (select app_version v, build_number bld, update_id u, count(*) n from ev group by 1, 2, 3 order by 4 desc limit 15) x), '[]'),
    'os', coalesce((select jsonb_agg(jsonb_build_object('platform', pl, 'os', o, 'n', n) order by n desc)
       from (select platform pl, os_version o, count(*) n from ev group by 1, 2 order by 3 desc limit 15) x), '[]'),
    'screens', coalesce((select jsonb_agg(jsonb_build_object('screen', s, 'n', n) order by n desc)
       from (select screen s, count(*) n from ev where screen is not null group by 1 order by 2 desc limit 10) x), '[]'),
    'endpoints', coalesce((select jsonb_agg(jsonb_build_object('endpoint', ep, 'status', st, 'n', n) order by n desc)
       from (select endpoint ep, http_status st, count(*) n from ev where endpoint is not null group by 1, 2 order by 3 desc limit 10) x), '[]'),
    'events', coalesce((select jsonb_agg(
         (to_jsonb(e) - 'user_id' - 'install_id' - 'group_id')
         || jsonb_build_object('user_id', case when v_admin then e.user_id end,
                               'has_user', e.user_id is not null,
                               'install_ref', left(md5(e.install_id), 12),
                               'diagnosis', public._ah_diagnose(e))
         order by e.occurred_at desc)
       from (select x.* from public.app_error_events x where x.group_id = p_id
              order by x.occurred_at desc limit least(greatest(p_events, 1), 50)) e), '[]'),
    -- Aynı cihazın aynı oturumdaki diğer sorunları (zincir: önce donma, sonra çökme…)
    'related', coalesce((select jsonb_agg(jsonb_build_object('group_id', r.group_id, 'title', g2.title,
         'kind', g2.kind, 'severity', g2.severity, 'n', r.n) order by r.n desc)
       from (select o.group_id, count(*) n from public.app_error_events o
              where o.group_id <> p_id
                and o.session_id in (select session_id from ev where session_id is not null)
              group by 1 order by 2 desc limit 10) r
       join public.app_error_groups g2 on g2.id = r.group_id), '[]'),
    'is_admin', v_admin
  ) into out;
  return out;
end;
$$;

create or replace function public.app_health_set_status(p_id bigint, p_status text, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare g public.app_error_groups;
begin
  perform public._ah_guard(true);
  if p_status not in ('new', 'investigating', 'resolved', 'regressed', 'ignored') then
    raise exception 'geçersiz durum';
  end if;
  update public.app_error_groups
     set status = p_status,
         status_note = coalesce(left(p_note, 500), status_note),
         status_changed_at = now(),
         status_changed_by = auth.uid(),
         resolved_in_version = case when p_status = 'resolved' then last_app_version else resolved_in_version end
   where id = p_id
  returning * into g;
  return to_jsonb(g) - 'ai_analysis' - 'symbolicated';
end;
$$;

-- =============================================================================
-- PERFORMANS
-- =============================================================================
create or replace function public.app_health_perf(p jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_from timestamptz := public._ah_from(p);
  v_to   timestamptz := public._ah_to(p);
  out jsonb;
begin
  perform public._ah_guard();
  with m as (
    select * from public.app_performance_events x
     where x.occurred_at between v_from and v_to
       and public._ah_match(p, x.platform, x.device_brand, x.device_model, x.os_version,
             x.app_version, x.build_number, x.update_id, null, null, null)
  )
  select jsonb_build_object(
    'startup', coalesce((select jsonb_agg(jsonb_build_object('platform', platform, 'stage', name,
          'n', n, 'p50', p50, 'p95', p95) order by platform, name) from (
        select platform, name, count(*) n,
               round(percentile_cont(0.5) within group (order by value_ms)) p50,
               round(percentile_cont(0.95) within group (order by value_ms)) p95
          from m where kind = 'startup' and value_ms is not null group by 1, 2) s), '[]'),
    'screens', coalesce((select jsonb_agg(to_jsonb(s) order by s.p95 desc) from (
        select name screen, count(*) n,
               round(percentile_cont(0.5) within group (order by value_ms)) p50,
               round(percentile_cont(0.95) within group (order by value_ms)) p95
          from m where kind = 'screen' and value_ms is not null
         group by 1 having count(*) >= 3 order by 4 desc limit 20) s), '[]'),
    'js_stalls', (select jsonb_build_object('events', count(*),
          'sessions', count(distinct session_id),
          'p95_ms', round(percentile_cont(0.95) within group (order by value_ms)),
          'max_ms', max(value_ms),
          'sampled_sessions', (select count(distinct session_id) from m where kind = 'sampled'))
        from m where kind = 'js_stall'),
    'stall_screens', coalesce((select jsonb_agg(to_jsonb(s) order by s.n desc) from (
        select name screen, count(*) n, max(value_ms) max_ms
          from m where kind = 'js_stall' group by 1 order by 2 desc limit 10) s), '[]'),
    'memory', coalesce((select jsonb_agg(to_jsonb(s)) from (
        select platform, count(*) n,
               round(percentile_cont(0.5) within group (order by (data->>'appUsedMb')::numeric)) app_used_p50,
               round(percentile_cont(0.95) within group (order by (data->>'appUsedMb')::numeric)) app_used_p95,
               count(*) filter (where (data->>'lowMemory')::boolean) low_memory
          from m where kind = 'memory' and data ? 'appUsedMb' group by 1) s), '[]'),
    'native_metrics', coalesce((select jsonb_agg(data order by occurred_at desc) from (
        select data, occurred_at from m where kind = 'native_metric' order by occurred_at desc limit 20) s), '[]'),
    'devices_slowest', coalesce((select jsonb_agg(to_jsonb(s) order by s.p95 desc) from (
        select device_model model, count(*) n,
               round(percentile_cont(0.95) within group (order by value_ms)) p95
          from m where kind = 'startup' and name = 'interactive' and device_model is not null
         group by 1 having count(*) >= 3 order by 3 desc limit 10) s), '[]'),
    -- DONMALAR (gerçek olaylar): ANR / iOS hang / JS thread donması / oyun
    -- kare donması — sorun grubuna bağlı, ekran/oyun başına.
    'freezes', coalesce((select jsonb_agg(to_jsonb(f) order by f.events desc) from (
        select e.group_id, g.title, e.kind,
               coalesce(e.extra->>'game', e.screen, '?') place,
               count(*) events, count(distinct e.install_id) installs,
               max(coalesce(e.duration_ms, (e.extra->>'hang_ms')::numeric, (e.extra->>'freeze_ms')::numeric)) max_ms,
               round(avg(coalesce(e.duration_ms, (e.extra->>'hang_ms')::numeric, (e.extra->>'freeze_ms')::numeric))) avg_ms,
               max(e.occurred_at) last_seen,
               (array_agg(distinct e.device_model) filter (where e.device_model is not null))[1:5] devices
          from public.app_error_events e join public.app_error_groups g on g.id = e.group_id
         where e.occurred_at between v_from and v_to
           and (e.category = 'freeze' or e.kind in ('anr', 'hang', 'watchdog'))
           and public._ah_match(p, e.platform, e.device_brand, e.device_model, e.os_version,
                 e.app_version, e.build_number, e.update_id, null, null, null)
         group by 1, 2, 3, 4 order by 5 desc limit 20) f), '[]')
  ) into out;
  return out;
end;
$$;

-- =============================================================================
-- API VE SUPABASE
-- =============================================================================
create or replace function public.app_health_api(p jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_from timestamptz := public._ah_from(p);
  v_to   timestamptz := public._ah_to(p);
  out jsonb;
begin
  perform public._ah_guard();
  with m as (
    select * from public.app_performance_events x
     where x.kind = 'api' and x.occurred_at between v_from and v_to
       and public._ah_match(p, x.platform, x.device_brand, x.device_model, x.os_version,
             x.app_version, x.build_number, x.update_id, null, null, null)
  ), ep as (
    select name endpoint,
           split_part(name, ':', 1) kind,
           sum(coalesce((data->>'n')::int, 0)) requests,
           sum(coalesce((data->>'err')::int, 0)) errors,
           sum(coalesce((data->>'to')::int, 0)) timeouts,
           sum(coalesce((data->>'sum')::numeric, 0)) sum_ms,
           max(coalesce((data->>'max')::numeric, 0)) max_ms,
           public._ah_hist_sum(data->'h') hist
      from m group by name
  ), cats as (
    select category, count(*) n, count(distinct install_id) installs
      from public.app_error_events e
     where e.occurred_at between v_from and v_to
       and e.category in ('api', 'auth', 'edge', 'db', 'timeout', 'network', 'realtime', 'storage')
       and public._ah_match(p, e.platform, e.device_brand, e.device_model, e.os_version,
             e.app_version, e.build_number, e.update_id, e.module, null, e.severity)
     group by 1
  ), rows as (
    select endpoint, kind, requests, errors, timeouts,
           case when requests > 0 then round(100.0 * errors / requests, 2) end error_rate,
           case when requests > 0 then round(sum_ms / requests) end avg_ms,
           public._ah_hist_pct(hist, 0.95) p95_ms, max_ms
      from ep
  )
  select jsonb_build_object(
    'totals', (select jsonb_build_object('requests', sum(requests), 'errors', sum(errors),
                 'timeouts', sum(timeouts),
                 'error_rate', case when sum(requests) > 0 then round(100.0 * sum(errors) / sum(requests), 2) end,
                 'avg_ms', case when sum(requests) > 0 then round(sum(sum_ms) / sum(requests)) end,
                 'p95_ms', public._ah_hist_pct((select public._ah_hist_sum(data->'h') from m), 0.95))
               from ep),
    'by_kind', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'requests', r, 'errors', e, 'timeouts', t,
                 'error_rate', case when r > 0 then round(100.0 * e / r, 2) end))
               from (select kind, sum(requests) r, sum(errors) e, sum(timeouts) t from ep group by 1) k), '[]'),
    'slowest', coalesce((select jsonb_agg(to_jsonb(r) order by r.p95_ms desc nulls last, r.avg_ms desc)
               from (select * from rows where requests >= 5 order by p95_ms desc nulls last, avg_ms desc limit 10) r), '[]'),
    'failing', coalesce((select jsonb_agg(to_jsonb(r) order by r.errors desc)
               from (select * from rows where errors > 0 order by errors desc limit 10) r), '[]'),
    'endpoints', coalesce((select jsonb_agg(to_jsonb(r) order by r.requests desc)
               from (select * from rows order by requests desc limit 60) r), '[]'),
    'error_categories', coalesce((select jsonb_agg(to_jsonb(c) order by c.n desc) from cats c), '[]'),
    'note', 'İstek sayıları ve gecikmeler uygulamadaki istemci ölçümüdür (oturum başına toplanır); sunucu tarafı hatalar ayrıca "edge" kategorisinde.'
  ) into out;
  return out;
end;
$$;

-- =============================================================================
-- OYUNLAR
-- =============================================================================
-- Serenity oyunları HTML'dir (WebView); oyun listesi public.games'ten gelir
-- (panelden eklenen oyun da otomatik görünür). Oyun ekranı rotası
-- app/game/[id] → ekran adı 'game/<id>'. Oturum ölçümü (kind 'game',
-- name = oyun kimliği): load_ok, load_ms, duration_s, score (ok|rejected|error).
-- Kare istatistikleri (fps, kare süresi) WebView içinden ölçülmez → boş kalır.
create or replace function public.app_health_games(p jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_from timestamptz := public._ah_from(p);
  v_to   timestamptz := public._ah_to(p);
  out jsonb;
begin
  perform public._ah_guard();
  with games(key, label, sort) as (
    select g.id, g.name, g.sort from public.games g
  ), s as (
    select * from public.app_performance_events x
     where x.kind = 'game' and x.occurred_at between v_from and v_to
       and public._ah_match(p, x.platform, x.device_brand, x.device_model, x.os_version,
             x.app_version, x.build_number, x.update_id, null, null, null)
  ), e as (
    select x.*, coalesce(nullif(x.extra->>'game', ''), substring(x.screen from '^game/([^/]+)')) game
      from public.app_error_events x
     where x.occurred_at between v_from and v_to
       and x.severity <> 'warning'
       and (x.category in ('game', 'freeze') or x.module = 'game' or x.screen like 'game/%' or x.extra ? 'game')
       and public._ah_match(p, x.platform, x.device_brand, x.device_model, x.os_version,
             x.app_version, x.build_number, x.update_id, null, null, null)
  )
  select jsonb_build_object('games', coalesce(jsonb_agg(jsonb_build_object(
    'key', g.key, 'label', g.label,
    'sessions', (select count(*) from s where s.name = g.key),
    'load_ok', (select count(*) from s where s.name = g.key and coalesce((s.data->>'load_ok')::boolean, true)),
    'load_failed', (select count(*) from s where s.name = g.key and (s.data->>'load_ok')::boolean = false),
    'load_p50', (select round(percentile_cont(0.5) within group (order by (s.data->>'load_ms')::numeric))
                   from s where s.name = g.key and s.data ? 'load_ms'),
    'load_p95', (select round(percentile_cont(0.95) within group (order by (s.data->>'load_ms')::numeric))
                   from s where s.name = g.key and s.data ? 'load_ms'),
    'frame_sessions', (select count(*) from s where s.name = g.key and s.data ? 'ft_p95'),
    'ft_p50', (select round((percentile_cont(0.5) within group (order by (s.data->>'ft_p50')::numeric))::numeric, 1)
                 from s where s.name = g.key and s.data ? 'ft_p50'),
    'ft_p95', (select round((percentile_cont(0.5) within group (order by (s.data->>'ft_p95')::numeric))::numeric, 1)
                 from s where s.name = g.key and s.data ? 'ft_p95'),
    'fps_avg', (select round(avg((s.data->>'fps')::numeric), 1) from s where s.name = g.key and s.data ? 'fps'),
    'jank_pct', (select round(100.0 * sum((s.data->>'jank')::numeric) / nullif(sum((s.data->>'frames')::numeric), 0), 2)
                   from s where s.name = g.key and s.data ? 'frames'),
    'freezes', (select coalesce(sum((s.data->>'freezes')::int), 0) from s where s.name = g.key and s.data ? 'freezes'),
    -- JS ≥ 2 sn donması (hata olayı, tam bağlamlı)
    'freeze_events', (select count(*) from e where e.game = g.key and e.category = 'freeze'),
    'score_ok', (select count(*) from s where s.name = g.key and s.data->>'score' = 'ok'),
    'score_queued', (select count(*) from s where s.name = g.key and s.data->>'score' in ('queued', 'retry')),
    'score_rejected', (select count(*) from s where s.name = g.key and s.data->>'score' = 'rejected'),
    'score_error', (select count(*) from s where s.name = g.key and s.data->>'score' in ('error', 'hold')),
    'errors', (select count(*) from e where e.game = g.key),
    'crashes', (select count(*) from e where e.fatal and e.game = g.key),
    'asset_errors', (select count(*) from e where e.kind in ('asset_load', 'audio') and e.game = g.key),
    'top_issues', coalesce((select jsonb_agg(jsonb_build_object('group_id', gid, 'title', t, 'kind', k, 'n', n) order by n desc) from (
        select e.group_id gid, min(gr.title) t, min(e.kind) k, count(*) n from e
          join public.app_error_groups gr on gr.id = e.group_id
         where e.game = g.key group by 1 order by 4 desc limit 5) ti), '[]'::jsonb),
    'devices', coalesce((select jsonb_agg(jsonb_build_object('model', mdl, 'n', n) order by n desc) from (
        select device_model mdl, count(*) n from e
         where e.game = g.key and device_model is not null
         group by 1 order by 2 desc limit 5) d), '[]'::jsonb)
  ) order by g.sort, g.key), '[]'::jsonb),
  'note', 'Oyunlar WebView içinde çalışır: yükleme (sayfa yüklendi / yüklenemedi), oturum süresi ve skor gönderim sonucu ölçülür; kare istatistiği (fps, kare süresi) ölçülmez. JS donmaları (≥ 2 sn) Hatalar listesinde tüm ayrıntısıyla yer alır. Arka plan / kilit ekranı dönüşü donma sayılmaz.')
  into out
  from games g;
  return out;
end;
$$;

-- =============================================================================
-- QR, SADAKAT VE HEDİYE — istemci işlem sonuçları + sunucu tutarlılık raporu
-- =============================================================================
-- ⚠️ Rapor YALNIZ OKUR; hiçbir bakiye değiştirilmez. Uyuşmazlık = incelenecek
-- kayıt (elle düzeltme, eski sürüm göçü vb. meşru sebepler olabilir).
--
-- Serenity defteri: kasa QR'ı (qr_tokens) okutulunca claim_qr_token hareketi
-- loyalty_events'e ref = 'qr:<token ilk 8>' ile yazar:
--   stamp  → kind 'purchase' (stamps_delta = qr_tokens.stamps)
--   redeem → kind 'reward_redeemed'
--   coupon → kind 'coupon_used' (ref 'coupon:<id>'; okutmadan −5 sn / +60 sn içinde)
-- Kahve hediyesi (coffee_gifts) iki hareket yazar: gift_sent + gift_received
-- (ref 'gift:<id>'). Hesap (loyalty_accounts) sayaçları defterle karşılaştırılır:
--   total_coffee = Σ purchase.stamps_delta · rewards = Σ rewards_delta
-- Ortak: panel sekmesi (app_health_ops) ve uyarı motoru (loyalty_gaps).
create or replace function public._ah_ops_detail(v_from timestamptz, v_to timestamptz, v_admin boolean default false)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare out jsonb;
begin
  with scans as (
    select t.token, t.stamps, t.used_at, t.used_by, t.used_action,
           case t.used_action
             when 'stamp' then (select coalesce(sum(e.stamps_delta), 0) from public.loyalty_events e
                                 where e.user_id = t.used_by and e.kind = 'purchase' and e.ref = 'qr:' || left(t.token, 8)
                                   and e.created_at between t.used_at - interval '1 minute' and t.used_at + interval '1 minute')
             when 'redeem' then (select count(*) from public.loyalty_events e
                                 where e.user_id = t.used_by and e.kind = 'reward_redeemed' and e.ref = 'qr:' || left(t.token, 8)
                                   and e.created_at between t.used_at - interval '1 minute' and t.used_at + interval '1 minute')
             else (select count(*) from public.loyalty_events e
                    where e.user_id = t.used_by and e.kind = 'coupon_used'
                      and e.created_at between t.used_at - interval '5 seconds' and t.used_at + interval '60 seconds')
           end n_found
      from public.qr_tokens t
     where t.used_at between v_from and v_to
       and t.used_by is not null
       and t.used_at < now() - interval '2 minutes'   -- işlem henüz yazılıyor olabilir
  ), stamp_missing as (
    select * from scans where used_action = 'stamp' and n_found < stamps
  ), stamp_extra as (
    select * from scans where used_action = 'stamp' and n_found > stamps
  ), redeem_missing as (
    select * from scans where used_action in ('redeem', 'coupon') and n_found = 0
  ), gift_gap as (
    select g.id, g.created_at
      from public.coffee_gifts g
     where g.created_at between v_from and v_to
       and ((g.sender_id is not null and not exists (select 1 from public.loyalty_events e
               where e.user_id = g.sender_id and e.kind = 'gift_sent' and e.ref = 'gift:' || g.id))
         or (g.receiver_id is not null and not exists (select 1 from public.loyalty_events e
               where e.user_id = g.receiver_id and e.kind = 'gift_received' and e.ref = 'gift:' || g.id)))
  ), ledger as (
    select a.user_id, p.member_code, a.total_coffee, a.rewards,
           coalesce(l.purchase, 0) purchase, coalesce(l.rewards, 0) ledger_rewards
      from public.loyalty_accounts a
      join public.profiles p on p.id = a.user_id
      left join (select user_id,
                        sum(stamps_delta) filter (where kind = 'purchase') purchase,
                        sum(rewards_delta) rewards
                   from public.loyalty_events group by 1) l on l.user_id = a.user_id
  ), mism as (
    select user_id, member_code, 'Toplam kahve ≠ yaprak kayıtları (purchase)' issue,
           total_coffee profile_value, purchase ledger_value from ledger where total_coffee <> purchase
    union all
    select user_id, member_code, 'Ücretsiz kahve bakiyesi ≠ hareket toplamı',
           rewards, ledger_rewards from ledger where rewards <> ledger_rewards
  )
  select jsonb_build_array(
      jsonb_build_object('key', 'stamp_missing', 'severity', 'critical',
        'label', 'QR okutuldu ama yaprak eklenmedi (veya eksik eklendi)',
        'count', (select count(*) from stamp_missing),
        'samples', coalesce((select jsonb_agg(jsonb_build_object('scan_id', left(token, 8), 'at', used_at,
                    'expected', stamps, 'found', n_found,
                    'user_id', case when v_admin then used_by end) order by used_at desc)
                    from (select * from stamp_missing order by used_at desc limit 10) x), '[]'::jsonb)),
      jsonb_build_object('key', 'stamp_extra', 'severity', 'warning',
        'label', 'Bir okutmaya beklenenden fazla yaprak (çift işlem şüphesi)',
        'count', (select count(*) from stamp_extra),
        'samples', coalesce((select jsonb_agg(jsonb_build_object('scan_id', left(token, 8), 'at', used_at,
                    'expected', stamps, 'found', n_found,
                    'user_id', case when v_admin then used_by end) order by used_at desc)
                    from (select * from stamp_extra order by used_at desc limit 10) x), '[]'::jsonb)),
      jsonb_build_object('key', 'redeem_missing', 'severity', 'critical',
        'label', 'Ücretsiz kahve / kupon okutması var ama kullanım kaydı yok',
        'count', (select count(*) from redeem_missing),
        'samples', coalesce((select jsonb_agg(jsonb_build_object('scan_id', left(token, 8), 'kind', used_action, 'at', used_at,
                    'user_id', case when v_admin then used_by end) order by used_at desc)
                    from (select * from redeem_missing order by used_at desc limit 10) x), '[]'::jsonb)),
      jsonb_build_object('key', 'gift_unpaired', 'severity', 'critical', 'label', 'Hediye kaydı var ama gönderen/alıcı hareketi eksik',
        'count', (select count(*) from gift_gap),
        'samples', coalesce((select jsonb_agg(jsonb_build_object('gift_id', id, 'at', created_at)
                    order by created_at desc) from (select * from gift_gap order by created_at desc limit 10) x), '[]'::jsonb)),
      jsonb_build_object('key', 'ledger_mismatch', 'severity', 'warning', 'label', 'Hesap sayaçları hareket defteriyle uyuşmuyor (tüm zamanlar)',
        'count', (select count(*) from mism),
        'samples', coalesce((select jsonb_agg(jsonb_build_object('member_code', member_code, 'issue', issue,
                    'profile_value', profile_value, 'ledger_value', ledger_value,
                    'user_id', case when v_admin then user_id end))
                    from (select * from mism limit 20) x), '[]'::jsonb))
  ) into out;
  return out;
end;
$$;
revoke all on function public._ah_ops_detail(timestamptz, timestamptz, boolean) from public, anon, authenticated;

create or replace function public.app_health_ops(p jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_from timestamptz := public._ah_from(p);
  v_to   timestamptz := public._ah_to(p);
  v_admin boolean := public.is_admin();
  v_checks jsonb;
  out jsonb;
begin
  perform public._ah_guard();
  v_checks := public._ah_ops_detail(v_from, v_to, v_admin);
  with m as (
    select * from public.app_performance_events x
     where x.kind = 'op' and x.occurred_at between v_from and v_to
       and public._ah_match(p, x.platform, x.device_brand, x.device_model, x.os_version,
             x.app_version, x.build_number, x.update_id, null, null, null)
  ), ops as (
    -- expected: hata DEĞİL (sunucu kuralı doğru çalıştı — süresi dolmuş QR,
    -- çark bekleme süresi, günlük sınır — ya da işlem kuyrukta, kaybolmadı).
    -- problems: başarısız + belirsiz + beklenmeyen ret → incelenmeli.
    select name op, count(*) total,
           count(*) filter (where outcome = 'success') success,
           count(*) filter (where public._ah_op_expected(outcome, code)) expected,
           count(*) filter (where outcome <> 'success' and not public._ah_op_expected(outcome, code)) problems,
           count(*) filter (where outcome = 'failure') failure,
           count(*) filter (where outcome = 'rejected' and not public._ah_op_expected(outcome, code)) rejected,
           count(*) filter (where outcome = 'uncertain') uncertain,
           round(percentile_cont(0.95) within group (order by value_ms)) p95_ms,
           (select jsonb_agg(jsonb_build_object('code', code, 'outcome', outcome, 'n', n) order by n desc) from (
              select coalesce(m2.code, '?') code, m2.outcome, count(*) n from m m2 where m2.name = m.name and m2.outcome <> 'success'
                and not public._ah_op_expected(m2.outcome, m2.code) group by 1, 2 order by 3 desc limit 6) c) codes,
           (select jsonb_agg(jsonb_build_object('code', code, 'n', n) order by n desc) from (
              select coalesce(m2.code, m2.outcome) code, count(*) n from m m2 where m2.name = m.name
                and public._ah_op_expected(m2.outcome, m2.code) group by 1 order by 2 desc limit 6) c) expected_codes
      from m group by name
  )
  select jsonb_build_object(
    'ops', coalesce((select jsonb_agg(to_jsonb(o) order by o.total desc) from ops o), '[]'::jsonb),
    'server', jsonb_build_object(
      'qr_scans', (select count(*) from public.qr_tokens where used_at between v_from and v_to),
      'stamps', (select count(*) from public.loyalty_events where kind = 'purchase' and created_at between v_from and v_to),
      'redeems', (select count(*) from public.loyalty_events where kind = 'reward_redeemed' and created_at between v_from and v_to),
      'gifts', (select count(*) from public.coffee_gifts where created_at between v_from and v_to)),
    'checks', v_checks || jsonb_build_array(
      jsonb_build_object('key', 'uncertain', 'severity', 'warning', 'label', 'Ağ koptu, sonuç belirsiz kaldı (istemci)',
        'count', (select coalesce(sum(uncertain), 0) from ops),
        'samples', '[]'::jsonb)),
    'problem_samples', coalesce((select jsonb_agg(jsonb_build_object('at', occurred_at, 'op', name, 'outcome', outcome,
          'code', code, 'ms', value_ms, 'platform', platform, 'device', device_model, 'version', app_version,
          'update_id', update_id, 'network', network_type, 'data', data - 'op_id', 'install_ref', left(md5(install_id), 12),
          'session_id', session_id) order by occurred_at desc)
        from (select * from m where outcome <> 'success' and not public._ah_op_expected(outcome, code)
               order by occurred_at desc limit 20) x), '[]'::jsonb),
    'note', 'Tutarlılık kontrolleri yalnız raporlar; hiçbir bakiye otomatik değiştirilmez. Beklenen sonuçlar (süresi dolmuş / kullanılmış QR, çark bekleme süresi, günlük sınır, yetersiz hak) hata sayılmaz.'
  ) into out;
  return out;
end;
$$;

-- =============================================================================
-- BİLDİRİMLER
-- =============================================================================
-- Serenity push hattı: notifications (panel bildirimi; send-notification Expo
-- Push'a gönderir ve sonucu push_stats'a yazar: devices, sent, failed,
-- deactivated) + zamanlanmış/tekrarlı bildirimler (notification_schedules,
-- varsa). "Kullanıcı açtı": uygulamanın push/open ölçümü.
create or replace function public.app_health_push(p jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_from timestamptz := public._ah_from(p);
  v_to   timestamptz := public._ah_to(p);
  v_sched jsonb := '[]'::jsonb;
  v_sched_fail jsonb := '[]'::jsonb;
  out jsonb;
begin
  perform public._ah_guard();
  -- Zamanlanmış / tekrarlı bildirim kayıtları (tablo başka bir migration'da;
  -- yoksa yalnız notifications'ın zamanlanmış satırları sayılır).
  if to_regclass('public.notification_schedules') is not null then
    execute $q$
      select coalesce((select jsonb_agg(jsonb_build_object('status', status, 'n', n)) from (
               select status, count(*) n from public.notification_schedules
                where coalesce(last_run_at, send_at) between $1 and $2 group by 1) x), '[]'::jsonb),
             coalesce((select jsonb_agg(jsonb_build_object('at', coalesce(last_run_at, send_at),
               'error', left(coalesce(result->>'error', result->>'code', 'gönderilemedi'), 300), 'fail_streak', fail_streak)
               order by coalesce(last_run_at, send_at) desc)
               from (select * from public.notification_schedules
                      where (status = 'failed' or result ? 'error') and coalesce(last_run_at, send_at) between $1 and $2
                      order by coalesce(last_run_at, send_at) desc limit 15) x), '[]'::jsonb)$q$
      into v_sched, v_sched_fail using v_from, v_to;
  end if;
  if v_sched = '[]'::jsonb then
    v_sched := coalesce((select jsonb_agg(jsonb_build_object('status', status, 'n', n)) from (
        select n.status, count(*) n from public.notifications n
         where n.target <> 'user' and n.scheduled_at is not null
           and coalesce(n.sent_at, n.scheduled_at) between v_from and v_to group by 1) x), '[]'::jsonb);
  end if;
  v_sched_fail := v_sched_fail || coalesce((select jsonb_agg(jsonb_build_object('at', coalesce(n.sent_at, n.scheduled_at, n.created_at),
        'error', left('Bildirim gönderilemedi: ' || n.title, 300), 'fail_streak', null)
        order by coalesce(n.sent_at, n.scheduled_at, n.created_at) desc)
      from (select * from public.notifications x
             where x.status = 'failed' and coalesce(x.sent_at, x.scheduled_at, x.created_at) between v_from and v_to
             order by coalesce(x.sent_at, x.scheduled_at, x.created_at) desc limit 15) n), '[]'::jsonb);

  select jsonb_build_object(
    'scheduled', v_sched,
    'scheduled_failures', v_sched_fail,
    'deliveries', (select jsonb_build_object(
        'sent', coalesce(sum(public._ah_int(n.push_stats->'devices')), 0),
        'provider_accepted', coalesce(sum(public._ah_int(n.push_stats->'sent')), 0),
        'provider_failed', coalesce(sum(public._ah_int(n.push_stats->'failed')), 0),
        'recipients', coalesce(sum(n.recipient_count), 0))
        from public.notifications n
       where n.send_push and n.target <> 'user' and n.sent_at between v_from and v_to),
    'delivery_errors', coalesce((select jsonb_agg(jsonb_build_object('source', source, 'error', error, 'n', n) order by n desc) from (
        select source, error, sum(n) n from (
          select 'send-notification (' || n.type || ')' source,
                 'Expo Push reddetti' error, public._ah_int(n.push_stats->'failed') n
            from public.notifications n where n.target <> 'user' and n.sent_at between v_from and v_to
          union all
          select 'send-notification (' || n.type || ')',
                 'Cihaz kayıtlı değil (token pasifleştirildi)', public._ah_int(n.push_stats->'deactivated')
            from public.notifications n where n.target <> 'user' and n.sent_at between v_from and v_to) y
         where coalesce(n, 0) > 0 group by 1, 2 order by 3 desc limit 10) x), '[]'::jsonb),
    'opened', (select count(*) from public.app_performance_events
                where kind = 'push' and name = 'open' and occurred_at between v_from and v_to),
    'opened_legacy', (select count(*) from public.app_events
                where name in ('push_opened', 'notification_opened') and created_at between v_from and v_to),
    'note', 'Expo Push''un mesajı kabul etmesi (ticket ok) cihaza teslim anlamına gelmez; teslimat yalnız sağlayıcı istatistiği alınabildiğinde gösterilir.'
  ) into out;
  return out;
end;
$$;

-- =============================================================================
-- CİHAZLAR VE SÜRÜMLER
-- =============================================================================
create or replace function public.app_health_devices(p jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_from timestamptz := public._ah_from(p);
  v_to   timestamptz := public._ah_to(p);
  d_from date := (v_from at time zone 'Europe/Istanbul')::date;
  d_to   date := (v_to at time zone 'Europe/Istanbul')::date;
  out jsonb;
begin
  perform public._ah_guard();
  with inst as (
    select * from public.app_health_installs_daily d
     where d.day between d_from and d_to
       and public._ah_match(p, d.platform, d.device_brand, d.device_model, d.os_version,
             d.app_version, d.build_number, d.update_id, null, null, null)
  ), ev as (
    select * from public.app_error_events e
     where e.occurred_at between v_from and v_to and e.source <> 'server'
       and public._ah_match(p, e.platform, e.device_brand, e.device_model, e.os_version,
             e.app_version, e.build_number, e.update_id, e.module, e.category, e.severity)
  )
  select jsonb_build_object(
    'models', coalesce((select jsonb_agg(to_jsonb(x) order by x.events desc) from (
       select coalesce(i.device_model, '?') model, max(i.device_brand) brand, max(i.platform) platform,
              count(distinct i.install_id) active, count(distinct i.install_id) filter (where i.crashed) crashed,
              (select count(*) from ev where ev.device_model = i.device_model) events
         from inst i group by i.device_model order by 6 desc, 4 desc limit 30) x), '[]'),
    'os', coalesce((select jsonb_agg(to_jsonb(x) order by x.active desc) from (
       select i.platform, i.os_version os, count(distinct i.install_id) active,
              count(distinct i.install_id) filter (where i.crashed) crashed,
              (select count(*) from ev where ev.platform = i.platform and ev.os_version = i.os_version) events
         from inst i group by 1, 2 order by 3 desc limit 30) x), '[]'),
    'builds', coalesce((select jsonb_agg(to_jsonb(x) order by public._ah_ver_key(x.version) desc, x.build desc) from (
       select i.platform, nullif(i.app_version, '') version, i.build_number build,
              count(distinct i.install_id) active, count(distinct i.install_id) filter (where i.crashed) crashed,
              case when count(distinct i.install_id) > 0 then round(100.0 * (1 -
                count(distinct i.install_id) filter (where i.crashed)::numeric / count(distinct i.install_id)), 2) end crash_free,
              count(distinct i.install_id) >= public._ah_min_sample() sample_ok
         from inst i group by 1, 2, 3) x), '[]'),
    'updates', coalesce((select jsonb_agg(to_jsonb(x) order by x.last_seen desc) from (
       select i.update_id, max(i.app_version) version, count(distinct i.install_id) active,
              count(distinct i.install_id) filter (where i.crashed) crashed, max(i.last_seen) last_seen,
              case when count(distinct i.install_id) > 0 then round(100.0 * (1 -
                count(distinct i.install_id) filter (where i.crashed)::numeric / count(distinct i.install_id)), 2) end crash_free,
              count(distinct i.install_id) >= public._ah_min_sample() sample_ok
         from inst i where i.update_id is not null group by 1 order by 5 desc limit 15) x), '[]'),
    -- Uzun dönem sürüm karşılaştırması (anonim günlük özetten, 90 gün)
    'version_history', coalesce((select jsonb_agg(to_jsonb(x) order by public._ah_ver_key(x.version) desc) from (
       select nullif(app_version, '') version, sum(active_installs) active_installs_days,
              sum(crashed_installs) crashed_installs_days, min(day) first_day, max(day) last_day,
              case when sum(active_installs) > 0 then round(100.0 * (1 - sum(crashed_installs)::numeric / sum(active_installs)), 2) end crash_free
         from public.app_health_daily_stats
        where day >= current_date - 90 and (nullif(p->>'platform', '') is null or platform = p->>'platform')
        group by 1) x), '[]')
  ) into out;
  return out;
end;
$$;

-- Filtre seçenekleri (son 7 günde görülen değerler).
create or replace function public.app_health_filter_options()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare out jsonb;
begin
  perform public._ah_guard();
  select jsonb_build_object(
    'platforms', (select coalesce(jsonb_agg(distinct platform), '[]') from public.app_health_installs_daily where platform is not null),
    'brands', (select coalesce(jsonb_agg(distinct device_brand), '[]') from public.app_health_installs_daily where device_brand is not null),
    'models', (select coalesce(jsonb_agg(distinct device_model), '[]') from public.app_health_installs_daily where device_model is not null),
    'os', (select coalesce(jsonb_agg(distinct os_version), '[]') from public.app_health_installs_daily where os_version is not null),
    'versions', (select coalesce(jsonb_agg(distinct nullif(app_version, '')), '[]') from public.app_health_installs_daily),
    'builds', (select coalesce(jsonb_agg(distinct build_number), '[]') from public.app_health_installs_daily where build_number is not null),
    'updates', (select coalesce(jsonb_agg(distinct update_id), '[]') from public.app_health_installs_daily where update_id is not null),
    'modules', (select coalesce(jsonb_agg(distinct module), '[]') from public.app_error_events where module is not null),
    'categories', (select coalesce(jsonb_agg(distinct category), '[]') from public.app_error_groups)
  ) into out;
  return out;
end;
$$;


create table if not exists public.app_health_alert_rules (
  key               text primary key,
  label             text not null,
  description       text,
  metric            text not null,
  unit              text,
  threshold         numeric not null,
  window_minutes    int not null default 60,
  min_sample        int not null default 0,
  cooldown_minutes  int not null default 360,
  severity          text not null default 'warning' check (severity in ('critical', 'warning')),
  enabled           boolean not null default true,
  notify_push       boolean not null default true,
  updated_at        timestamptz not null default now(),
  updated_by        uuid references auth.users(id) on delete set null
);

create table if not exists public.app_health_alerts (
  id                bigserial primary key,
  rule_key          text not null references public.app_health_alert_rules(key) on delete cascade,
  dedupe_key        text not null,
  status            text not null default 'open' check (status in ('open', 'acknowledged', 'resolved')),
  severity          text not null,
  title             text not null,
  message           text,
  value             numeric,
  threshold         numeric,
  details           jsonb not null default '{}'::jsonb,
  opened_at         timestamptz not null default now(),
  last_triggered_at timestamptz not null default now(),
  trigger_count     int not null default 1,
  notified_at       timestamptz,
  acknowledged_at   timestamptz,
  acknowledged_by   uuid references auth.users(id) on delete set null,
  resolved_at       timestamptz
);
-- Aynı sorun için aynı anda tek açık uyarı.
create unique index if not exists app_health_alerts_open_uq
  on public.app_health_alerts (dedupe_key) where status <> 'resolved';
create index if not exists app_health_alerts_opened_idx on public.app_health_alerts (opened_at desc);

alter table public.app_health_alert_rules enable row level security;
alter table public.app_health_alerts enable row level security;
revoke all on public.app_health_alert_rules, public.app_health_alerts from anon, authenticated;

-- --- Varsayılan kurallar (var olanın eşiği EZİLMEZ) ---------------------------
insert into public.app_health_alert_rules
  (key, label, description, metric, unit, threshold, window_minutes, min_sample, cooldown_minutes, severity)
values
  ('crash_free_low', 'Crash-free oranı düştü',
   'Son pencerede çökme yaşamayan aktif cihaz oranı eşiğin altında.', 'crash_free', '%', 99, 1440, 30, 720, 'critical'),
  ('version_regression', 'Yeni sürümde regresyon',
   'En yeni sürümün crash-free oranı bir önceki sürümden eşik kadar (puan) düşük.', 'version_drop', 'puan', 1.5, 4320, 30, 1440, 'critical'),
  ('qr_failure_rate', 'QR işlemlerinde başarısızlık arttı',
   'QR yaprak / ücretsiz kahve / kupon işlemlerinde başarısız + belirsiz oranı.', 'qr_fail_rate', '%', 10, 60, 10, 120, 'critical'),
  ('free_coffee_errors', 'Ücretsiz kahve kullanımı hata veriyor',
   'Ücretsiz kahve / hediye işlemlerinde başarısız + belirsiz sayısı.', 'free_errors', 'adet', 3, 60, 0, 120, 'critical'),
  ('loyalty_inconsistency', 'Sadakat tutarsızlığı',
   'QR okutuldu ama yaprak/kullanım kaydı eksik ya da hediye hareketi eşleşmiyor (son 24 saat).', 'loyalty_gaps', 'adet', 1, 1440, 0, 720, 'critical'),
  ('edge_errors', 'Edge Function hataları arttı',
   'Sunucu fonksiyonu hataları (istemci + sunucu kaydı).', 'edge_errors', 'adet', 5, 30, 0, 120, 'warning'),
  ('api_error_rate', 'API hata oranı yükseldi',
   'Uygulamanın Supabase isteklerinde hata oranı.', 'api_error_rate', '%', 10, 60, 200, 120, 'warning'),
  ('game_crash_spike', 'Oyunda yoğun çökme',
   'Bir oyunda pencere içinde ölümcül hata / beklenmedik kapanma (en az 3 cihaz).', 'game_crashes', 'adet', 5, 60, 3, 360, 'critical'),
  ('new_critical_issue', 'Yeni kritik sorun',
   'İlk kez görülen ya da tekrar ortaya çıkan kritik hata grubu.', 'new_critical', 'adet', 1, 15, 0, 1440, 'critical'),
  ('cleanup_failed', 'Log temizliği çalışmadı',
   'Gece temizlik işi son 26 saatte başarıyla tamamlanmadı.', 'cleanup_age', 'saat', 26, 0, 0, 720, 'warning')
on conflict (key) do update
  set label = excluded.label, description = excluded.description,
      metric = excluded.metric, unit = excluded.unit;

-- ⚠️ API HATA ORANI KURALI KAPALI (2026-10-17): "hata" sayısının neredeyse
-- tamamı cihazların bağlantı kopmasıydı (sunucu loglarında bu istekler yok);
-- yöneticilere 2 günde 4 yanlış alarm gitti. Sunucu arızası edge_errors ve
-- 5xx http_error grupları (new_critical değil ama Hatalar listesi) ile görülür.
update public.app_health_alert_rules set enabled = false where key = 'api_error_rate' and enabled;

-- =============================================================================
-- Değerlendirme
-- =============================================================================
create or replace function public._ah_raise_alert(
  r public.app_health_alert_rules, p_dedupe text, p_title text, p_message text,
  p_value numeric, p_details jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.app_health_alerts;
  v_notify boolean := false;
begin
  select * into a from public.app_health_alerts where dedupe_key = p_dedupe and status <> 'resolved';
  if not found then
    insert into public.app_health_alerts (rule_key, dedupe_key, severity, title, message, value, threshold, details)
    values (r.key, p_dedupe, r.severity, p_title, p_message, p_value, r.threshold, coalesce(p_details, '{}'))
    returning * into a;
    v_notify := r.notify_push;
  else
    update public.app_health_alerts
       set last_triggered_at = now(), trigger_count = trigger_count + 1,
           value = p_value, message = p_message, details = coalesce(p_details, details)
     where id = a.id
    returning * into a;
    -- Tekrar push: açık (görülmemiş) + cooldown dolmuş.
    v_notify := r.notify_push and a.status = 'open'
                and (a.notified_at is null or a.notified_at < now() - make_interval(mins => r.cooldown_minutes));
  end if;
  -- Genel push hız sınırı: 10 dk'da en fazla 3 push (ilk yayında çok sayıda
  -- yeni grup aynı anda açılırsa telefon bombardımanı olmasın). Sınırı aşan
  -- uyarı panelde görünür; cooldown dolunca bir sonraki turda push'lanır.
  if v_notify and (select count(*) from public.app_health_alerts
                    where notified_at > now() - interval '10 minutes') >= 3 then
    v_notify := false;
  end if;
  if v_notify then
    update public.app_health_alerts set notified_at = now() where id = a.id;
    perform public._ah_edge_call('app-health-alert', jsonb_build_object('alert_id', a.id));
  end if;
end;
$$;
revoke all on function public._ah_raise_alert(public.app_health_alert_rules, text, text, text, numeric, jsonb)
  from public, anon, authenticated;

create or replace function public._ah_clear_alerts(p_rule text, p_keep text[])
returns void
language sql
security definer
set search_path = ''
as $$
  update public.app_health_alerts
     set status = 'resolved', resolved_at = now()
   where rule_key = p_rule and status <> 'resolved'
     and not (dedupe_key = any (coalesce(p_keep, '{}')));
$$;
revoke all on function public._ah_clear_alerts(text, text[]) from public, anon, authenticated;

create or replace function public.app_health_evaluate_alerts()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r       public.app_health_alert_rules;
  v_from  timestamptz;
  v_val   numeric;
  v_n     numeric;
  v_keep  text[];
  rec     record;
  fired   int := 0;
begin
  for r in select * from public.app_health_alert_rules where enabled loop
    begin
      v_from := now() - make_interval(mins => greatest(r.window_minutes, 1));
      v_keep := '{}';

      if r.metric = 'crash_free' then
        select count(distinct install_id), count(distinct install_id) filter (where crashed)
          into v_n, v_val
          from public.app_health_installs_daily
         where day >= (v_from at time zone 'Europe/Istanbul')::date;
        if v_n >= greatest(r.min_sample, 1) and 100.0 * (1 - v_val / v_n) < r.threshold then
          perform public._ah_raise_alert(r, r.key, r.label,
            format('Crash-free %s%% (%s / %s cihaz çöktü), eşik %%%s', round(100.0 * (1 - v_val / v_n), 2), v_val, v_n, r.threshold),
            round(100.0 * (1 - v_val / v_n), 2), jsonb_build_object('active', v_n, 'crashed', v_val));
          v_keep := array[r.key]; fired := fired + 1;
        end if;

      elsif r.metric = 'version_drop' then
        for rec in
          with v as (
            select app_version, count(distinct install_id) n,
                   count(distinct install_id) filter (where crashed) c
              from public.app_health_installs_daily
             where day >= (v_from at time zone 'Europe/Istanbul')::date and app_version <> ''
             group by 1 having count(distinct install_id) >= greatest(r.min_sample, 1)
             order by public._ah_ver_key(app_version) desc limit 2)
          select (array_agg(app_version order by public._ah_ver_key(app_version) desc))[1] new_v,
                 (array_agg(app_version order by public._ah_ver_key(app_version) desc))[2] old_v,
                 (array_agg(100.0 * (1 - c::numeric / n) order by public._ah_ver_key(app_version) desc))[1] new_r,
                 (array_agg(100.0 * (1 - c::numeric / n) order by public._ah_ver_key(app_version) desc))[2] old_r,
                 count(*) k
            from v
        loop
          if rec.k = 2 and rec.old_r - rec.new_r >= r.threshold then
            perform public._ah_raise_alert(r, r.key || ':' || rec.new_v,
              format('%s sürümünde regresyon', rec.new_v),
              format('%s sürümünde crash-free %%%s (önceki %s: %%%s)', rec.new_v, round(rec.new_r, 2), rec.old_v, round(rec.old_r, 2)),
              round(rec.old_r - rec.new_r, 2),
              jsonb_build_object('new_version', rec.new_v, 'old_version', rec.old_v,
                                 'new_rate', round(rec.new_r, 2), 'old_rate', round(rec.old_r, 2)));
            v_keep := array[r.key || ':' || rec.new_v]; fired := fired + 1;
          end if;
        end loop;

      elsif r.metric = 'qr_fail_rate' then
        select count(*), count(*) filter (where outcome in ('failure', 'uncertain'))
          into v_n, v_val
          from public.app_performance_events
         where kind = 'op' and name in ('qr_earn', 'qr_redeem_free', 'qr_coupon') and occurred_at >= v_from;
        if v_n >= greatest(r.min_sample, 1) and 100.0 * v_val / v_n >= r.threshold then
          perform public._ah_raise_alert(r, r.key, r.label,
            format('Son %s dk: %s / %s QR işlemi başarısız ya da belirsiz (%%%s)', r.window_minutes, v_val, v_n, round(100.0 * v_val / v_n, 1)),
            round(100.0 * v_val / v_n, 1), jsonb_build_object('total', v_n, 'failed', v_val));
          v_keep := array[r.key]; fired := fired + 1;
        end if;

      elsif r.metric = 'free_errors' then
        select count(*) into v_val
          from public.app_performance_events
         where kind = 'op' and name in ('qr_redeem_free', 'gift_send') and outcome in ('failure', 'uncertain')
           and occurred_at >= v_from;
        if v_val >= r.threshold then
          perform public._ah_raise_alert(r, r.key, r.label,
            format('Son %s dk: %s başarısız / belirsiz ücretsiz kahve veya hediye işlemi', r.window_minutes, v_val),
            v_val, '{}');
          v_keep := array[r.key]; fired := fired + 1;
        end if;

      elsif r.metric = 'loyalty_gaps' then
        select coalesce(sum((c->>'count')::int), 0) into v_val
          from jsonb_array_elements(public._ah_ops_detail(v_from, now(), false)) c
         where c->>'key' in ('stamp_missing', 'redeem_missing', 'gift_unpaired');
        if v_val >= r.threshold then
          perform public._ah_raise_alert(r, r.key, r.label,
            format('Son %s saatte %s sadakat tutarsızlığı (QR ve Sadakat sekmesine bakın)', r.window_minutes / 60, v_val),
            v_val, '{}');
          v_keep := array[r.key]; fired := fired + 1;
        end if;

      elsif r.metric = 'edge_errors' then
        select count(*) into v_val from public.app_error_events
         where category = 'edge' and occurred_at >= v_from;
        if v_val >= r.threshold then
          perform public._ah_raise_alert(r, r.key, r.label,
            format('Son %s dk: %s Edge Function hatası', r.window_minutes, v_val), v_val,
            coalesce((select jsonb_build_object('top', jsonb_agg(jsonb_build_object('op', op, 'n', n)))
                        from (select op, count(*) n from public.app_error_events
                               where category = 'edge' and occurred_at >= v_from group by 1 order by 2 desc limit 5) x), '{}'));
          v_keep := array[r.key]; fired := fired + 1;
        end if;

      elsif r.metric = 'api_error_rate' then
        select coalesce(sum((data->>'n')::numeric), 0), coalesce(sum((data->>'err')::numeric), 0)
          into v_n, v_val
          from public.app_performance_events where kind = 'api' and occurred_at >= v_from;
        if v_n >= greatest(r.min_sample, 1) and 100.0 * v_val / v_n >= r.threshold then
          perform public._ah_raise_alert(r, r.key, r.label,
            format('Son %s dk: %s / %s istek hatalı (%%%s)', r.window_minutes, v_val, v_n, round(100.0 * v_val / v_n, 1)),
            round(100.0 * v_val / v_n, 1), jsonb_build_object('requests', v_n, 'errors', v_val));
          v_keep := array[r.key]; fired := fired + 1;
        end if;

      elsif r.metric = 'game_crashes' then
        for rec in
          select coalesce(nullif(extra->>'game', ''), split_part(screen, '/', 2)) game,
                 count(*) n, count(distinct install_id) inst,
                 to_jsonb((array_agg(distinct device_model) filter (where device_model is not null))[1:5]) models
            from public.app_error_events e
           where fatal and occurred_at >= v_from and (screen like 'game/%' or extra ? 'game')
           group by 1
          having count(*) >= r.threshold and count(distinct install_id) >= greatest(r.min_sample, 1)
        loop
          perform public._ah_raise_alert(r, r.key || ':' || rec.game,
            format('%s oyununda yoğun çökme', rec.game),
            format('Son %s dk: %s çökme, %s cihaz', r.window_minutes, rec.n, rec.inst),
            rec.n, jsonb_build_object('game', rec.game, 'installs', rec.inst, 'models', rec.models));
          v_keep := v_keep || (r.key || ':' || rec.game); fired := fired + 1;
        end loop;

      elsif r.metric = 'new_critical' then
        for rec in
          select id, title, status, first_seen, regressed_at
            from public.app_error_groups
           where severity = 'critical' and status in ('new', 'regressed')
             and (first_seen >= v_from or regressed_at >= v_from)
           order by last_seen desc limit 10
        loop
          perform public._ah_raise_alert(r, r.key || ':' || rec.id,
            case when rec.status = 'regressed' then 'Kritik hata tekrar ortaya çıktı' else 'Yeni kritik hata' end,
            left(rec.title, 200), 1, jsonb_build_object('group_id', rec.id));
          fired := fired + 1;
        end loop;
        -- Bu kural "olay" bildirir; açık uyarılar elle kapatılır (otomatik
        -- kapatılmaz) — v_keep yerine aşağıda temizlik atlanır.
        continue;

      elsif r.metric = 'cleanup_age' then
        select extract(epoch from now() - max(started_at)) / 3600 into v_val
          from public.app_health_cleanup_runs where job = 'nightly' and ok;
        if v_val is null then
          -- Hiç başarılı çalışma yoksa kurulumdan sonraki ilk geceyi bekle.
          select extract(epoch from now() - min(started_at)) / 3600 into v_val
            from public.app_health_cleanup_runs;
        end if;
        if v_val is not null and v_val >= r.threshold then
          perform public._ah_raise_alert(r, r.key, r.label,
            format('Son başarılı temizlik %s saat önce', round(v_val)), round(v_val), '{}');
          v_keep := array[r.key]; fired := fired + 1;
        end if;
      end if;

      perform public._ah_clear_alerts(r.key, v_keep);
    exception when others then
      raise warning 'app_health alert % failed: %', r.key, sqlerrm;
    end;
  end loop;

  -- OTOMATİK KAYNAK HARİTASI (2026-10-17): JS yığınlı yeni grup panelde
  -- açıldığında dosya/satır hazır olsun. Grup başına BİR deneme (harita
  -- yüklenmemişse panelden elle tekrar denenir); turda en fazla 3.
  begin
    for rec in
      select g.id from public.app_error_groups g
       where g.symbolicated is null and g.symbolicate_tried_at is null
         and g.last_seen > now() - interval '2 days'
         and exists (select 1 from public.app_error_events e
                      where e.group_id = g.id and e.source = 'client' and e.stack is not null
                        and e.stack ~ '(jsbundle|\.bundle|address at)')
       order by g.last_seen desc limit 3
    loop
      update public.app_error_groups set symbolicate_tried_at = now() where id = rec.id;
      perform public._ah_edge_call('app-health-symbolicate', jsonb_build_object('group_id', rec.id));
    end loop;
  exception when others then
    raise warning 'app_health auto-symbolicate failed: %', sqlerrm;
  end;
  return jsonb_build_object('fired', fired);
end;
$$;
revoke all on function public.app_health_evaluate_alerts() from public, anon, authenticated;

-- =============================================================================
-- Panel RPC'leri
-- =============================================================================
create or replace function public.app_health_alerts_list(
  p_status text default null, p_limit int default 50, p_offset int default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare out jsonb;
begin
  perform public._ah_guard();
  select jsonb_build_object(
    'total', (select count(*) from public.app_health_alerts where p_status is null or status = p_status),
    'rows', coalesce((select jsonb_agg(to_jsonb(a) - 'acknowledged_by' order by
              case a.status when 'open' then 0 when 'acknowledged' then 1 else 2 end, a.last_triggered_at desc)
             from (select * from public.app_health_alerts
                    where p_status is null or status = p_status
                    order by case status when 'open' then 0 when 'acknowledged' then 1 else 2 end,
                             last_triggered_at desc
                    limit least(greatest(coalesce(p_limit, 50), 1), 200)
                   offset greatest(coalesce(p_offset, 0), 0)) a), '[]')
  ) into out;
  return out;
end;
$$;

create or replace function public.app_health_alert_update(p_id bigint, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare a public.app_health_alerts;
begin
  perform public._ah_guard(true);
  if p_status not in ('acknowledged', 'resolved', 'open') then raise exception 'geçersiz durum'; end if;
  update public.app_health_alerts
     set status = p_status,
         acknowledged_at = case when p_status = 'acknowledged' then now() else acknowledged_at end,
         acknowledged_by = case when p_status = 'acknowledged' then auth.uid() else acknowledged_by end,
         resolved_at = case when p_status = 'resolved' then now() else null end
   where id = p_id
  returning * into a;
  return to_jsonb(a) - 'acknowledged_by';
end;
$$;

create or replace function public.app_health_alert_rules()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public._ah_guard();
  return coalesce((select jsonb_agg(to_jsonb(r) - 'updated_by' order by r.severity, r.key)
                     from public.app_health_alert_rules r), '[]');
end;
$$;

create or replace function public.app_health_alert_rule_update(p_key text, p_patch jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare r public.app_health_alert_rules;
begin
  perform public._ah_guard(true);
  update public.app_health_alert_rules set
    threshold        = coalesce((p_patch->>'threshold')::numeric, threshold),
    window_minutes   = greatest(coalesce((p_patch->>'window_minutes')::int, window_minutes), 0),
    min_sample       = greatest(coalesce((p_patch->>'min_sample')::int, min_sample), 0),
    cooldown_minutes = greatest(coalesce((p_patch->>'cooldown_minutes')::int, cooldown_minutes), 10),
    enabled          = coalesce((p_patch->>'enabled')::boolean, enabled),
    notify_push      = coalesce((p_patch->>'notify_push')::boolean, notify_push),
    severity         = case when p_patch->>'severity' in ('critical', 'warning') then p_patch->>'severity' else severity end,
    updated_at       = now(),
    updated_by       = auth.uid()
  where key = p_key
  returning * into r;
  if not found then raise exception 'kural bulunamadı'; end if;
  return to_jsonb(r) - 'updated_by';
end;
$$;


-- Edge function'ın admin push için okuyacağı uyarı (service_role).
create or replace function public._ah_alert_for_push(p_id bigint)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('alert', to_jsonb(a) - 'acknowledged_by',
           'admins', (select coalesce(jsonb_agg(id), '[]'::jsonb) from public.profiles where role = 'admin' and is_active))
    from public.app_health_alerts a where a.id = p_id
$$;
revoke all on function public._ah_alert_for_push(bigint) from public, anon, authenticated;
grant execute on function public._ah_alert_for_push(bigint) to service_role;

create or replace function public.app_health_export(p jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_from  timestamptz := public._ah_from(p);
  v_to    timestamptz := public._ah_to(p);
  v_admin boolean := public.is_admin();
  v_pp    jsonb := jsonb_build_object('from', public._ah_from(p), 'to', public._ah_to(p));
  v_dfrom date := (public._ah_from(p) at time zone 'Europe/Istanbul')::date;
  v_dto   date := (public._ah_to(p) at time zone 'Europe/Istanbul')::date;
  v_meta   jsonb;
  v_panels jsonb := '{}'::jsonb;
  r_problems jsonb;
  r_warnings jsonb;
  r_performance_events jsonb;
  r_op_problems jsonb;
  r_installs_daily jsonb;
  r_daily_stats jsonb;
  r_alerts jsonb;
  r_alert_rules jsonb;
  r_cleanup_runs jsonb;
  v_ms     jsonb := '{}'::jsonb;
  v_t      timestamptz;
begin
  perform public._ah_guard();
  if v_to - v_from > interval '8 days' then
    raise exception 'en fazla 8 günlük aralık' using errcode = '22023';
  end if;

  -- ⚠️ PARÇALAR AYRI DEĞİŞKENDE, birleştirme EN SONDA bir kez (büyük jsonb'yi
  -- adım adım büyütmek her adımda kopyalar). Parça süreleri meta.build_ms'te.
  v_t := clock_timestamp();
  v_panels := jsonb_build_object(
    'overview', public.app_health_overview(v_pp),
    'perf',     public.app_health_perf(v_pp),
    'games',    public.app_health_games(v_pp),
    'ops',      public.app_health_ops(v_pp),
    'api',      public.app_health_api(v_pp),
    'devices',  public.app_health_devices(v_pp),
    'push',     public.app_health_push(v_pp),
    'alerts',   public.app_health_alerts_list(null, 200, 0));
  v_ms := v_ms || jsonb_build_object('panels', extract(milliseconds from clock_timestamp() - v_t)::int);

  -- SORUNLAR: kritik + hata grupları, her biri aralıktaki olaylarıyla (en
  -- fazla 15, en yenisi önce) ve olay başına otomatik teşhisle.
  v_t := clock_timestamp();
  r_problems := coalesce((
    select jsonb_agg(x.obj order by x.sev desc, x.events desc)
      from (
        select case g.severity when 'critical' then 3 when 'error' then 2 else 1 end sev, a.events,
               (to_jsonb(g) - 'status_changed_by' - 'fingerprint' - 'symbolicate_tried_at')
               || jsonb_build_object(
                    'range_events', a.events, 'range_installs', a.installs, 'range_users', a.users,
                    'range_fatal', a.fatal, 'range_first', a.first_at, 'range_last', a.last_at,
                    'range_versions', a.versions, 'range_update_ids', a.updates, 'range_devices', a.devices,
                    'range_screens', a.screens,
                    'related_in_same_sessions', coalesce((
                       select jsonb_agg(jsonb_build_object('group_id', r.group_id, 'title', g2.title, 'n', r.n) order by r.n desc)
                         from (select o.group_id, count(*) n from public.app_error_events o
                                where o.group_id <> g.id and o.occurred_at between v_from and v_to
                                  and o.session_id in (select e2.session_id from public.app_error_events e2
                                                        where e2.group_id = g.id and e2.occurred_at between v_from and v_to
                                                          and e2.session_id is not null)
                                group by 1 order by 2 desc limit 5) r
                         join public.app_error_groups g2 on g2.id = r.group_id), '[]'::jsonb),
                    'events', coalesce((
                       select jsonb_agg(
                                (to_jsonb(e) - 'user_id' - 'install_id' - 'id' - 'group_id')
                                || jsonb_build_object(
                                     'install_ref', left(md5(e.install_id), 12),
                                     'user_ref', case when e.user_id is not null then left(md5(e.user_id::text), 12) end,
                                     'has_user', e.user_id is not null,
                                     'user_id', case when v_admin then e.user_id end,
                                     'diagnosis', public._ah_diagnose(e))
                                order by e.occurred_at desc)
                         from (select ee.* from public.app_error_events ee
                                where ee.group_id = g.id and ee.occurred_at between v_from and v_to
                                order by ee.occurred_at desc limit 15) e), '[]'::jsonb)) obj
          from (select e.group_id, count(*) events, count(distinct e.install_id) installs,
                       count(distinct e.user_id) users, count(*) filter (where e.fatal) fatal,
                       min(e.occurred_at) first_at, max(e.occurred_at) last_at,
                       array_agg(distinct e.app_version) filter (where e.app_version is not null) versions,
                       array_agg(distinct e.update_id) filter (where e.update_id is not null) updates,
                       array_agg(distinct e.device_model) filter (where e.device_model is not null) devices,
                       array_agg(distinct e.screen) filter (where e.screen is not null) screens
                  from public.app_error_events e
                 where e.occurred_at between v_from and v_to and e.severity <> 'warning'
                 group by e.group_id) a
          join public.app_error_groups g on g.id = a.group_id
         where g.status <> 'ignored') x), '[]'::jsonb);
  v_ms := v_ms || jsonb_build_object('problems', extract(milliseconds from clock_timestamp() - v_t)::int);

  -- Uyarı düzeyi gruplar yalnız özet (panelde varsayılan gizli).
  v_t := clock_timestamp();
  r_warnings := coalesce((
    select jsonb_agg(jsonb_build_object('group_id', g.id, 'title', g.title, 'kind', g.kind, 'category', g.category,
             'status', g.status, 'range_events', a.n, 'range_installs', a.i) order by a.n desc)
      from (select group_id, count(*) n, count(distinct install_id) i from public.app_error_events
             where occurred_at between v_from and v_to and severity = 'warning' group by 1) a
      join public.app_error_groups g on g.id = a.group_id), '[]'::jsonb);
  v_ms := v_ms || jsonb_build_object('warnings', extract(milliseconds from clock_timestamp() - v_t)::int);

  -- Ham performans: açılış, ekran, JS takılması, bellek, oyun oturumları,
  -- native metrik. api (panel api'de toplu), sampled ve op (aşağıda yalnız
  -- sorunlular) ham listeye girmez.
  v_t := clock_timestamp();
  r_performance_events := coalesce((
    select jsonb_agg(
             (to_jsonb(m) - 'install_id' - 'id' - 'metric_id')
             || jsonb_build_object('install_ref', left(md5(m.install_id), 12))
             order by m.occurred_at)
      from public.app_performance_events m
     where m.occurred_at between v_from and v_to
       and m.kind in ('startup', 'screen', 'js_stall', 'memory', 'game', 'native_metric')), '[]'::jsonb);
  v_ms := v_ms || jsonb_build_object('performance_events', extract(milliseconds from clock_timestamp() - v_t)::int);

  v_t := clock_timestamp();
  r_op_problems := coalesce((
    select jsonb_agg(
             (to_jsonb(m) - 'install_id' - 'id' - 'metric_id')
             || jsonb_build_object('install_ref', left(md5(m.install_id), 12))
             order by m.occurred_at)
      from public.app_performance_events m
     where m.occurred_at between v_from and v_to and m.kind = 'op'
       and m.outcome <> 'success' and not public._ah_op_expected(m.outcome, m.code)), '[]'::jsonb);
  v_ms := v_ms || jsonb_build_object('op_problems', extract(milliseconds from clock_timestamp() - v_t)::int);

  v_t := clock_timestamp();
  r_installs_daily := coalesce((
    select jsonb_agg(
             (to_jsonb(d) - 'install_id') || jsonb_build_object('install_ref', left(md5(d.install_id), 12))
             order by d.day, d.install_id)
      from public.app_health_installs_daily d
     where d.day between v_dfrom and v_dto), '[]'::jsonb);
  r_daily_stats := coalesce((
    select jsonb_agg(to_jsonb(s) order by s.day, s.platform, s.app_version)
      from public.app_health_daily_stats s
     where s.day between v_dfrom and v_dto), '[]'::jsonb);
  r_alerts := coalesce((
    select jsonb_agg(to_jsonb(a) - 'acknowledged_by' order by a.last_triggered_at desc)
      from public.app_health_alerts a
     where a.last_triggered_at >= v_from and a.opened_at <= v_to), '[]'::jsonb);
  r_alert_rules := coalesce((
    select jsonb_agg(to_jsonb(r) - 'updated_by' order by r.key)
      from public.app_health_alert_rules r), '[]'::jsonb);
  r_cleanup_runs := coalesce((
    select jsonb_agg(to_jsonb(c) order by c.started_at desc)
      from public.app_health_cleanup_runs c
     where c.started_at between v_from and v_to), '[]'::jsonb);
  v_ms := v_ms || jsonb_build_object('rest', extract(milliseconds from clock_timestamp() - v_t)::int);

  v_meta := jsonb_build_object(
      'product', 'Serenity Cafe mobil uygulaması (Expo SDK 58 / React Native, Hermes, expo-router, iOS + Android). Oyunlar HTML (react-native-webview); arka uç Supabase (RPC + Edge Functions), Expo Push.',
      'source', 'Serenity Panel > Uygulama Sağlığı (supabase app_health_* tabloları)',
      'generated_at', now(),
      'range', jsonb_build_object('from', v_from, 'to', v_to, 'timezone', 'Europe/Istanbul'),
      'is_admin', v_admin,
      'counts', jsonb_build_object(
        'problems', jsonb_array_length(r_problems),
        'problem_events', (select count(*) from public.app_error_events where occurred_at between v_from and v_to and severity <> 'warning'),
        'warning_groups', jsonb_array_length(r_warnings),
        'performance_events', jsonb_array_length(r_performance_events),
        'op_problems', jsonb_array_length(r_op_problems)),
      'build_ms', v_ms,
      'guide', jsonb_build_object(
        'how_to_read', 'Önce problems dizisine bak: her öğe kök nedene göre gruplanmış GERÇEK bir sorun (kritik = çökme / ölümcül donma, hata = kullanıcıyı etkileyen arıza). events: o sorunun olayları, her birinde diagnosis (kural tabanlı olası neden, kesin değil), breadcrumbs (olaydan önceki son adımlar), stack / native (yığın), extra.ctx (olay anı bağlamı). symbolicated: JS yığınının kaynak haritasıyla çözülmüş hali (dosya/satır). related_in_same_sessions: aynı cihaz oturumunda görülen diğer sorunlar (ör. önce donma sonra çökme).',
        'data_policy', 'Yalnız GERÇEK cihazlar (emülatör / simülatör sunucuda reddedilir). Hata OLMAYAN kayıtlar hiç yazılmaz: cihazın ağ kopması / zaman aşımı, oturum ve kullanıcı girdisi kaynaklı 4xx, iş kuralı redleri (süresi dolmuş QR vb.). Bunlar yalnız sayaç olarak panels.api ve panels.ops.expected içinde.',
        'severity', 'critical: uygulama kapandı (JS/native çökme, ANR, OOM) ya da ≥ 5 sn JS donması. error: kullanıcıyı etkileyen arıza (JS hatası, ≥ 2 sn JS donması, ≥ 1,2 sn oyun kare donması, sunucu/şema hatası, beklenmeyen QR reddi). warning: kullanıcıyı doğrudan etkilemeyen (arka planda CPU aşımı vb.) — warnings özetinde.',
        'kinds', 'js_fatal / js_error / render_error / unhandled_promise: JS. native_crash (sinyal + tombstone yığını), java_exception (Android Java/Kotlin istisnası), anr (Android, ana thread ≥ 5 sn), hang / watchdog (iOS), oom (ön planda bellek), unclean_exit (eski binary, native rapor yok). js_hang: JS thread ≥ 2 sn dondu (extra.hang_ms). ui_freeze: oyunda tek kare ≥ 1,2 sn (extra.freeze_ms, extra.game). http_error: sunucu 5xx ya da kod/şema hatası (PGRST202 = fonksiyon yok, 42xxx SQL). issue: uygulamanın kendi tespit ettiği beklenmeyen durum (ör. kamera açılmadı).',
        'extra.ctx', 'Olay anı: up_s uygulama kaç sn açık, screen_s o ekranda kaç sn, app_state, mem_used_mb / mem_avail_mb / mem_low son bellek ölçümü (mem_age_s önce). Native olaylarda yok (önceki süreç).',
        'native', 'Android ApplicationExitInfo / iOS MetricKit raporu: reason, signal, description, memoryKb (PSS), extra.rssKb, extra.abortMessage / faultAddress / thread (tombstone), stack. extra.uptime_s / ran_app: ölen sürecin ömrü ve arayüzü açıp açmadığı.',
        'breadcrumbs', '[{t: epoch ms, c: nav|app|net|op|tap|event|log, m: mesaj, d: veri}] — olaydan önceki en fazla 40 adım. net izleri bağlantı durumunu da gösterir (ağ hatası / zaman aşımı yalnız iz olarak kalır).',
        'raw.performance_events', 'kind=startup (açılış; first_paint_js|interactive_js = JS başlangıcından), screen (rota geçişi ms, örneklemli %20), js_stall (≥ 700 ms takılma, örneklemli), memory (memory_warning), game (oyun oturumu: load_ok, load_ms, duration_s, score), push (bildirim açıldı).',
        'raw.op_problems', 'Kritik işlemlerin (QR yaprak / ücretsiz kahve / kupon, hediye, skor, Günün Çarkı) BEKLENMEYEN sonuçları: failure (istisna), uncertain (bağlantı koptu, işlem sunucuda olmuş olabilir), beklenmeyen rejected. Beklenen sonuçlar panels.ops.ops[].expected_codes içinde sayıdır.',
        'ids', 'install_ref / user_ref takma addır (md5 önek). session_id aynı uygulama oturumunu bağlar. update_id: OTA güncelleme kimliği; is_embedded_launch=true ise mağaza paketi (OTA almamış). runtime_version: OTA uyumluluk sürümü.',
        'known_pitfalls', jsonb_build_array(
          'Açılış süreleri *_js adlıdır: JS başlangıcından ölçülür (native süreç başlangıcı ölçülmez; native sağlık modülü yok).',
          'Eski sürüm (gömülü paket, OTA almamış) cihazlar düzeltilmiş ölçüm mantığını içermeyebilir; update_id ve is_embedded_launch ile ayırın.',
          'Native çökmeler yalnız unclean_exit olarak gelir (uygulamada native sağlık modülü yok: ANR / OOM / sinyal ayrımı yapılamaz).',
          'exit_other (Android REASON_OTHER) çökme değildir; kaydırarak kapatma sunucuda hiç yazılmaz.'
        )
      )
    );

  return jsonb_build_object('meta', v_meta, 'problems', r_problems, 'panels', v_panels, 'raw', jsonb_build_object(
    'warnings', r_warnings,
    'performance_events', r_performance_events,
    'op_problems', r_op_problems,
    'installs_daily', r_installs_daily,
    'daily_stats', r_daily_stats,
    'alerts', r_alerts,
    'alert_rules', r_alert_rules,
    'cleanup_runs', r_cleanup_runs));
end;
$$;


-- =============================================================================
-- ZAMANLANMIŞ İŞLER
-- =============================================================================
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    -- 00:17 UTC = 03:17 TSİ: dünün özeti + ham kayıtların 7 günden eskisi silinir.
    perform cron.schedule('app-health-nightly', '17 0 * * *', 'select public.app_health_nightly()');
    -- Uyarı kuralları + yeni JS gruplarının otomatik kaynak haritası.
    perform cron.schedule('app-health-alerts', '*/10 * * * *', 'select public.app_health_evaluate_alerts()');
  end if;
end $$;

-- =============================================================================
-- FONKSİYON YETKİLERİ
-- =============================================================================
-- Platform migration'ı varsayılan EXECUTE'u kaldırdı; açılması gerekenler burada.
revoke execute on function
  public._ah_scrub(text), public._ah_norm(text), public._ah_int(jsonb), public._ah_ts(text), public._ah_crumbs(jsonb),
  public._ah_from(jsonb), public._ah_to(jsonb),
  public._ah_match(jsonb, text, text, text, text, text, text, text, text, text, text),
  public._ah_hist_pct(numeric[], numeric), public._ah_hist_sum_state(numeric[], jsonb), public._ah_ver_key(text),
  public._ah_guard(boolean), public._ah_min_sample(), public._ah_visible(jsonb, text), public._ah_op_expected(text, text),
  public.app_health_nightly(), public._ah_compute_daily(date)
from public, anon, authenticated;

-- Mobil uygulama: oturum açmadan da (giriş ekranındaki çökme) kayıt yazabilir.
grant execute on function public.app_health_ingest(jsonb) to anon, authenticated;

-- Panel RPC'leri (her biri _ah_guard ile app_health yetkisini kontrol eder).
grant execute on function
  public.app_health_overview(jsonb),
  public.app_health_issues(jsonb, text, int, int),
  public.app_health_issue(bigint, int),
  public.app_health_set_status(bigint, text, text),
  public.app_health_perf(jsonb),
  public.app_health_api(jsonb),
  public.app_health_games(jsonb),
  public.app_health_ops(jsonb),
  public.app_health_push(jsonb),
  public.app_health_devices(jsonb),
  public.app_health_filter_options(),
  public.app_health_alerts_list(text, int, int),
  public.app_health_alert_update(bigint, text),
  public.app_health_alert_rules(),
  public.app_health_alert_rule_update(text, jsonb),
  public.app_health_export(jsonb)
to authenticated;

-- Edge function'lar (servis rolü).
grant execute on function
  public.app_health_server_error(text, text, text, text, int, uuid, jsonb),
  public._ah_alert_for_push(bigint),
  public.app_health_evaluate_alerts(),
  public.app_health_nightly()
to service_role;
