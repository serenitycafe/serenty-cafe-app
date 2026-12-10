-- =============================================================================
-- Serenity Cafe — 01 · Çekirdek: yardımcılar, ayarlar, profiller, panel yetkileri, denetim kaydı
-- =============================================================================
-- Güvenlik ilkeleri (tüm migration'lar için geçerli):
--   * Her tabloda RLS açıktır; varsayılan "hiçbir şey" (deny). Erişim yalnız açık politikalarla verilir.
--   * Yaprak / ücretsiz kahve / kupon gibi değerli alanlar istemciden ASLA doğrudan yazılamaz;
--     yalnız SECURITY DEFINER fonksiyonlar (search_path = '') üzerinden ve sunucu kurallarıyla değişir.
--   * anon rolü yalnızca herkese açık katalog (menü, kampanya, yazılar…) okuyabilir.
--   * Panel erişimi profiles.role ('admin' | 'staff') + panel_permissions ile; kontrol sunucuda yapılır.
-- =============================================================================

create extension if not exists pgcrypto with schema extensions;

-- -----------------------------------------------------------------------------
-- Yardımcılar
-- -----------------------------------------------------------------------------

-- Türkiye saatine göre bugünün tarihi (gün sınırı 00:00 TSİ).
create or replace function public.tr_today()
returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'Europe/Istanbul')::date
$$;

-- TSİ ayın ilk günü (oyun liderlik tabloları aylıktır).
create or replace function public.tr_month(p_at timestamptz default now())
returns date language sql stable set search_path = '' as $$
  select date_trunc('month', (p_at at time zone 'Europe/Istanbul'))::date
$$;

create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Kriptografik rastgele kod (karışıklık yaratan 0/O/1/I harfleri yok).
create or replace function public.random_code(p_len int, p_alphabet text default 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789')
returns text language plpgsql volatile set search_path = '' as $$
declare
  v_out text := '';
  v_bytes bytea := extensions.gen_random_bytes(p_len);
  i int;
begin
  for i in 0 .. p_len - 1 loop
    v_out := v_out || substr(p_alphabet, 1 + (get_byte(v_bytes, i) % length(p_alphabet)), 1);
  end loop;
  return v_out;
end $$;

-- 0 ≤ x < 1 aralığında kriptografik rastgele sayı (çark).
create or replace function public.secure_random()
returns double precision language sql volatile set search_path = '' as $$
  select ('x' || encode(extensions.gen_random_bytes(6), 'hex'))::bit(48)::bigint / 281474976710656.0
$$;

-- "Elif Y." biçiminde gösterim adı (liderlik tablosu, kasa bildirimi, hediye).
create or replace function public.short_name(p_first text, p_last text)
returns text language sql immutable set search_path = '' as $$
  select trim(coalesce(nullif(trim(p_first), ''), 'Serenity üyesi') || ' ' ||
    coalesce(upper(left(nullif(trim(p_last), ''), 1)) || '.', ''))
$$;

-- -----------------------------------------------------------------------------
-- Uygulama ayarları (panelden yönetilir). is_public = true olanlar uygulamaya açıktır.
-- -----------------------------------------------------------------------------
create table public.app_settings (
  key text primary key check (key ~ '^[a-z0-9_]+(\.[a-z0-9_]+)*$'),
  value jsonb not null,
  is_public boolean not null default false,
  description text,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
alter table public.app_settings enable row level security;

create trigger app_settings_updated before update on public.app_settings
  for each row execute function public.set_updated_at();

-- Sunucu fonksiyonlarının okuduğu ayar (RLS'den bağımsız).
create or replace function public.setting(p_key text, p_default jsonb default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((select s.value from public.app_settings s where s.key = p_key), p_default)
$$;
create or replace function public.setting_int(p_key text, p_default int)
returns int language sql stable security definer set search_path = '' as $$
  select coalesce((select (s.value #>> '{}')::int from public.app_settings s where s.key = p_key and jsonb_typeof(s.value) = 'number'), p_default)
$$;
create or replace function public.setting_bool(p_key text, p_default boolean)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select (s.value #>> '{}')::boolean from public.app_settings s where s.key = p_key and jsonb_typeof(s.value) = 'boolean'), p_default)
$$;

-- -----------------------------------------------------------------------------
-- Profiller (auth.users ile 1-1). Kullanıcı yalnız kendi satırını görür ve yalnız güvenli
-- sütunları güncelleyebilir (sütun düzeyinde GRANT). role / is_active / üye kodu / sözleşme
-- onayı yalnız sunucu fonksiyonlarıyla değişir.
-- -----------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  phone text check (phone is null or phone ~ '^\+?[0-9 ]{10,16}$'),
  first_name text not null default '' check (char_length(first_name) <= 40),
  last_name text check (char_length(last_name) <= 40),
  birth_date date check (birth_date >= date '1900-01-01'),
  -- Kasada / hediyede kullanılan 6 haneli üye numarası.
  member_code text not null unique check (member_code ~ '^[0-9]{6}$'),
  invite_code text not null unique check (invite_code ~ '^SRN-[A-Z0-9]{6}$'),
  role text not null default 'customer' check (role in ('customer', 'staff', 'admin')),
  is_active boolean not null default true,
  marketing_consent_at timestamptz,
  terms_accepted_at timestamptz,
  terms_version text check (char_length(terms_version) <= 20),
  notification_prefs jsonb not null default '{"campaign":true,"loyalty":true,"game":true}'::jsonb
    check (jsonb_typeof(notification_prefs) = 'object'),
  -- Liderlik tablosunda adın görünsün mü (kapalıysa "Serenity üyesi" görünür).
  show_on_leaderboard boolean not null default true,
  referred_by uuid references public.profiles (id) on delete set null,
  referral_rewarded_at timestamptz,
  last_seen_at timestamptz,
  deleted_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
create index profiles_role_idx on public.profiles (role) where role <> 'customer';
create index profiles_created_idx on public.profiles (created_at desc);
create index profiles_name_idx on public.profiles (lower(first_name), lower(last_name));
create index profiles_referred_idx on public.profiles (referred_by) where referred_by is not null;

create trigger profiles_updated before update on public.profiles
  for each row execute function public.set_updated_at();

create or replace function public.new_member_code()
returns text language plpgsql volatile set search_path = '' as $$
declare v text;
begin
  loop
    v := public.random_code(6, '0123456789');
    exit when v !~ '^0' and not exists (select 1 from public.profiles p where p.member_code = v);
  end loop;
  return v;
end $$;

create or replace function public.new_invite_code()
returns text language plpgsql volatile set search_path = '' as $$
declare v text;
begin
  loop
    v := 'SRN-' || public.random_code(6);
    exit when not exists (select 1 from public.profiles p where p.invite_code = v);
  end loop;
  return v;
end $$;

-- -----------------------------------------------------------------------------
-- Panel yetkileri
-- -----------------------------------------------------------------------------
-- Modül anahtarları serentycafe-landing/panel/src/lib/panelAccess.js ve functions/panel-users ile aynıdır.
create or replace function public.panel_modules()
returns text[] language sql immutable set search_path = '' as $$
  select array['dashboard', 'qr', 'activity', 'customers', 'loyalty', 'analytics', 'menu', 'campaigns',
               'content', 'wheel', 'games', 'notifications', 'feedback', 'legal', 'settings', 'audit']
$$;

create table public.panel_permissions (
  user_id uuid not null references public.profiles (id) on delete cascade,
  module text not null check (module = any (public.panel_modules())),
  level text not null check (level in ('view', 'edit')),
  granted_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_id, module)
);
alter table public.panel_permissions enable row level security;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin' and p.is_active)
$$;

create or replace function public.has_panel_perm(p_module text, p_edit boolean default false)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.is_active and (
      p.role = 'admin'
      or (p.role = 'staff' and exists (
        select 1 from public.panel_permissions pp
        where pp.user_id = p.id and pp.module = p_module
          and (not p_edit or pp.level = 'edit')
      ))
    )
  )
$$;

create or replace function public.has_panel_perm_any(p_modules text[], p_edit boolean default false)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from unnest(p_modules) m where public.has_panel_perm(m, p_edit))
$$;

create or replace function public.is_panel_user()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_active and p.role in ('admin', 'staff'))
$$;

-- Paneldeki oturumun yetkisi: { role, perms: {module: level}, name, email } ya da null.
create or replace function public.my_panel_access()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when p.role in ('admin', 'staff') and p.is_active then jsonb_build_object(
    'id', p.id,
    'role', p.role,
    'name', trim(p.first_name || ' ' || coalesce(p.last_name, '')),
    'email', p.email,
    'perms', coalesce((select jsonb_object_agg(pp.module, pp.level) from public.panel_permissions pp where pp.user_id = p.id), '{}'::jsonb)
  ) end
  from public.profiles p where p.id = auth.uid()
$$;

create or replace function public._need(p_module text, p_edit boolean default false)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_panel_perm(p_module, p_edit) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end $$;

create or replace function public._need_any(p_modules text[], p_edit boolean default false)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_panel_perm_any(p_modules, p_edit) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end $$;

create policy panel_permissions_read on public.panel_permissions for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- -----------------------------------------------------------------------------
-- Denetim kaydı: paneldeki her değerli işlem buraya yazılır. Silinemez, güncellenemez.
-- -----------------------------------------------------------------------------
create table public.admin_audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users (id) on delete set null,
  action text not null,
  target_type text,
  target_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.admin_audit_log enable row level security;
create index admin_audit_created_idx on public.admin_audit_log (created_at desc);

create or replace function public.log_admin_action(p_action text, p_target_type text, p_target_id text, p_details jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.admin_audit_log (actor_id, action, target_type, target_id, details)
  values (auth.uid(), p_action, p_target_type, p_target_id, coalesce(p_details, '{}'::jsonb))
$$;

create policy audit_read on public.admin_audit_log for select to authenticated
  using (public.has_panel_perm('audit'));

-- İçerik tablolarında panel değişikliklerini otomatik denetim kaydına yazan tetikleyici.
create or replace function public.audit_row_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_id text;
begin
  if auth.uid() is null then
    return coalesce(new, old);
  end if;
  v_id := coalesce(to_jsonb(new) ->> 'id', to_jsonb(old) ->> 'id', to_jsonb(new) ->> 'key', to_jsonb(old) ->> 'key',
    to_jsonb(new) ->> 'slug', to_jsonb(old) ->> 'slug', to_jsonb(new) ->> 'product_id', to_jsonb(old) ->> 'product_id');
  insert into public.admin_audit_log (actor_id, action, target_type, target_id, details)
  values (auth.uid(), lower(tg_op), tg_table_name, v_id,
    case when tg_op = 'DELETE' then jsonb_build_object('old', to_jsonb(old)) else jsonb_build_object('new', to_jsonb(new)) end);
  return coalesce(new, old);
end $$;

-- -----------------------------------------------------------------------------
-- app_settings erişimi. Anahtarın ait olduğu modülün yetkisi o anahtarı okur/günceller;
-- 'settings' yetkisi hepsini kapsar, anahtar ekleme/silme yalnız 'settings' düzenleme yetkisiyle.
-- -----------------------------------------------------------------------------
create or replace function public.setting_module(p_key text)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_key like 'loyalty.%' or p_key like 'referral.%' or p_key like 'gift.%' then 'loyalty'
    when p_key like 'wheel.%' then 'wheel'
    when p_key like 'games.%' then 'games'
    when p_key like 'home.%' or p_key like 'business.%' then 'content'
    when p_key like 'legal.%' then 'legal'
    else 'settings'
  end
$$;

create policy app_settings_anon_read on public.app_settings for select to anon
  using (is_public);
create policy app_settings_auth_read on public.app_settings for select to authenticated
  using (is_public or public.has_panel_perm('settings') or public.has_panel_perm(public.setting_module(key)));
create policy app_settings_settings_write on public.app_settings for all to authenticated
  using (public.has_panel_perm('settings', true))
  with check (public.has_panel_perm('settings', true));
create policy app_settings_module_update on public.app_settings for update to authenticated
  using (public.has_panel_perm(public.setting_module(key), true))
  with check (public.has_panel_perm(public.setting_module(key), true));
create trigger app_settings_audit after insert or update or delete on public.app_settings
  for each row execute function public.audit_row_change();

revoke all on public.app_settings from anon, authenticated;
grant select on public.app_settings to anon;
grant select, insert, update, delete on public.app_settings to authenticated;

-- -----------------------------------------------------------------------------
-- Profil erişimi
-- -----------------------------------------------------------------------------
create policy profiles_self_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.has_panel_perm('customers'));
create policy profiles_self_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- Sütun düzeyinde yetki: kullanıcı yalnız bu alanları güncelleyebilir.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (first_name, last_name, phone, birth_date, notification_prefs, show_on_leaderboard, last_seen_at)
  on public.profiles to authenticated;

-- Açık tablo yetkileri (Supabase varsayılanlarına güvenmeden). Satır erişimini RLS belirler.
revoke all on public.panel_permissions, public.admin_audit_log from anon, authenticated;
grant select on public.panel_permissions, public.admin_audit_log to authenticated;
