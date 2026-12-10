-- =============================================================================
-- Personel hedef & prim + personel analizi (Koordinat staff_goals.sql + staff_scans.sql)
-- =============================================================================
-- Yönetici Ayarlar > Panel Kullanıcıları > (personel) Düzenle'den günlük / haftalık / aylık
-- YENİ ÜYE hedefi, üye başına ücret ve aylık prim girer; personel QR ekranının üstünde
-- hedef kartlarını, sağında "Aylık Prim ve Ücret Durumu" kartını görür (my_staff_progress).
-- Analiz > Personel bölümü personel başına özet gösterir (analytics_staff).
--
-- KOORDİNAT'TAN FARK — okutmanın personeli:
--   Koordinat'ta qr_tokens 1 saat sonra silindiği için okutma anında ayrı bir qr_scans tablosu
--   yazılıyordu. Serenity'de buna gerek yok: her kasa işlemi loyalty_events'e personeliyle
--   (staff_id) yazılır —
--     claim_qr_token     → staff_id = qr_tokens.created_by (QR'ı üreten panel hesabı)
--     staff_add_stamps / staff_redeem_reward / staff_use_coupon → staff_id = auth.uid()
--   ve defter kalıcıdır. Bu yüzden ölçütler doğrudan loyalty_events'ten hesaplanır:
--     okutma (scans)   : purchase + reward_redeemed + coupon_used olayları
--     yaprak           : purchase olaylarındaki stamps_delta toplamı
--     ücretsiz kahve   : reward_redeemed adedi
--     kupon            : coupon_used adedi (Koordinat'taki "doğum günü" sütununun yerinde)
--     kart tamamlatan  : reward_earned adedi (o işlemde kart doldu)
--
-- YENİ ÜYE — "bu personel yeni üye kazandırdı" (Koordinat ile aynı tanım):
--   müşterinin İLK purchase olayı bu personelin + üyelik bu işlemden en fazla N dk önce açılmış
--   (varsayılan 10). Evde önceden kaydolup günler sonra gelen, ücretsiz kahve ve kupon sayılmaz;
--   müşteri başına bir kez. ⚠️ my_staff_progress'teki 10 dk, analytics_staff'ın
--   p_new_window_min varsayılanıyla eşleşmeli.
-- DÖNEMLER Türkiye saatine göre: bugün 00:00, haftanın pazartesisi, ayın 1'i.
-- =============================================================================

create table if not exists public.staff_goals (
  staff_id     uuid primary key references public.profiles (id) on delete cascade,
  day_target   int check (day_target is null or day_target > 0),
  week_target  int check (week_target is null or week_target > 0),
  month_target int check (month_target is null or month_target > 0),
  -- ÜCRET + PRİM. Hepsi personel başına, yönetici panelden girer.
  --   fee_per_member      — kazandırılan HER yeni üye için ücret (₺). NULL = yok.
  --   bonus_amount        — aylık hedefin TAMAMINDA (%100) kazanılan prim (₺). NULL = prim yok.
  --                         Prim ORANLIDIR: hedefin %86'sında primin %86'sı birikir (en fazla %100).
  --   bonus_threshold_pct — biriken primin kesinleşmesi için aylık hedefin yüzde kaçına ULAŞILMALI (>=).
  -- Prim aylık hedefe bağlıdır: month_target yoksa prim hesaplanmaz.
  fee_per_member      numeric(10, 2) check (fee_per_member is null or fee_per_member >= 0),
  bonus_amount        numeric(10, 2) check (bonus_amount is null or bonus_amount >= 0),
  bonus_threshold_pct int not null default 80 check (bonus_threshold_pct between 1 and 100),
  updated_at   timestamptz not null default now(),
  updated_by   uuid references public.profiles (id) on delete set null
);

alter table public.staff_goals enable row level security;

-- Personel yalnız KENDİ hedefini okur; hedefi yalnız yönetici yazar.
drop policy if exists staff_goals_select on public.staff_goals;
create policy staff_goals_select on public.staff_goals for select to authenticated
  using (staff_id = auth.uid() or public.is_admin());
drop policy if exists staff_goals_admin_write on public.staff_goals;
create policy staff_goals_admin_write on public.staff_goals for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

revoke all on public.staff_goals from anon, authenticated;
grant select, insert, update, delete on public.staff_goals to authenticated;

-- updated_by / updated_at sunucuda dolar; her değişiklik denetim kaydına yazılır.
create or replace function public._staff_goals_touch()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op <> 'DELETE' then
    new.updated_at := now();
    new.updated_by := coalesce(auth.uid(), new.updated_by);
  end if;
  if auth.uid() is not null then
    insert into public.admin_audit_log (actor_id, action, target_type, target_id, details)
    values (auth.uid(), 'staff_goals_' || lower(tg_op), 'profile', coalesce(new.staff_id, old.staff_id)::text,
      case when tg_op = 'DELETE' then jsonb_build_object('old', to_jsonb(old) - 'updated_by')
           else jsonb_build_object('new', to_jsonb(new) - 'updated_by') end);
  end if;
  return coalesce(new, old);
end $$;

drop trigger if exists staff_goals_touch on public.staff_goals;
create trigger staff_goals_touch before insert or update on public.staff_goals
  for each row execute function public._staff_goals_touch();
drop trigger if exists staff_goals_audit_delete on public.staff_goals;
create trigger staff_goals_audit_delete after delete on public.staff_goals
  for each row execute function public._staff_goals_touch();

-- Personel başına dönem sorguları için.
create index if not exists loyalty_events_staff_idx on public.loyalty_events (staff_id, created_at desc)
  where staff_id is not null;


-- -----------------------------------------------------------------------------
-- İlk alışverişi [p_from, p_to) aralığına düşen müşteriler (kim, hangi personelle, ne zaman,
-- üyelik ne zaman açıldı). İstemci çağıramaz; aşağıdaki iki RPC kullanır.
-- -----------------------------------------------------------------------------
create or replace function public._staff_first_purchases(p_from timestamptz, p_to timestamptz)
returns table (user_id uuid, staff_id uuid, first_at timestamptz, registered_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select f.user_id, f.staff_id, f.created_at, p.created_at
    from (
      select distinct on (e.user_id) e.user_id, e.staff_id, e.created_at
        from public.loyalty_events e
       where e.kind = 'purchase'
         and e.user_id in (
           select e2.user_id from public.loyalty_events e2
            where e2.kind = 'purchase' and e2.created_at >= p_from and e2.created_at < p_to)
       order by e.user_id, e.created_at, e.id
    ) f
    join public.profiles p on p.id = f.user_id
   where f.created_at >= p_from and f.created_at < p_to
$$;


-- -----------------------------------------------------------------------------
-- QR ekranı: oturumdaki personelin hedefleri + gerçekleşen + kazanç
-- -----------------------------------------------------------------------------
-- { first_name, goals: { day, week, month }, done: { day, week, month },
--   pay: { fee_per_member, bonus_amount, threshold_pct, month_pct, eligible,
--          earned_fee, accrued_bonus, accrued_total,   ← birikmiş (eşik öncesi dahil)
--          earned_bonus, earned_total } }              ← kesinleşmiş (ödenecek)
-- Hedef satırı yoksa goals alanları null döner (ekran hiçbir şey çizmez).
-- Kazanç SUNUCUDA hesaplanır — ekran yalnız gösterir (tek tanım burada).
create or replace function public.my_staff_progress()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_local timestamp := now() at time zone 'Europe/Istanbul';
  v_day   timestamptz := date_trunc('day', v_local) at time zone 'Europe/Istanbul';
  v_week  timestamptz := date_trunc('week', v_local) at time zone 'Europe/Istanbul';
  v_month timestamptz := date_trunc('month', v_local) at time zone 'Europe/Istanbul';
  g       public.staff_goals%rowtype;
  v_done  jsonb;
  v_mdone int;
  v_pct   numeric;
  v_elig  boolean;
  v_fee   numeric;
  v_accr  numeric;
  v_bonus numeric;
begin
  if v_uid is null or not public.is_panel_user() then
    return null;
  end if;
  select * into g from public.staff_goals where staff_id = v_uid;

  select jsonb_build_object(
    'day',   count(distinct f.user_id) filter (where f.first_at >= v_day),
    'week',  count(distinct f.user_id) filter (where f.first_at >= v_week),
    'month', count(distinct f.user_id) filter (where f.first_at >= v_month)
  ) into v_done
  -- Hafta önceki aya taşabilir (ör. ayın 2'si çarşamba) → ikisinden erkeni.
  from public._staff_first_purchases(least(v_month, v_week), now() + interval '1 second') f
  where f.staff_id = v_uid
    and f.first_at - f.registered_at <= interval '10 minutes';

  v_mdone := (v_done ->> 'month')::int;
  v_pct   := case when g.month_target > 0 then v_mdone * 100.0 / g.month_target end;
  -- Eşik >= ile: "%80'e ulaşınca" hak kazanılır (ekrandaki metinle aynı).
  v_elig  := coalesce(v_pct >= g.bonus_threshold_pct, false);
  v_fee   := coalesce(g.fee_per_member, 0) * v_mdone;
  v_accr  := round(coalesce(g.bonus_amount, 0) * least(coalesce(v_pct, 0), 100) / 100, 2);
  v_bonus := case when v_elig then v_accr else 0 end;

  return jsonb_build_object(
    'first_name', (select nullif(trim(p.first_name), '') from public.profiles p where p.id = v_uid),
    'goals', jsonb_build_object('day', g.day_target, 'week', g.week_target, 'month', g.month_target),
    'done', v_done,
    -- Aylık hedef varsa tutar girilmemiş olsa da döner: QR ekranı kartı çizer ve
    -- "tutar belirlenmedi" der (kart sessizce kaybolmasın).
    'pay', case when g.month_target is null and g.fee_per_member is null and g.bonus_amount is null
      then null else jsonb_build_object(
      'fee_per_member', g.fee_per_member,
      'bonus_amount',   g.bonus_amount,
      'threshold_pct',  g.bonus_threshold_pct,
      'month_pct',      round(v_pct, 1),
      'eligible',       v_elig,
      'earned_fee',     v_fee,
      'accrued_bonus',  v_accr,
      'accrued_total',  v_fee + v_accr,
      'earned_bonus',   v_bonus,
      'earned_total',   v_fee + v_bonus
    ) end
  );
end $$;


-- -----------------------------------------------------------------------------
-- Personel analizi (Analiz modülü yetkisi). Aralık [p_from, p_to).
-- -----------------------------------------------------------------------------
-- { window_min, staff: [ { staff_id, name, email, role, scans, stamp_coffees, free_coffees,
--     coupons, customers, new_customers, earned_free, last_scan_at } ], unassigned: { scans, … } }
-- Tüm PERSONEL (role='staff') işlemi olmasa da listelenir; yöneticiler listelenmez
-- (Koordinat kararı). unassigned: personeli silinmiş / bilinmeyen işlemler.
create or replace function public.analytics_staff(p_from timestamptz, p_to timestamptz, p_new_window_min int default 10)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_win interval := make_interval(mins => greatest(1, least(coalesce(p_new_window_min, 10), 1440)));
begin
  perform public._need('analytics');
  if p_from is null or p_to is null or p_to <= p_from then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  return (
    with s as (
      select e.* from public.loyalty_events e
       where e.created_at >= p_from and e.created_at < p_to
         and e.kind in ('purchase', 'reward_redeemed', 'coupon_used', 'reward_earned')
    ),
    fresh as (
      select f.staff_id, count(distinct f.user_id) as n
        from public._staff_first_purchases(p_from, p_to) f
       where f.first_at - f.registered_at <= v_win
       group by f.staff_id
    ),
    agg as (
      select
        s.staff_id,
        count(*) filter (where s.kind <> 'reward_earned') as scans,
        coalesce(sum(s.stamps_delta) filter (where s.kind = 'purchase'), 0) as stamp_coffees,
        count(*) filter (where s.kind = 'reward_redeemed') as free_coffees,
        count(*) filter (where s.kind = 'coupon_used') as coupons,
        count(distinct s.user_id) filter (where s.kind <> 'reward_earned') as customers,
        count(*) filter (where s.kind = 'reward_earned') as earned_free,
        max(s.created_at) filter (where s.kind <> 'reward_earned') as last_scan_at
      from s
      group by s.staff_id
    ),
    people as (
      select p.id as staff_id from public.profiles p where p.role = 'staff'
      union
      select a.staff_id from agg a where a.staff_id is not null and a.scans > 0
    ),
    rows as (
      select
        pe.staff_id,
        coalesce(nullif(trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''),
          p.email, 'Silinmiş hesap') as name,
        p.email,
        coalesce(p.role, 'deleted') as role,
        coalesce(a.scans, 0) as scans,
        coalesce(a.stamp_coffees, 0) as stamp_coffees,
        coalesce(a.free_coffees, 0) as free_coffees,
        coalesce(a.coupons, 0) as coupons,
        coalesce(a.customers, 0) as customers,
        coalesce(fr.n, 0) as new_customers,
        coalesce(a.earned_free, 0) as earned_free,
        a.last_scan_at
      from people pe
      left join public.profiles p on p.id = pe.staff_id
      left join agg a on a.staff_id = pe.staff_id
      left join fresh fr on fr.staff_id = pe.staff_id
      -- ⚠️ YÖNETİCİLER LİSTELENMEZ (Koordinat kararı).
      where coalesce(p.role, 'deleted') <> 'admin'
    )
    select jsonb_build_object(
      'window_min', (extract(epoch from v_win) / 60)::int,
      'staff', coalesce((select jsonb_agg(to_jsonb(r) order by r.scans desc, r.name) from rows r), '[]'::jsonb),
      'unassigned', coalesce((
        select jsonb_build_object(
          'scans', a.scans, 'stamp_coffees', a.stamp_coffees, 'free_coffees', a.free_coffees,
          'coupons', a.coupons, 'new_customers', coalesce((select fr.n from fresh fr where fr.staff_id is null), 0)
        ) from agg a where a.staff_id is null
      ), jsonb_build_object('scans', 0))
    )
  );
end $$;

revoke all on function public._staff_goals_touch() from public, anon, authenticated;
revoke all on function public._staff_first_purchases(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.my_staff_progress() from public, anon;
revoke all on function public.analytics_staff(timestamptz, timestamptz, int) from public, anon;
grant execute on function public.my_staff_progress(), public.analytics_staff(timestamptz, timestamptz, int) to authenticated;
