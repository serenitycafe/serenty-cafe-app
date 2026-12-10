-- =============================================================================
-- Serenity Cafe — Öğrenci doğrulama, müşteri rolleri, seviye indirimleri
-- =============================================================================
-- Koordinat karşılıkları: student_verification.sql, student_tier_auto_assign.sql,
-- migrations_roles_discounts.sql, role_tier.sql, loyalty_forced_tier.sql,
-- indirim_kaynak_birlestir.sql. Serenity şemasına uyarlandı:
--
--   * Seviyeler Koordinat'taki gibi app_settings JSON'unda değil, public.tiers tablosunda.
--     tiers'e üç alan eklenir: discount (%), color (#RRGGBB), is_student (öğrenci seviyesi).
--     Panel: "Seviyeler & Rozetler" (loyalty) ad/eşik/ayrıcalık/ikon/aktiflik düzenler;
--     "Seviye İndirimleri" (discounts) save_level_discounts() ile ad/eşik/indirim/renk/ikon/öğrenci
--     düzenler. İki sayfa da yalnız kendi alanlarını yazar, birbirinin alanını ezmez.
--   * Seviye "sırası" = min_coffee (Koordinat'ta threshold). Öğrenci seviyesi kahveyle
--     KAZANILMAZ (_tier_of onu atlar); eşiği yalnız diğer seviyelere göre sırasını belirler.
--   * Efektif seviye = şu kaynaklardan sırası en yüksek olan (kimse aşağı çekilmez):
--       (a) toplam kahveden gelen seviye  (b) kişiye özel zorunlu seviye (profiles.forced_tier)
--       (c) müşteri rolüne bağlı seviye (custom_roles.tier)  (d) onaylı öğrenciyse öğrenci seviyesi
--     Koordinat öğrenci seviyesini forced_tier'a yazıyordu; burada canlı hesaplanır: öğrenci
--     seviyesi panelden değişse de onaylı öğrenciler otomatik izler, admin forced_tier'ı korunur.
--   * Müşteri rolü = profiles.custom_role (panel rolü profiles.role'den AYRI). Koordinat'taki
--     admin_set_user_role adı Serenity'de panel rolünü değiştiren fonksiyona ait olduğu için
--     müşteri rolü ataması admin_set_customer_role() adını taşır.
--   * Kasa QR sonucu: qr_tokens.result_discount / result_tier / result_tier_name / result_role,
--     okutma anında tetikleyiciyle doldurulur (claim_qr_token'a dokunulmaz).
--   * Belgeler (PDF veya fotoğraf) Cloudflare R2'de PRIVATE bucket'ta; yalnız edge function
--     student-verification erişir. Karar = belge R2'den silinir, sonra kayıt kapanır.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1) Seviyeler: indirim, renk, öğrenci seviyesi
-- -----------------------------------------------------------------------------
alter table public.tiers add column if not exists discount int not null default 0 check (discount between 0 and 100);
alter table public.tiers add column if not exists color text not null default '#B87333' check (color ~ '^#[0-9A-Fa-f]{6}$');
alter table public.tiers add column if not exists is_student boolean not null default false;

-- Öğrenci seviyesi TEKTİR.
create unique index if not exists tiers_one_student_idx on public.tiers ((true)) where is_student;

-- Hazır seviyelere Serenity tonlarında renk (yalnız hâlâ varsayılan renkteyse).
update public.tiers t set color = c.color
  from (values ('filiz', '#8DB580'), ('defne', '#5E8C61'), ('zeytin', '#7A8B3C'), ('cinar', '#2F5A3A')) as c(id, color)
 where t.id = c.id and t.color = '#B87333';

-- -----------------------------------------------------------------------------
-- 2) Müşteri rolleri
-- -----------------------------------------------------------------------------
create table if not exists public.custom_roles (
  name text primary key check (char_length(trim(name)) between 1 and 30 and name = trim(name)),
  -- Rol atanınca (isteğe bağlı) verilen ücretsiz kahve.
  default_free_coffees int not null default 0 check (default_free_coffees between 0 and 20),
  color text not null default '#B87333' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  -- Role bağlı seviye: rolü alan kahve sayısından bağımsız bu seviyenin indirimini alır.
  tier text references public.tiers (id) on update cascade on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.custom_roles enable row level security;

drop trigger if exists custom_roles_updated on public.custom_roles;
create trigger custom_roles_updated before update on public.custom_roles
  for each row execute function public.set_updated_at();
drop trigger if exists custom_roles_audit on public.custom_roles;
create trigger custom_roles_audit after insert or update or delete on public.custom_roles
  for each row execute function public.audit_row_change();

drop policy if exists custom_roles_read on public.custom_roles;
create policy custom_roles_read on public.custom_roles for select to authenticated
  using (public.has_panel_perm_any(array['discounts', 'customers', 'qr']));
drop policy if exists custom_roles_insert on public.custom_roles;
create policy custom_roles_insert on public.custom_roles for insert to authenticated
  with check (public.has_panel_perm('discounts', true));
drop policy if exists custom_roles_update on public.custom_roles;
create policy custom_roles_update on public.custom_roles for update to authenticated
  using (public.has_panel_perm('discounts', true)) with check (public.has_panel_perm('discounts', true));
drop policy if exists custom_roles_delete on public.custom_roles;
create policy custom_roles_delete on public.custom_roles for delete to authenticated
  using (public.has_panel_perm('discounts', true));
revoke all on public.custom_roles from anon, authenticated;
grant select, insert, update, delete on public.custom_roles to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 3) Profil alanları — istemci YAZAMAZ (profiles'ta sütun düzeyinde UPDATE izni yalnız
--    güvenli alanlarda; bu sütunlar yalnız aşağıdaki SECURITY DEFINER fonksiyonlarla değişir).
-- -----------------------------------------------------------------------------
alter table public.profiles add column if not exists custom_role text references public.custom_roles (name) on update cascade on delete set null;
alter table public.profiles add column if not exists forced_tier text references public.tiers (id) on update cascade on delete set null;
alter table public.profiles add column if not exists is_student boolean not null default false;
alter table public.profiles add column if not exists student_verified_at timestamptz;
create index if not exists profiles_custom_role_idx on public.profiles (custom_role) where custom_role is not null;
create index if not exists profiles_student_idx on public.profiles (is_student) where is_student;

-- -----------------------------------------------------------------------------
-- 4) Seviye hesapları
-- -----------------------------------------------------------------------------
-- Kahveyle kazanılan seviye: öğrenci seviyesi KAZANILMAZ.
create or replace function public._tier_of(p_total int)
returns text language sql stable security definer set search_path = '' as $$
  select t.id from public.tiers t
   where t.is_active and not t.is_student and t.min_coffee <= coalesce(p_total, 0)
   order by t.min_coffee desc limit 1
$$;

create or replace function public.student_tier_id()
returns text language sql stable security definer set search_path = '' as $$
  select t.id from public.tiers t where t.is_student and t.is_active limit 1
$$;

-- Dört kaynaktan sırası (min_coffee) en yüksek aktif seviye.
create or replace function public._effective_tier_of(p_total int, p_forced text, p_role text, p_student boolean)
returns text language sql stable security definer set search_path = '' as $$
  select t.id
    from (
      select public._tier_of(p_total) as k
      union all select p_forced
      union all select r.tier from public.custom_roles r where r.name = p_role
      union all select public.student_tier_id() where coalesce(p_student, false)
    ) x
    join public.tiers t on t.id = x.k and t.is_active
   order by t.min_coffee desc
   limit 1
$$;

create or replace function public._effective_tier(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select public._effective_tier_of(coalesce(a.total_coffee, 0), p.forced_tier, p.custom_role, p.is_student)
    from public.profiles p left join public.loyalty_accounts a on a.user_id = p.id
   where p.id = p_user
$$;

create or replace function public.discount_for_tier(p_tier text)
returns int language sql stable security definer set search_path = '' as $$
  select coalesce((select t.discount from public.tiers t where t.id = p_tier and t.is_active), 0)
$$;

create or replace function public.discount_for_user(p_user uuid)
returns int language sql stable security definer set search_path = '' as $$
  select public.discount_for_tier(public._effective_tier(p_user))
$$;

-- -----------------------------------------------------------------------------
-- 5) Kasa QR sonucu: seviye + indirim + rol (okutulduğu anda)
-- -----------------------------------------------------------------------------
alter table public.qr_tokens add column if not exists result_discount int;
alter table public.qr_tokens add column if not exists result_tier text;
alter table public.qr_tokens add column if not exists result_tier_name text;
alter table public.qr_tokens add column if not exists result_role text;

create or replace function public._qr_fill_level()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_tier text;
begin
  if new.used_by is not null and new.used_at is not null and old.used_at is null then
    begin
      v_tier := public._effective_tier(new.used_by);
      new.result_tier := v_tier;
      new.result_tier_name := (select t.name from public.tiers t where t.id = v_tier);
      new.result_discount := public.discount_for_tier(v_tier);
      new.result_role := (select p.custom_role from public.profiles p where p.id = new.used_by);
    exception when others then
      -- Bilgi amaçlı: hesap hatası okutmayı (yaprak / ücretsiz kahve) asla bozmamalı.
      raise warning 'qr seviye bilgisi yazılamadı: %', sqlerrm;
    end;
  end if;
  return new;
end $$;

drop trigger if exists qr_tokens_fill_level on public.qr_tokens;
create trigger qr_tokens_fill_level before update of used_at on public.qr_tokens
  for each row execute function public._qr_fill_level();

-- -----------------------------------------------------------------------------
-- 6) Seviye İndirimleri sayfası — tek seferde, atomik kaydet
-- -----------------------------------------------------------------------------
-- p_tiers: [{ id, _new?, name, min_coffee, discount, color, icon, is_student }]
-- Listede olmayan seviyeler silinir (bağlı fırsat/rol/zorunlu seviye boşa düşer).
-- Yalnız bu sayfanın alanlarını yazar; perk / is_active "Seviyeler & Rozetler"e aittir.
create or replace function public.save_level_discounts(p_tiers jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r jsonb;
  v_ids text[] := '{}';
  v_old_student text := public.student_tier_id();
  v_i int := 0;
begin
  perform public._need('discounts', true);
  if p_tiers is null or jsonb_typeof(p_tiers) <> 'array' or jsonb_array_length(p_tiers) = 0 then
    return jsonb_build_object('ok', false, 'code', 'empty');
  end if;
  if jsonb_array_length(p_tiers) > 30 then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  for r in select * from jsonb_array_elements(p_tiers) loop
    if coalesce(r ->> 'id', '') !~ '^[a-z0-9-]{2,30}$'
       or char_length(trim(coalesce(r ->> 'name', ''))) not between 1 and 30
       or coalesce(r ->> 'min_coffee', '') !~ '^[0-9]{1,6}$'
       or coalesce(r ->> 'discount', '') !~ '^[0-9]{1,3}$' or (r ->> 'discount')::int > 100
       or coalesce(r ->> 'color', '') !~ '^#[0-9A-Fa-f]{6}$'
       or char_length(coalesce(r ->> 'icon', '')) not between 1 and 40 then
      return jsonb_build_object('ok', false, 'code', 'invalid');
    end if;
    if r ->> 'id' = any (v_ids) then
      return jsonb_build_object('ok', false, 'code', 'duplicate_id');
    end if;
    v_ids := v_ids || (r ->> 'id');
  end loop;
  if (select count(*) from jsonb_array_elements(p_tiers) x where coalesce((x ->> 'is_student')::boolean, false)) > 1 then
    return jsonb_build_object('ok', false, 'code', 'multiple_student');
  end if;
  -- Aktif seviyelerde eşik benzersiz (yeni seviyeler aktif eklenir).
  if exists (
    select 1 from jsonb_array_elements(p_tiers) x
      left join public.tiers t on t.id = x ->> 'id'
     where coalesce(t.is_active, true)
     group by (x ->> 'min_coffee')::int having count(*) > 1
  ) then
    return jsonb_build_object('ok', false, 'code', 'duplicate_threshold');
  end if;
  if exists (select 1 from jsonb_array_elements(p_tiers) x
              where coalesce((x ->> '_new')::boolean, false) and exists (select 1 from public.tiers t where t.id = x ->> 'id')) then
    return jsonb_build_object('ok', false, 'code', 'duplicate_id');
  end if;

  delete from public.tiers t where not (t.id = any (v_ids));

  -- Eşik takasında benzersiz index çakışmasın: önce geçici, benzersiz eşikler.
  update public.tiers t set min_coffee = 1000000 + x.n, is_student = false
    from (select e ->> 'id' as id, row_number() over () as n from jsonb_array_elements(p_tiers) e) x
   where t.id = x.id;

  for r in select e from jsonb_array_elements(p_tiers) e order by (e ->> 'min_coffee')::int loop
    if exists (select 1 from public.tiers t where t.id = r ->> 'id') then
      update public.tiers set
        name = trim(r ->> 'name'),
        min_coffee = (r ->> 'min_coffee')::int,
        discount = (r ->> 'discount')::int,
        color = r ->> 'color',
        icon = r ->> 'icon',
        is_student = coalesce((r ->> 'is_student')::boolean, false),
        sort = v_i * 10
       where id = r ->> 'id';
    else
      insert into public.tiers (id, name, min_coffee, discount, color, icon, is_student, sort)
      values (r ->> 'id', trim(r ->> 'name'), (r ->> 'min_coffee')::int, (r ->> 'discount')::int, r ->> 'color',
              r ->> 'icon', coalesce((r ->> 'is_student')::boolean, false), v_i * 10);
    end if;
    v_i := v_i + 1;
  end loop;

  perform public.log_admin_action('save_level_discounts', 'tiers', null,
    jsonb_build_object('tiers', p_tiers, 'old_student_tier', v_old_student, 'student_tier', public.student_tier_id()));
  return jsonb_build_object('ok', true,
    'tiers', (select jsonb_agg(to_jsonb(t) order by t.min_coffee) from public.tiers t));
end $$;

-- -----------------------------------------------------------------------------
-- 7) Müşteriye rol + zorunlu seviye ata
-- -----------------------------------------------------------------------------
-- p_role: rol adı | null/'' = rol kaldır. p_apply_default_free: rolün ücretsiz kahvesini ver.
-- p_forced_tier: seviye id | '' / null = otomatik | '__keep__' = dokunma.
create or replace function public.admin_set_customer_role(p_user uuid, p_role text,
  p_apply_default_free boolean default true, p_forced_tier text default '__keep__')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_role text := nullif(trim(coalesce(p_role, '')), '');
  v_free int := 0;
  v_grant int := 0;
  v_touch boolean := p_forced_tier is distinct from '__keep__';
  v_tier text := nullif(trim(coalesce(p_forced_tier, '')), '');
  v_tier_name text;
  v_old public.profiles;
begin
  perform public._need_any(array['customers', 'discounts'], true);
  select * into v_old from public.profiles where id = p_user for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if v_role is not null then
    select r.default_free_coffees into v_free from public.custom_roles r where r.name = v_role;
    if not found then
      return jsonb_build_object('ok', false, 'code', 'unknown_role', 'message', 'Tanımsız rol: ' || v_role);
    end if;
  end if;
  if v_touch and v_tier is not null then
    select t.name into v_tier_name from public.tiers t where t.id = v_tier;
    if not found then
      return jsonb_build_object('ok', false, 'code', 'invalid_tier', 'message', 'Geçersiz seviye: ' || v_tier);
    end if;
  end if;

  update public.profiles
     set custom_role = v_role,
         forced_tier = case when v_touch then v_tier else forced_tier end
   where id = p_user;

  if v_role is not null and coalesce(p_apply_default_free, false) and coalesce(v_free, 0) > 0 then
    v_grant := v_free;
    insert into public.loyalty_accounts (user_id) values (p_user) on conflict (user_id) do nothing;
    update public.loyalty_accounts set rewards = rewards + v_grant where user_id = p_user;
    insert into public.loyalty_events (user_id, kind, rewards_delta, title, description, staff_id, ref)
    values (p_user, 'admin_adjust', v_grant, 'Hediye kahve', v_grant || ' ücretsiz kahve · ' || v_role || ' rolü', auth.uid(), 'role');
    perform public.notify_user(p_user, 'loyalty', 'Sana özel!', v_grant || ' ücretsiz kahve hediye edildi.', '/rewards');
  end if;

  perform public.log_admin_action('set_customer_role', 'profile', p_user::text, jsonb_build_object(
    'role', v_role, 'old_role', v_old.custom_role, 'granted_free', v_grant,
    'forced_tier', case when v_touch then v_tier else v_old.forced_tier end, 'old_forced_tier', v_old.forced_tier));

  return jsonb_build_object(
    'ok', true,
    'message', case when v_role is null then 'Rol kaldırıldı' else 'Rol atandı: ' || v_role end
               || case when v_touch and v_tier is not null then ' • Seviye: ' || v_tier_name
                       when v_touch then ' • Seviye: otomatik' else '' end,
    'granted_free', v_grant,
    'forced_tier', case when v_touch then v_tier else v_old.forced_tier end);
end $$;

-- -----------------------------------------------------------------------------
-- 8) Müşteri listesi: rol / zorunlu seviye / öğrenci alanları + rol filtresi
-- -----------------------------------------------------------------------------
-- 20261210100600_admin.sql'deki sürümün aynısı; eklenenler:
--   p_filter: 'role:<ad>' (o roldekiler) · 'role:' (rolsüz) · 'student' (onaylı öğrenciler)
--   satır: custom_role, forced_tier, is_student; tier = EFEKTİF seviye (kahve/rol/zorunlu/öğrenci)
create or replace function public.admin_customers(p_search text default null, p_filter text default 'all', p_sort text default 'recent', p_limit int default 50, p_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_q text := nullif(lower(trim(coalesce(p_search, ''))), ''); v_rows jsonb; v_total int;
  v_role text := case when coalesce(p_filter, '') like 'role:%' then substr(p_filter, 6) end;
begin
  perform public._need('customers');
  with base as (
    select p.id, p.first_name, p.last_name, p.email, p.phone, p.member_code, p.role, p.is_active,
           p.created_at, p.last_seen_at, p.birth_date, p.marketing_consent_at,
           p.custom_role, p.forced_tier, p.is_student,
           a.stamps, a.rewards, a.total_coffee, a.last_purchase_at, a.rewards_redeemed
      from public.profiles p join public.loyalty_accounts a on a.user_id = p.id
     where (v_q is null or lower(p.first_name || ' ' || coalesce(p.last_name, '')) like '%' || v_q || '%'
            or lower(coalesce(p.email, '')) like '%' || v_q || '%' or p.member_code = v_q
            or replace(coalesce(p.phone, ''), ' ', '') like '%' || replace(v_q, ' ', '') || '%')
       and case
             when v_role is not null then
               case when v_role = '' then p.custom_role is null else p.custom_role = v_role end
             else case coalesce(p_filter, 'all')
               when 'active' then a.last_purchase_at >= now() - interval '30 days'
               when 'inactive_14' then (a.last_purchase_at is null or a.last_purchase_at < now() - interval '14 days') and p.role = 'customer'
               when 'reward' then a.rewards > 0
               when 'new_7' then p.created_at >= now() - interval '7 days'
               when 'birthday' then extract(month from p.birth_date) = extract(month from public.tr_today())
               when 'marketing' then p.marketing_consent_at is not null
               when 'disabled' then not p.is_active
               when 'staff' then p.role in ('staff', 'admin')
               when 'student' then p.is_student
               else true end
           end
  )
  select (select count(*) from base),
         coalesce((select jsonb_agg(to_jsonb(q) || jsonb_build_object('tier',
                     public._effective_tier_of(q.total_coffee, q.forced_tier, q.custom_role, q.is_student))) from (
           select * from base
            order by
              case when p_sort = 'coffee' then base.total_coffee end desc nulls last,
              case when p_sort = 'stamps' then base.stamps end desc nulls last,
              case when p_sort = 'last_purchase' then base.last_purchase_at end desc nulls last,
              case when p_sort = 'name' then lower(base.first_name) end asc,
              case when p_sort = 'role' then lower(base.custom_role) end asc nulls last,
              base.created_at desc
            limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0)) q), '[]'::jsonb)
    into v_total, v_rows;
  return jsonb_build_object('rows', v_rows, 'total', coalesce(v_total, 0));
end $$;

-- -----------------------------------------------------------------------------
-- 9) Öğrenci doğrulama
-- -----------------------------------------------------------------------------
create table if not exists public.student_verifications (
  id uuid primary key default gen_random_uuid(),
  -- Hesap silinirse satır KALIR (user_id NULL): bekleyen belge panelden reddedilip R2'den silinebilsin.
  user_id uuid references public.profiles (id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  -- R2 nesne anahtarı; karar verilip dosya silinince NULL.
  object_key text,
  file_sha256 text not null check (file_sha256 ~ '^[0-9a-f]{64}$'),
  file_size int not null check (file_size > 0),
  file_type text not null default 'application/pdf'
    check (file_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic')),
  reject_reason text check (char_length(reject_reason) <= 300),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles (id) on delete set null,
  file_deleted_at timestamptz,
  -- Bekleyen kayıtta dosya VAR, kapanmış kayıtta YOK — iki durum karışamaz.
  constraint sv_file_matches_status check (
    (status = 'pending' and object_key is not null and file_deleted_at is null) or
    (status <> 'pending' and object_key is null and file_deleted_at is not null)
  )
);
create unique index if not exists sv_one_pending_per_user on public.student_verifications (user_id) where status = 'pending';
create index if not exists sv_status_created on public.student_verifications (status, created_at);
create index if not exists sv_user_created on public.student_verifications (user_id, created_at desc);
create index if not exists sv_sha256 on public.student_verifications (file_sha256);

alter table public.student_verifications enable row level security;
drop policy if exists sv_read on public.student_verifications;
create policy sv_read on public.student_verifications for select to authenticated
  using (user_id = auth.uid() or public.has_panel_perm('students'));
-- INSERT/UPDATE/DELETE politikası YOK → yalnız service_role (edge function) yazar.
revoke all on public.student_verifications from anon, authenticated;
grant select on public.student_verifications to authenticated;
grant select, insert, update, delete on public.student_verifications to service_role;

-- Edge function R2 nesnesini sildikten SONRA çağırır (service_role). Tek işlemde: kaydı kapatır,
-- onayda profili öğrenci yapar, kullanıcıya bildirim yazar, denetim kaydı düşer.
create or replace function public.finalize_student_verification(p_id uuid, p_approve boolean, p_reviewer uuid, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_row public.student_verifications;
  v_reason text := left(nullif(trim(coalesce(p_reason, '')), ''), 300);
  v_tier text := public.student_tier_id();
  v_tier_name text;
begin
  select * into v_row from public.student_verifications where id = p_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found', 'message', 'Başvuru bulunamadı');
  end if;
  if v_row.status <> 'pending' then
    return jsonb_build_object('ok', false, 'code', 'already_reviewed', 'message', 'Başvuru zaten sonuçlandırılmış');
  end if;

  update public.student_verifications set
    status = case when p_approve then 'approved' else 'rejected' end,
    reject_reason = case when p_approve then null else v_reason end,
    reviewed_at = now(),
    reviewed_by = p_reviewer,
    object_key = null,
    file_deleted_at = now()
  where id = p_id;

  if v_row.user_id is not null then
    if p_approve then
      update public.profiles set is_student = true, student_verified_at = now() where id = v_row.user_id;
      select t.name into v_tier_name from public.tiers t where t.id = v_tier;
      perform public.notify_user(v_row.user_id, 'system', 'Öğrenci doğrulaman onaylandı 🎓',
        case when v_tier_name is not null then 'Artık ' || v_tier_name || ' seviyesindesin! '
             else 'Hesabın artık öğrenci olarak işaretli. ' end ||
        'Belgen sunucumuzdan kalıcı olarak silindi.', '/student');
    else
      perform public.notify_user(v_row.user_id, 'system', 'Öğrenci belgen onaylanmadı',
        coalesce(v_reason || '. ', '') ||
        'Belgen sunucumuzdan silindi; dilediğin zaman yeni bir belge yükleyebilirsin.', '/student');
    end if;
  end if;

  insert into public.admin_audit_log (actor_id, action, target_type, target_id, details)
  values (p_reviewer, case when p_approve then 'student_approve' else 'student_reject' end, 'profile',
          v_row.user_id::text, jsonb_build_object('verification', p_id, 'reason', v_reason));

  return jsonb_build_object('ok', true, 'tier', case when p_approve then v_tier end);
end $$;

-- Panel listesi: başvuru + kullanıcı adı.
-- (20261212100900_student_validity dönüş tipini genişletir; tekrar çalıştırmada tip çakışmasın diye önce düşürülür.)
drop function if exists public.admin_list_student_verifications(text, int);
create or replace function public.admin_list_student_verifications(p_status text default 'pending', p_limit int default 100)
returns table (id uuid, user_id uuid, first_name text, last_name text, email text, member_code text, status text,
  file_size int, file_type text, reject_reason text, created_at timestamptz, reviewed_at timestamptz, prior_rejections int)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._need('students');
  return query
  select v.id, v.user_id, p.first_name, p.last_name, p.email, p.member_code, v.status, v.file_size, v.file_type,
         v.reject_reason, v.created_at, v.reviewed_at,
         (select count(*)::int from public.student_verifications r
           where r.user_id = v.user_id and r.status = 'rejected' and r.id <> v.id)
    from public.student_verifications v
    left join public.profiles p on p.id = v.user_id
   where (p_status is null or v.status = p_status)
   order by case when v.status = 'pending' then v.created_at end asc,
            v.reviewed_at desc nulls last
   limit least(greatest(coalesce(p_limit, 100), 1), 500);
end $$;

-- -----------------------------------------------------------------------------
-- 10) Uygulama: kendi seviyem, indirimim, rolüm, öğrenci durumum
-- -----------------------------------------------------------------------------
create or replace function public.my_level()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := public._require_user();
  p public.profiles;
  v_tier text;
begin
  select * into p from public.profiles where id = v_user;
  v_tier := public._effective_tier(v_user);
  return jsonb_build_object(
    'tier', v_tier,
    'coffee_tier', (select public._tier_of(a.total_coffee) from public.loyalty_accounts a where a.user_id = v_user),
    'discount', public.discount_for_tier(v_tier),
    'forced_tier', p.forced_tier,
    'role', (select jsonb_build_object('name', r.name, 'color', r.color, 'tier', r.tier)
               from public.custom_roles r where r.name = p.custom_role),
    'is_student', p.is_student,
    'student_verified_at', p.student_verified_at,
    'student_tier', public.student_tier_id(),
    'verification', (select jsonb_build_object('id', v.id, 'status', v.status, 'reject_reason', v.reject_reason,
                       'file_type', v.file_type, 'created_at', v.created_at, 'reviewed_at', v.reviewed_at)
                       from public.student_verifications v where v.user_id = v_user
                      order by v.created_at desc limit 1)
  );
end $$;

-- -----------------------------------------------------------------------------
-- 11) Yetkiler (platform.sql varsayılanları kaldırdığı için açıkça)
-- -----------------------------------------------------------------------------
revoke execute on function
  public._tier_of(int), public.student_tier_id(), public._effective_tier_of(int, text, text, boolean),
  public._effective_tier(uuid), public.discount_for_tier(text), public.discount_for_user(uuid),
  public._qr_fill_level(), public.save_level_discounts(jsonb),
  public.admin_set_customer_role(uuid, text, boolean, text),
  public.admin_customers(text, text, text, int, int),
  public.finalize_student_verification(uuid, boolean, uuid, text),
  public.admin_list_student_verifications(text, int), public.my_level()
from public, anon, authenticated;

grant execute on function
  public._tier_of(int), public.student_tier_id(), public._effective_tier_of(int, text, text, boolean),
  public._effective_tier(uuid), public.discount_for_tier(text), public.discount_for_user(uuid),
  public._qr_fill_level(), public.save_level_discounts(jsonb),
  public.admin_set_customer_role(uuid, text, boolean, text),
  public.admin_customers(text, text, text, int, int),
  public.finalize_student_verification(uuid, boolean, uuid, text),
  public.admin_list_student_verifications(text, int), public.my_level()
to service_role;

grant execute on function
  public.my_level(),
  public.save_level_discounts(jsonb),
  public.admin_set_customer_role(uuid, text, boolean, text),
  public.admin_customers(text, text, text, int, int),
  public.admin_list_student_verifications(text, int)
to authenticated;
