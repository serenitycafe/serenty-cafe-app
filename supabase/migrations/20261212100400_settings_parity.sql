-- =============================================================================
-- Koordinat paneliyle eşitlik — Ayarlar: Sadakat, Doğum Günü, Mekânda süresi
-- =============================================================================
-- Panel: Ayarlar → Görünüm › Açılış & Karşılama, Sadakat & Kampanya › Sadakat / Doğum Günü /
-- Kampanya, Hatırlatma Notu, Sürüm. Mobil uygulama aynı ayarları okur.
--
-- app_settings anahtarları (hepsi is_public = true; panel ilk kayıtta oluşturur):
--   splash.config        { image_url, duration_ms, background_color }   → açılış görseli
--   onboarding.config    { enabled, show_skip, auth_title, labels{}, slides[] } → karşılama
--   campaign.timed       { active, title, text, emoji, startHour, endHour, days[] } → saatli kampanya
--   kasa.staff_note      { text }                                       → QR ekranı hatırlatma notu
--   app.ota              { critical_after }                             → kritik OTA güncellemesi
--   loyalty.free_per_card  kart dolunca verilecek ücretsiz kahve (1…10)  — set_loyalty_config yazar
--   referral.max_stamps    bir kişinin davetlerden kazanabileceği toplam yaprak (0 = sınırsız)
--   birthday.enabled / birthday.min_account_age_days / birthday.min_total_coffees
--
-- Bu dosyada (Koordinat karşılıkları):
--   loyalty_custom_threshold + loyalty_versioning → set_loyalty_config / sürüm geçmişi / geri alma,
--     _add_stamps kart başına N ücretsiz kahve verir (create or replace).
--   referral_antifraud → davet tavanı (_add_stamps içinde, davet eden tarafta).
--   qr_presence → presence_settings + qr_presence() / my_presence().
--   birthday + birthday_antifraud + birthday_uygunluk_duzeltme → birthday_rewards, uygunluk,
--     claim_birthday_qr (kasa QR'ı ile pasta), run_birthday_greetings (create or replace),
--     doğum tarihi kilidi.
--
-- ⚠️ Yeniden tanımlanan ortak fonksiyonlar: public._add_stamps, public.run_birthday_greetings.
--    Genişletilen CHECK kısıtları (varsa mevcut listeye 'birthday' eklenir, liste korunur):
--    qr_tokens.used_action, loyalty_events.kind.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 0. CHECK kısıtlarına 'birthday' değeri ekle (mevcut değer listesi korunur)
-- -----------------------------------------------------------------------------
do $$
declare
  r record;
  v_def text;
begin
  for r in
    select c.conname, c.conrelid::regclass as tbl
      from pg_constraint c
     where c.contype = 'c'
       and ((c.conrelid = 'public.qr_tokens'::regclass and pg_get_constraintdef(c.oid) like '%used_action%')
         or (c.conrelid = 'public.loyalty_events'::regclass and pg_get_constraintdef(c.oid) like '%kind%'))
  loop
    select pg_get_constraintdef(c.oid) into v_def from pg_constraint c where c.conname = r.conname and c.conrelid = r.tbl;
    if v_def not like '%''birthday''%' and v_def like '%]))%' then
      v_def := regexp_replace(v_def, '\]\)\)', ', ''birthday''::text]))');
      execute format('alter table %s drop constraint %I', r.tbl, r.conname);
      execute format('alter table %s add constraint %I %s', r.tbl, r.conname, v_def);
    end if;
  end loop;
end $$;

-- =============================================================================
-- 1. SADAKAT — kart kuralı (eşik + kart başına ücretsiz kahve), sürüm geçmişi
-- =============================================================================
create or replace function public.loyalty_stamp_goal()
returns int language sql stable security definer set search_path = '' as $$
  select least(50, greatest(1, public.setting_int('loyalty.stamp_goal', 8)))
$$;

create or replace function public.loyalty_free_per_card()
returns int language sql stable security definer set search_path = '' as $$
  select least(10, greatest(1, public.setting_int('loyalty.free_per_card', 1)))
$$;
grant execute on function public.loyalty_stamp_goal(), public.loyalty_free_per_card() to anon, authenticated;

-- Yaprak ekler; kart dolunca kart başına loyalty.free_per_card ücretsiz kahve verir.
-- Davet eden tarafın ödülü (title 'Davet ödülü') referral.max_stamps tavanına tabidir.
create or replace function public._add_stamps(p_user uuid, p_count int, p_kind text, p_title text, p_desc text,
  p_staff uuid default null, p_ref text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_goal int := public.loyalty_stamp_goal();
  v_free int := public.loyalty_free_per_card();
  v_count int := coalesce(p_count, 0);
  v_cap int;
  v_got int;
  a public.loyalty_accounts;
  v_total int;
  v_earned int;
begin
  select * into a from public.loyalty_accounts where user_id = p_user for update;
  if not found then
    insert into public.loyalty_accounts (user_id) values (p_user) returning * into a;
  end if;

  -- Davet tavanı (istismar koruması): davet edenin davetlerden kazandığı toplam yaprak.
  if p_kind = 'referral' and p_title = 'Davet ödülü' and v_count > 0 then
    v_cap := greatest(0, public.setting_int('referral.max_stamps', 10));
    if v_cap > 0 then
      select coalesce(sum(e.stamps_delta), 0) into v_got
        from public.loyalty_events e
       where e.user_id = p_user and e.kind = 'referral' and e.title = 'Davet ödülü';
      v_count := least(v_count, greatest(0, v_cap - v_got));
    end if;
  end if;

  if v_count <= 0 then
    return jsonb_build_object('stamps', a.stamps, 'rewards', a.rewards, 'rewards_earned', 0, 'goal', v_goal);
  end if;
  v_total := a.stamps + v_count;
  v_earned := (v_total / v_goal) * v_free;
  update public.loyalty_accounts
     set stamps = v_total % v_goal, rewards = rewards + v_earned
   where user_id = p_user
  returning * into a;

  insert into public.loyalty_events (user_id, kind, stamps_delta, title, description, staff_id, ref)
  values (p_user, p_kind, v_count, p_title, p_desc, p_staff, p_ref);
  if v_earned > 0 then
    insert into public.loyalty_events (user_id, kind, rewards_delta, title, description, staff_id, ref)
    values (p_user, 'reward_earned', v_earned, 'Kartın doldu',
      case when v_earned = 1 then '1 kahve hediye tanımlandı' else v_earned || ' kahve hediye tanımlandı' end,
      p_staff, p_ref);
  end if;
  return jsonb_build_object('stamps', a.stamps, 'rewards', a.rewards, 'rewards_earned', v_earned, 'goal', v_goal);
end $$;
revoke all on function public._add_stamps(uuid, int, text, text, text, uuid, text) from public, anon, authenticated;

-- Sürüm geçmişi: her eşik değişiminden ÖNCEKİ kural ve tüm kartların anlık görüntüsü.
create table if not exists public.loyalty_versions (
  id bigint generated always as identity primary key,
  stamps_per_card int not null,
  free_per_card int not null,
  next_stamps_per_card int,
  next_free_per_card int,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  snapshot_rows int not null default 0,
  restored_at timestamptz,
  restored_by uuid references auth.users (id) on delete set null,
  note text
);
create table if not exists public.loyalty_version_rows (
  version_id bigint not null references public.loyalty_versions (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  stamps int not null,
  rewards int not null,
  primary key (version_id, user_id)
);
alter table public.loyalty_versions enable row level security;
alter table public.loyalty_version_rows enable row level security;
revoke all on public.loyalty_versions, public.loyalty_version_rows from anon, authenticated;

create or replace function public._loyalty_snapshot(p_next_stamps int default null, p_next_free int default null, p_note text default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_id bigint; v_rows int;
begin
  insert into public.loyalty_versions (stamps_per_card, free_per_card, next_stamps_per_card, next_free_per_card, created_by, note)
  values (public.loyalty_stamp_goal(), public.loyalty_free_per_card(), p_next_stamps, p_next_free, auth.uid(), left(p_note, 200))
  returning id into v_id;
  insert into public.loyalty_version_rows (version_id, user_id, stamps, rewards)
  select v_id, a.user_id, a.stamps, a.rewards from public.loyalty_accounts a;
  get diagnostics v_rows = row_count;
  update public.loyalty_versions set snapshot_rows = v_rows where id = v_id;
  return v_id;
end $$;
revoke all on function public._loyalty_snapshot(int, int, text) from public, anon, authenticated;

create or replace function public._loyalty_write_rule(p_goal int, p_free int)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.app_settings (key, value, is_public, description, updated_by)
  values ('loyalty.stamp_goal', to_jsonb(p_goal), true, 'Ücretsiz kahve için yaprak', auth.uid()),
         ('loyalty.free_per_card', to_jsonb(p_free), true, 'Kart dolunca verilecek ücretsiz kahve', auth.uid())
  on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by;
end $$;
revoke all on function public._loyalty_write_rule(int, int) from public, anon, authenticated;

-- Kart kuralını değiştirir. Eşik değişirse mevcut yapraklar oranı korunarak dönüştürülür
-- (ceil(n × yeni / eski); dolan kartlar ücretsiz kahveye çevrilir) ve önce sürüm kaydı alınır.
create or replace function public.set_loyalty_config(p_stamps_per_card int, p_free_per_card int default 1, p_dry_run boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_old int := public.loyalty_stamp_goal();
  v_old_free int := public.loyalty_free_per_card();
  v_new int := p_stamps_per_card;
  v_free int := coalesce(p_free_per_card, 1);
  v_changed boolean;
  v_affected int := 0;
  v_freed int := 0;
  v_version bigint;
begin
  if not public.has_panel_perm_any(array['loyalty', 'settings'], true) then
    return jsonb_build_object('success', false, 'message', 'Yetkisiz işlem');
  end if;
  if v_new is null or v_new < 1 or v_new > 50 then
    return jsonb_build_object('success', false, 'message', 'Kahve sayısı 1 ile 50 arasında olmalı');
  end if;
  if v_free < 1 or v_free > 10 then
    return jsonb_build_object('success', false, 'message', 'Ücretsiz kahve sayısı 1 ile 10 arasında olmalı');
  end if;
  v_changed := v_old is distinct from v_new;

  if p_dry_run then
    if v_changed then
      select count(*), coalesce(sum((ceil(a.stamps::numeric * v_new / v_old)::int / v_new) * v_free), 0)
        into v_affected, v_freed
        from public.loyalty_accounts a where a.stamps > 0;
    end if;
    return jsonb_build_object('success', true, 'dry_run', true, 'changed', v_changed,
      'previous_stamps_per_card', v_old, 'stamps_per_card', v_new, 'free_per_card', v_free,
      'users_updated', v_affected, 'free_coffees_granted', v_freed,
      'message', case when v_changed then v_affected || ' kullanıcının yaprağı dönüşecek, ' || v_freed || ' ücretsiz kahve tanımlanacak'
                      else 'Eşik değişmiyor — yapraklara dokunulmayacak' end);
  end if;

  if v_changed then
    v_version := public._loyalty_snapshot(v_new, v_free, 'Eşik ' || v_old || ' → ' || v_new);
  end if;
  perform public._loyalty_write_rule(v_new, v_free);

  if v_changed then
    with scaled as (
      select a.user_id, a.stamps as old_stamps, ceil(a.stamps::numeric * v_new / v_old)::int as raw
        from public.loyalty_accounts a where a.stamps > 0
    ), upd as (
      update public.loyalty_accounts a
         set stamps = s.raw % v_new, rewards = a.rewards + (s.raw / v_new) * v_free
        from scaled s
       where a.user_id = s.user_id
      returning a.user_id, s.old_stamps, a.stamps as new_stamps, (s.raw / v_new) * v_free as earned
    ), ev as (
      insert into public.loyalty_events (user_id, kind, stamps_delta, rewards_delta, title, description, staff_id, ref)
      select u.user_id, 'admin_adjust', u.new_stamps - u.old_stamps, u.earned, 'Kart kuralı değişti',
             'Kart ' || v_old || ' → ' || v_new || ' yaprak: ' || u.old_stamps || '/' || v_old || ' → ' || u.new_stamps || '/' || v_new
               || case when u.earned > 0 then ' + ' || u.earned || ' ücretsiz kahve' else '' end,
             auth.uid(), 'loyalty_version:' || v_version
        from upd u
      returning rewards_delta
    )
    select count(*), coalesce(sum(rewards_delta), 0) into v_affected, v_freed from ev;
  end if;

  perform public.log_admin_action('set_loyalty_config', 'app_settings', 'loyalty.stamp_goal',
    jsonb_build_object('from', v_old, 'to', v_new, 'free_from', v_old_free, 'free_to', v_free,
      'users_updated', v_affected, 'free_coffees_granted', v_freed, 'version_id', v_version));

  return jsonb_build_object('success', true, 'changed', v_changed, 'version_id', v_version,
    'stamps_per_card', v_new, 'free_per_card', v_free,
    'previous_stamps_per_card', v_old, 'previous_free_per_card', v_old_free,
    'users_updated', v_affected, 'free_coffees_granted', v_freed,
    'message', case when v_changed then 'Sadakat kuralı güncellendi: ' || v_new || ' kahve = ' || v_free || ' ücretsiz kahve'
                    else 'Ayar kaydedildi — eşik değişmediği için yapraklara dokunulmadı' end);
end $$;
revoke all on function public.set_loyalty_config(int, int, boolean) from public, anon;
grant execute on function public.set_loyalty_config(int, int, boolean) to authenticated;

-- Bir sürüme geri dön: kayıtlı yaprak / ücretsiz kahve sayıları aynen geri yazılır (ters ölçekleme değil).
create or replace function public.restore_loyalty_version(p_version_id bigint, p_dry_run boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v public.loyalty_versions;
  v_restore int := 0;
  v_gone int := 0;
  v_undo bigint;
begin
  if not public.has_panel_perm_any(array['loyalty', 'settings'], true) then
    return jsonb_build_object('success', false, 'message', 'Yetkisiz işlem');
  end if;
  select * into v from public.loyalty_versions where id = p_version_id;
  if not found then
    return jsonb_build_object('success', false, 'message', 'Sürüm bulunamadı');
  end if;
  select count(*) filter (where a.user_id is not null and (a.stamps <> r.stamps or a.rewards <> r.rewards)),
         count(*) filter (where a.user_id is null)
    into v_restore, v_gone
    from public.loyalty_version_rows r
    left join public.loyalty_accounts a on a.user_id = r.user_id
   where r.version_id = p_version_id;

  if p_dry_run then
    return jsonb_build_object('success', true, 'dry_run', true, 'version_id', p_version_id,
      'stamps_per_card', v.stamps_per_card, 'free_per_card', v.free_per_card,
      'users_to_restore', v_restore, 'users_gone', v_gone,
      'message', v_restore || ' kullanıcının yaprak/ücretsiz kahvesi ' || v.stamps_per_card || '''lik sürüme dönecek');
  end if;

  v_undo := public._loyalty_snapshot(v.stamps_per_card, v.free_per_card, 'Geri alma öncesi — hedef sürüm #' || p_version_id);
  perform public._loyalty_write_rule(v.stamps_per_card, v.free_per_card);

  with upd as (
    update public.loyalty_accounts a
       set stamps = r.stamps, rewards = r.rewards
      from public.loyalty_version_rows r
     where r.version_id = p_version_id and a.user_id = r.user_id
       and (a.stamps <> r.stamps or a.rewards <> r.rewards)
    returning a.user_id, r.stamps as new_stamps, r.rewards as new_rewards
  ), old as (
    select vr.user_id, vr.stamps, vr.rewards from public.loyalty_version_rows vr where vr.version_id = v_undo
  )
  insert into public.loyalty_events (user_id, kind, stamps_delta, rewards_delta, title, description, staff_id, ref)
  select u.user_id, 'admin_adjust', u.new_stamps - o.stamps, u.new_rewards - o.rewards, 'Sadakat sürümü geri alındı',
         v.stamps_per_card || ' kahvelik sürüme dönüldü', auth.uid(), 'loyalty_version:' || p_version_id
    from upd u join old o on o.user_id = u.user_id;

  update public.loyalty_versions set restored_at = now(), restored_by = auth.uid() where id = p_version_id;
  perform public.log_admin_action('restore_loyalty_version', 'loyalty_version', p_version_id::text,
    jsonb_build_object('users_restored', v_restore, 'undo_version_id', v_undo));

  return jsonb_build_object('success', true, 'version_id', p_version_id, 'undo_version_id', v_undo,
    'stamps_per_card', v.stamps_per_card, 'free_per_card', v.free_per_card,
    'users_restored', v_restore, 'users_gone', v_gone,
    'message', v_restore || ' kullanıcı ' || v.stamps_per_card || ' kahvelik sürüme döndürüldü');
end $$;
revoke all on function public.restore_loyalty_version(bigint, boolean) from public, anon;
grant execute on function public.restore_loyalty_version(bigint, boolean) to authenticated;

create or replace function public.list_loyalty_versions(p_limit int default 20)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_out jsonb;
begin
  if not public.has_panel_perm_any(array['loyalty', 'settings']) then
    return jsonb_build_object('success', false, 'message', 'Yetkisiz işlem');
  end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.id desc), '[]'::jsonb) into v_out
    from (
      select v.id, v.stamps_per_card, v.free_per_card, v.next_stamps_per_card, v.next_free_per_card,
             v.snapshot_rows, v.created_at, v.restored_at, v.note,
             coalesce(nullif(trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''), p.email, '—') as created_by_name
        from public.loyalty_versions v
        left join public.profiles p on p.id = v.created_by
       order by v.id desc
       limit greatest(1, least(100, coalesce(p_limit, 20)))
    ) x;
  return jsonb_build_object('success', true, 'versions', v_out);
end $$;
revoke all on function public.list_loyalty_versions(int) from public, anon;
grant execute on function public.list_loyalty_versions(int) to authenticated;

-- Başlangıç sürümü (geri dönülebilecek ilk nokta).
do $$
begin
  if not exists (select 1 from public.loyalty_versions) then
    perform public._loyalty_snapshot(null, null, 'Başlangıç sürümü — versiyonlama kurulumu');
  end if;
end $$;

-- =============================================================================
-- 2. MEKÂNDA — QR okutan müşteri N dakika "mekânda" sayılır
-- =============================================================================
create table if not exists public.presence_settings (
  singleton boolean primary key default true check (singleton),
  window_minutes int not null default 120 check (window_minutes between 15 and 720),
  updated_at timestamptz not null default now()
);
insert into public.presence_settings (singleton) values (true) on conflict (singleton) do nothing;
alter table public.presence_settings enable row level security;
drop policy if exists presence_settings_read on public.presence_settings;
create policy presence_settings_read on public.presence_settings for select to authenticated using (true);
drop policy if exists presence_settings_write on public.presence_settings;
create policy presence_settings_write on public.presence_settings for update to authenticated
  using (public.has_panel_perm_any(array['settings', 'loyalty'], true))
  with check (public.has_panel_perm_any(array['settings', 'loyalty'], true));
revoke all on public.presence_settings from anon, authenticated;
grant select, update (window_minutes, updated_at) on public.presence_settings to authenticated;
drop trigger if exists presence_settings_audit on public.presence_settings;
create trigger presence_settings_audit after update on public.presence_settings
  for each row execute function public.audit_row_change();

-- Ad maskesi: ilk ve son kelimenin baş harfi açık ("Ayşe Yılmaz" → A*** Y*****). Türkçe i/ı duyarlı.
create or replace function public.mask_name(p_first text, p_last text)
returns text language sql immutable set search_path = '' as $$
  with w as (
    select x.w, x.n, count(*) over () as total
      from regexp_split_to_table(btrim(coalesce(p_first, '') || ' ' || coalesce(p_last, '')), '\s+') with ordinality as x(w, n)
     where btrim(x.w) <> ''
  )
  select coalesce(nullif(string_agg(
      case left(w.w, 1) when 'i' then 'İ' when 'ı' then 'I' else upper(left(w.w, 1)) end
        || repeat('*', greatest(char_length(w.w) - 1, 0)), ' ' order by w.n), ''), 'Bir müdavim')
    from w where w.n = 1 or w.n = w.total
$$;

-- Son N dakikada kasada QR okutmuş (yaprak / ücretsiz kahve) müşteriler — yalnız maskeli ad.
create or replace function public.qr_presence()
returns table (initials text, last_seen_at timestamptz, is_me boolean)
language sql stable security definer set search_path = '' as $$
  select public.mask_name(p.first_name, p.last_name), max(e.created_at), (e.user_id = auth.uid())
    from public.loyalty_events e
    join public.profiles p on p.id = e.user_id
   where e.created_at > now() - make_interval(mins => (select s.window_minutes from public.presence_settings s where s.singleton))
     and e.kind in ('purchase', 'reward_redeemed')
     and e.ref like 'qr:%'
     and p.is_active and p.role = 'customer'
     and auth.uid() is not null
   group by e.user_id, p.first_name, p.last_name
   order by 2 desc
   limit 200
$$;
revoke all on function public.qr_presence() from public, anon;
grant execute on function public.qr_presence() to authenticated;

create or replace function public.my_presence()
returns jsonb language sql stable security definer set search_path = '' as $$
  with w as (select s.window_minutes as m from public.presence_settings s where s.singleton),
  live as (
    select e.user_id, max(e.created_at) as seen
      from public.loyalty_events e
      join public.profiles p on p.id = e.user_id
      cross join w
     where e.created_at > now() - make_interval(mins => w.m)
       and e.kind in ('purchase', 'reward_redeemed') and e.ref like 'qr:%'
       and p.is_active and p.role = 'customer'
     group by e.user_id
  ),
  me as (select seen from live where user_id = auth.uid())
  select jsonb_build_object(
    'active', exists (select 1 from me),
    'last_seen_at', (select seen from me),
    'expires_at', (select seen + make_interval(mins => (select m from w)) from me),
    'people', (select count(*) from live),
    'window_minutes', (select m from w))
  where auth.uid() is not null
$$;
revoke all on function public.my_presence() from public, anon;
grant execute on function public.my_presence() to authenticated;

-- =============================================================================
-- 3. DOĞUM GÜNÜ İKRAMI — hak, uygunluk (suistimal koruması), kasada QR ile teslim
-- =============================================================================
-- birthday.enabled yoksa eski anahtara (loyalty.birthday_notification, varsayılan açık) düşer:
-- Serenity'nin bugünkü davranışı (doğum günü bildirimi + ikram) korunur.
create or replace function public.birthday_enabled()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select (s.value #>> '{}')::boolean from public.app_settings s where s.key = 'birthday.enabled' and jsonb_typeof(s.value) = 'boolean'),
    public.setting_bool('loyalty.birthday_notification', true))
$$;
create or replace function public.birthday_min_account_age_days()
returns int language sql stable security definer set search_path = '' as $$
  select greatest(0, least(365, public.setting_int('birthday.min_account_age_days', 30)))
$$;
create or replace function public.birthday_min_total_coffees()
returns int language sql stable security definer set search_path = '' as $$
  select greatest(0, least(100, public.setting_int('birthday.min_total_coffees', 3)))
$$;
grant execute on function public.birthday_enabled(), public.birthday_min_account_age_days(), public.birthday_min_total_coffees()
  to anon, authenticated;

-- Bu yılki doğum günü (29 Şubat → artık olmayan yılda 28 Şubat).
create or replace function public._birthday_this_year(p_birth date, p_today date)
returns date language plpgsql immutable set search_path = '' as $$
begin
  return make_date(extract(year from p_today)::int, extract(month from p_birth)::int, extract(day from p_birth)::int);
exception when others then
  return make_date(extract(year from p_today)::int, 2, 28);
end $$;

create table if not exists public.birthday_rewards (
  user_id uuid not null references public.profiles (id) on delete cascade,
  year int not null,
  birth_day date not null,
  granted_at timestamptz not null default now(),
  redeemed_at timestamptz,
  redeemed_token text,
  primary key (user_id, year)
);
create index if not exists birthday_rewards_day_idx on public.birthday_rewards (birth_day) where redeemed_at is null;
alter table public.birthday_rewards enable row level security;
drop policy if exists birthday_rewards_read on public.birthday_rewards;
create policy birthday_rewards_read on public.birthday_rewards for select to authenticated
  using (user_id = auth.uid() or public.has_panel_perm_any(array['customers', 'loyalty']));
revoke all on public.birthday_rewards from anon, authenticated;
grant select on public.birthday_rewards to authenticated;

-- Suistimal koruması: hesap yaşı (doğum gününe göre) + toplam kahve.
create or replace function public.birthday_eligibility(p_user uuid, p_bday date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_min_age int := public.birthday_min_account_age_days();
  v_min_cof int := public.birthday_min_total_coffees();
  v_created date;
  v_total int;
  v_age int;
begin
  select (p.created_at at time zone 'Europe/Istanbul')::date, coalesce(a.total_coffee, 0)
    into v_created, v_total
    from public.profiles p left join public.loyalty_accounts a on a.user_id = p.id
   where p.id = p_user;
  if not found then
    return jsonb_build_object('eligible', false, 'reason', 'no_profile');
  end if;
  v_age := p_bday - v_created;
  if v_min_age > 0 and v_age < v_min_age then
    return jsonb_build_object('eligible', false, 'reason', 'account_too_new', 'account_age_days', v_age, 'required_days', v_min_age);
  end if;
  if v_min_cof > 0 and v_total < v_min_cof then
    return jsonb_build_object('eligible', false, 'reason', 'not_enough_coffees', 'total_coffees', v_total, 'required_coffees', v_min_cof);
  end if;
  return jsonb_build_object('eligible', true, 'account_age_days', v_age, 'total_coffees', v_total);
end $$;
revoke all on function public.birthday_eligibility(uuid, date) from public, anon, authenticated;

create or replace function public._birthday_notify(p_user uuid, p_first text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.notify_user(p_user, 'loyalty',
    'İyi ki doğdun' || coalesce(' ' || nullif(trim(p_first), ''), '') || '! 🎂',
    'Serenity ailesi olarak doğum gününü kutlarız! İkramın bizden: uğradığında kasadaki QR''ı okut ve '
      || '"Doğum günü ikramı"nı seç. Bu ikram yalnızca bugün geçerli.', '/scan?mode=birthday');
end $$;
revoke all on function public._birthday_notify(uuid, text) from public, anon, authenticated;

-- Uygulama açılışında: bugün doğum günüyse ve şartları sağlıyorsa hak tanınır (cron'dan önce de).
-- Şartı sağlamayana is_birthday = false döner → uygulamada kutlama çıkmaz.
create or replace function public.get_my_birthday_reward()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  p public.profiles;
  v_today date := public.tr_today();
  v_bday date;
  v_elig jsonb;
  v_ins int := 0;
  r public.birthday_rewards;
begin
  if v_user is null or not public.birthday_enabled() then
    return jsonb_build_object('is_birthday', false, 'has_reward', false);
  end if;
  select * into p from public.profiles where id = v_user and is_active;
  if not found or p.birth_date is null then
    return jsonb_build_object('is_birthday', false, 'has_reward', false);
  end if;
  v_bday := public._birthday_this_year(p.birth_date, v_today);
  if v_bday <> v_today then
    return jsonb_build_object('is_birthday', false, 'has_reward', false);
  end if;
  v_elig := public.birthday_eligibility(v_user, v_bday);
  if not (v_elig ->> 'eligible')::boolean then
    return jsonb_build_object('is_birthday', false, 'has_reward', false, 'ineligible_reason', v_elig ->> 'reason');
  end if;
  insert into public.birthday_rewards (user_id, year, birth_day)
  values (v_user, extract(year from v_today)::int, v_bday)
  on conflict (user_id, year) do nothing;
  get diagnostics v_ins = row_count;
  select * into r from public.birthday_rewards where user_id = v_user and year = extract(year from v_today)::int;
  if v_ins > 0 then
    perform public._birthday_notify(v_user, p.first_name);
  end if;
  return jsonb_build_object(
    'is_birthday', true,
    'has_reward', r.redeemed_at is null and r.birth_day = v_today,
    'redeemed', r.redeemed_at is not null,
    'first_name', coalesce(p.first_name, ''),
    'age', extract(year from age(v_today, p.birth_date))::int);
end $$;
revoke all on function public.get_my_birthday_reward() from public, anon;
grant execute on function public.get_my_birthday_reward() to authenticated;

-- Müşteri kasadaki QR'ı "Doğum günü ikramı" seçerek okuttu. Yaprak eklenmez; sonuç kasaya düşer.
create or replace function public.claim_birthday_qr(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public._require_user();
  t public.qr_tokens;
  p public.profiles;
  r public.birthday_rewards;
  v_today date := public.tr_today();
  v_year int := extract(year from public.tr_today())::int;
begin
  if not public._rate_ok(v_user, 'qr_claim', 20, interval '1 minute') then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;
  if not public.birthday_enabled() then
    return jsonb_build_object('ok', false, 'code', 'birthday_disabled');
  end if;
  if p_token is null or p_token !~ '^[A-Za-z0-9]{20,40}$' then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  select * into t from public.qr_tokens where token = p_token for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if t.used_at is not null then
    return jsonb_build_object('ok', false, 'code', case when t.used_by = v_user then 'already_yours' else 'used' end);
  end if;
  if t.cancelled_at is not null or t.expires_at <= now() then
    return jsonb_build_object('ok', false, 'code', 'expired');
  end if;

  -- Hak henüz tanınmadıysa (uygulama açılmadan kasaya gelindi) burada tanınır.
  perform public.get_my_birthday_reward();
  select * into r from public.birthday_rewards where user_id = v_user and year = v_year for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'no_birthday_reward');
  end if;
  if r.redeemed_at is not null then
    return jsonb_build_object('ok', false, 'code', 'birthday_used');
  end if;
  if r.birth_day <> v_today then
    return jsonb_build_object('ok', false, 'code', 'birthday_not_today');
  end if;

  select * into p from public.profiles where id = v_user;
  update public.birthday_rewards set redeemed_at = now(), redeemed_token = left(p_token, 8)
   where user_id = v_user and year = v_year;
  update public.qr_tokens set used_at = now(), used_by = v_user, used_action = 'birthday',
    used_label = left(public.short_name(p.first_name, p.last_name) || ' · 🎂 Doğum günü pastası', 160)
   where token = p_token;
  insert into public.loyalty_events (user_id, kind, title, description, staff_id, ref)
  values (v_user, 'birthday', 'Doğum günü ikramı', v_year || ' doğum günü pastası ikramı', t.created_by, 'qr:' || left(p_token, 8));
  perform public.notify_user(v_user, 'loyalty', 'İyi ki doğdun! 🎂',
    'Pastan hazır, afiyet olsun! Doğum gününü Serenity''de kutladığın için teşekkür ederiz.', '/history');
  return jsonb_build_object('ok', true, 'mode', 'birthday');
end $$;
revoke all on function public.claim_birthday_qr(text) from public, anon;
grant execute on function public.claim_birthday_qr(text) to authenticated;

-- Günlük iş (run_daily → 09:00 TR): bugün doğum günü olan UYGUN üyelere hak + tek bildirim.
create or replace function public.run_birthday_greetings()
returns int language plpgsql security definer set search_path = '' as $$
declare
  r record;
  n int := 0;
  v_ins int;
  v_today date := public.tr_today();
  v_year int := extract(year from public.tr_today())::int;
begin
  if not public.birthday_enabled() then
    return 0;
  end if;
  for r in
    select p.id, p.first_name from public.profiles p
     where p.is_active and p.role = 'customer' and p.birth_date is not null
       and public._birthday_this_year(p.birth_date, v_today) = v_today
  loop
    if not (public.birthday_eligibility(r.id, v_today) ->> 'eligible')::boolean then
      continue;
    end if;
    insert into public.birthday_rewards (user_id, year, birth_day) values (r.id, v_year, v_today)
    on conflict (user_id, year) do nothing;
    get diagnostics v_ins = row_count;
    if v_ins = 0 then
      continue;
    end if;
    perform public._birthday_notify(r.id, r.first_name);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.run_birthday_greetings() from public, anon, authenticated;

-- Doğum tarihi bir kez girildikten sonra müşteri tarafından değiştirilemez (her gün pasta almayı engeller).
-- Panelde müşteri düzenleme yetkisi olan personel ve sunucu işleri (auth.uid() yok) değiştirebilir.
create or replace function public.lock_birth_date()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.birth_date is null or new.birth_date is not distinct from old.birth_date then
    return new;
  end if;
  if auth.uid() is null or public.has_panel_perm('customers', true) then
    return new;
  end if;
  new.birth_date := old.birth_date;
  return new;
end $$;
drop trigger if exists profiles_lock_birth_date on public.profiles;
create trigger profiles_lock_birth_date before update of birth_date on public.profiles
  for each row execute function public.lock_birth_date();
