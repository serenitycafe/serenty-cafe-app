-- =============================================================================
-- Öğrenci indirimi süresi
-- =============================================================================
-- Panel onaylarken belgedeki bölüm ve başlangıç yılına göre indirimin bitiş tarihini girer
-- (ör. 2026'da başlayan 4 yıllık bölüm → 2030). Tarih geçince öğrencilik kendiliğinden kapanır,
-- müşteri bitişten 14 gün önce ve bittiği gün bildirim alır; yeni belgeyle tekrar başvurabilir.
--
--   profiles.student_until              indirimin son geçerli günü (null = süresiz, eski onaylar)
--   profiles.student_expiry_notified_at yaklaşan bitiş bildirimi gönderildi mi
--   student_verifications.valid_until   onayda verilen tarih (geçmiş kayıt)
--
-- finalize_student_verification'a p_valid_until eklenir (eski 4 parametreli imza kaldırılır).
-- Günlük iş: expire_student_discounts() → 00:05 TSİ.
-- Tekrar çalıştırılabilir.
-- =============================================================================

alter table public.profiles add column if not exists student_until date;
alter table public.profiles add column if not exists student_expiry_notified_at timestamptz;
alter table public.student_verifications add column if not exists valid_until date;

-- -----------------------------------------------------------------------------
-- Karar (edge function çağırır, service_role)
-- -----------------------------------------------------------------------------
drop function if exists public.finalize_student_verification(uuid, boolean, uuid, text);

create or replace function public.finalize_student_verification(p_id uuid, p_approve boolean, p_reviewer uuid,
  p_reason text default null, p_valid_until date default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_row public.student_verifications;
  v_reason text := left(nullif(trim(coalesce(p_reason, '')), ''), 300);
  v_tier text := public.student_tier_id();
  v_tier_name text;
  v_today date := public.tr_today();
  v_until_txt text;
begin
  if p_approve and p_valid_until is not null
     and (p_valid_until <= v_today or p_valid_until > v_today + interval '10 years') then
    return jsonb_build_object('ok', false, 'code', 'invalid_valid_until',
      'message', 'İndirim bitiş tarihi bugünden sonra ve en fazla 10 yıl içinde olmalı');
  end if;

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
    valid_until = case when p_approve then p_valid_until end,
    reviewed_at = now(),
    reviewed_by = p_reviewer,
    object_key = null,
    file_deleted_at = now()
  where id = p_id;

  if v_row.user_id is not null then
    if p_approve then
      update public.profiles
         set is_student = true, student_verified_at = now(),
             student_until = p_valid_until, student_expiry_notified_at = null
       where id = v_row.user_id;
      select t.name into v_tier_name from public.tiers t where t.id = v_tier;
      v_until_txt := case when p_valid_until is not null
        then 'Öğrenci indirimin ' || to_char(p_valid_until, 'DD.MM.YYYY') || ' tarihine kadar geçerli. ' else '' end;
      perform public.notify_user(v_row.user_id, 'system', 'Öğrenci doğrulaman onaylandı 🎓',
        case when v_tier_name is not null then 'Artık ' || v_tier_name || ' seviyesindesin! '
             else 'Hesabın artık öğrenci olarak işaretli. ' end ||
        v_until_txt || 'Belgen sunucumuzdan kalıcı olarak silindi.', '/student');
    else
      perform public.notify_user(v_row.user_id, 'system', 'Öğrenci belgen onaylanmadı',
        coalesce(v_reason || '. ', '') ||
        'Belgen sunucumuzdan silindi; dilediğin zaman yeni bir belge yükleyebilirsin.', '/student');
    end if;
  end if;

  insert into public.admin_audit_log (actor_id, action, target_type, target_id, details)
  values (p_reviewer, case when p_approve then 'student_approve' else 'student_reject' end, 'profile',
          v_row.user_id::text, jsonb_build_object('verification', p_id, 'reason', v_reason, 'valid_until', p_valid_until));

  return jsonb_build_object('ok', true, 'tier', case when p_approve then v_tier end, 'valid_until', p_valid_until);
end $$;

-- -----------------------------------------------------------------------------
-- Panel listesi: onaylananlarda bitiş tarihi de gelir (dönüş tipi değiştiği için drop + create)
-- -----------------------------------------------------------------------------
drop function if exists public.admin_list_student_verifications(text, int);
create function public.admin_list_student_verifications(p_status text default 'pending', p_limit int default 100)
returns table (id uuid, user_id uuid, first_name text, last_name text, email text, member_code text, status text,
  file_size int, file_type text, reject_reason text, created_at timestamptz, reviewed_at timestamptz, prior_rejections int,
  valid_until date, student_until date, is_student boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._need('students');
  return query
  select v.id, v.user_id, p.first_name, p.last_name, p.email, p.member_code, v.status, v.file_size, v.file_type,
         v.reject_reason, v.created_at, v.reviewed_at,
         (select count(*)::int from public.student_verifications r
           where r.user_id = v.user_id and r.status = 'rejected' and r.id <> v.id),
         v.valid_until, p.student_until, coalesce(p.is_student, false)
    from public.student_verifications v
    left join public.profiles p on p.id = v.user_id
   where (p_status is null or v.status = p_status)
   order by case when v.status = 'pending' then v.created_at end asc,
            v.reviewed_at desc nulls last
   limit least(greatest(coalesce(p_limit, 100), 1), 500);
end $$;

-- -----------------------------------------------------------------------------
-- Uygulama: kendi seviyem (student_until eklendi)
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
    'student_until', p.student_until,
    'student_tier', public.student_tier_id(),
    'verification', (select jsonb_build_object('id', v.id, 'status', v.status, 'reject_reason', v.reject_reason,
                       'file_type', v.file_type, 'created_at', v.created_at, 'reviewed_at', v.reviewed_at,
                       'valid_until', v.valid_until)
                       from public.student_verifications v where v.user_id = v_user
                      order by v.created_at desc limit 1)
  );
end $$;

-- -----------------------------------------------------------------------------
-- Günlük iş: yaklaşan bitişe hatırlatma, süresi dolanın öğrenciliğini kapat
-- -----------------------------------------------------------------------------
create or replace function public.expire_student_discounts()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_today date := public.tr_today();
  v_warned int := 0;
  v_expired int := 0;
begin
  -- 14 gün kala, tek sefer
  for r in
    select p.id, p.student_until from public.profiles p
     where p.is_student and p.student_until is not null
       and p.student_until >= v_today and p.student_until <= v_today + 14
       and p.student_expiry_notified_at is null
  loop
    update public.profiles set student_expiry_notified_at = now() where id = r.id;
    perform public.notify_user(r.id, 'system', 'Öğrenci indirimin yakında bitiyor 🎓',
      'Öğrenci indirimin ' || to_char(r.student_until, 'DD.MM.YYYY') ||
      ' tarihinde sona eriyor. Öğrenciliğin sürüyorsa güncel belgeni yükleyerek uzatabilirsin.', '/student');
    v_warned := v_warned + 1;
  end loop;

  -- Son geçerli gün geçti
  for r in
    select p.id, p.student_until from public.profiles p
     where p.is_student and p.student_until is not null and p.student_until < v_today
  loop
    update public.profiles set is_student = false, student_expiry_notified_at = null where id = r.id;
    perform public.notify_user(r.id, 'system', 'Öğrenci indirimin sona erdi',
      'Öğrenci indiriminin süresi ' || to_char(r.student_until, 'DD.MM.YYYY') ||
      ' tarihinde doldu. Öğrenciliğin sürüyorsa güncel belgeni yükleyip yeniden başvurabilirsin.', '/student');
    insert into public.admin_audit_log (actor_id, action, target_type, target_id, details)
    values (null, 'student_expired', 'profile', r.id::text, jsonb_build_object('student_until', r.student_until));
    v_expired := v_expired + 1;
  end loop;

  return jsonb_build_object('warned', v_warned, 'expired', v_expired);
end $$;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') or exists (select 1 from pg_namespace where nspname = 'cron') then
    -- 21:05 UTC = 00:05 TSİ
    perform cron.schedule('serenity-student-expiry', '5 21 * * *', 'select public.expire_student_discounts()');
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Yetkiler
-- -----------------------------------------------------------------------------
revoke execute on function
  public.finalize_student_verification(uuid, boolean, uuid, text, date),
  public.admin_list_student_verifications(text, int),
  public.my_level(),
  public.expire_student_discounts()
from public, anon, authenticated;

grant execute on function
  public.finalize_student_verification(uuid, boolean, uuid, text, date),
  public.admin_list_student_verifications(text, int),
  public.my_level(),
  public.expire_student_discounts()
to service_role;

grant execute on function
  public.my_level(),
  public.admin_list_student_verifications(text, int)
to authenticated;
