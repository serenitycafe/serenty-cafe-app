-- =============================================================================
-- Serenity Cafe — 03 · Sadakat: Huzur Kartı hesabı, hareket defteri, kasa QR'ı (yaprak /
-- ücretsiz kahve / kupon), Günün Çarkı ve kuponlar, kahve hediyesi, davet, favoriler.
-- Bakiye alanları yalnız bu dosyadaki SECURITY DEFINER fonksiyonlarla değişir.
-- İş hataları istemciye { ok:false, code } olarak döner; yalnız oturum yoksa exception atılır.
-- =============================================================================

create table public.loyalty_accounts (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  stamps int not null default 0 check (stamps >= 0),          -- karttaki yaprak
  rewards int not null default 0 check (rewards >= 0),        -- kullanılabilir ücretsiz kahve
  total_coffee int not null default 0 check (total_coffee >= 0),
  rewards_redeemed int not null default 0 check (rewards_redeemed >= 0),
  last_purchase_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.loyalty_accounts enable row level security;
create trigger loyalty_accounts_updated before update on public.loyalty_accounts
  for each row execute function public.set_updated_at();
create policy loyalty_accounts_read on public.loyalty_accounts for select to authenticated
  using (user_id = auth.uid() or public.has_panel_perm_any(array['customers', 'qr']));
revoke all on public.loyalty_accounts from anon, authenticated;
grant select on public.loyalty_accounts to authenticated;

-- Hareket defteri: uygulamadaki "Kahve geçmişi" ve paneldeki müşteri geçmişi buradan gelir.
create table public.loyalty_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('purchase', 'reward_earned', 'reward_redeemed', 'reward_refund', 'gift_sent',
    'gift_received', 'referral', 'game_prize', 'wheel_won', 'coupon_used', 'admin_adjust', 'welcome')),
  stamps_delta int not null default 0,
  rewards_delta int not null default 0,
  title text not null,
  description text,
  staff_id uuid references auth.users (id) on delete set null,
  ref text,
  created_at timestamptz not null default now()
);
alter table public.loyalty_events enable row level security;
create index loyalty_events_user_idx on public.loyalty_events (user_id, created_at desc);
create index loyalty_events_kind_idx on public.loyalty_events (kind, created_at desc);
create policy loyalty_events_read on public.loyalty_events for select to authenticated
  using (user_id = auth.uid() or public.has_panel_perm_any(array['customers', 'activity', 'analytics']));
revoke all on public.loyalty_events from anon, authenticated;
grant select on public.loyalty_events to authenticated;

-- Basit hız sınırı (sayaç). İstemci erişemez.
create table public.rate_hits (
  user_id uuid not null references public.profiles (id) on delete cascade,
  key text not null,
  at timestamptz not null default now()
);
alter table public.rate_hits enable row level security;
create index rate_hits_idx on public.rate_hits (user_id, key, at desc);
revoke all on public.rate_hits from anon, authenticated;

create or replace function public._rate_ok(p_user uuid, p_key text, p_max int, p_window interval)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.rate_hits r where r.user_id = p_user and r.key = p_key and r.at > now() - p_window) >= p_max then
    return false;
  end if;
  insert into public.rate_hits (user_id, key) values (p_user, p_key);
  return true;
end $$;

-- -----------------------------------------------------------------------------
-- Yeni kullanıcı: profil + sadakat hesabı. Kayıt bilgileri signUp options.data
-- (raw_user_meta_data) ya da Apple/Google sağlayıcı verisiyle gelir; değerler burada temizlenir.
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_birth date;
  v_full text := trim(coalesce(m ->> 'full_name', m ->> 'name', ''));
  v_first text := left(trim(coalesce(nullif(m ->> 'first_name', ''), nullif(m ->> 'given_name', ''),
                                     nullif(split_part(v_full, ' ', 1), ''), '')), 40);
  v_last text := nullif(left(trim(coalesce(nullif(m ->> 'last_name', ''), nullif(m ->> 'family_name', ''),
                                  nullif(trim(substr(v_full, length(split_part(v_full, ' ', 1)) + 1)), ''), '')), 40), '');
  v_phone text := nullif(regexp_replace(coalesce(m ->> 'phone', new.phone, ''), '[^0-9+ ]', '', 'g'), '');
  v_ref uuid;
  v_welcome int := greatest(0, public.setting_int('loyalty.welcome_stamps', 0));
begin
  begin
    v_birth := (m ->> 'birth_date')::date;
    if v_birth < date '1900-01-01' or v_birth > public.tr_today() then v_birth := null; end if;
  exception when others then
    v_birth := null;
  end;
  if v_phone is not null and v_phone !~ '^\+?[0-9 ]{10,16}$' then v_phone := null; end if;
  if nullif(m ->> 'invite_code', '') is not null then
    select p.id into v_ref from public.profiles p where p.invite_code = upper(trim(m ->> 'invite_code')) and p.is_active;
  end if;

  insert into public.profiles (id, email, phone, first_name, last_name, birth_date, member_code, invite_code,
    terms_accepted_at, terms_version, marketing_consent_at, referred_by)
  values (new.id, new.email, v_phone, v_first, v_last, v_birth, public.new_member_code(), public.new_invite_code(),
    case when m ? 'terms_version' then now() end,
    left(m ->> 'terms_version', 20),
    case when (m ->> 'marketing_consent') = 'true' then now() end,
    v_ref)
  on conflict (id) do nothing;

  insert into public.loyalty_accounts (user_id, stamps) values (new.id, 0) on conflict (user_id) do nothing;
  if v_welcome > 0 then
    perform public._add_stamps(new.id, v_welcome, 'welcome', 'Hoş geldin', 'Serenity''ye hoş geldin: +' || v_welcome || ' yaprak.');
  end if;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- E-posta değişince profile yansıt.
create or replace function public.handle_user_email_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end $$;
create trigger on_auth_user_updated after update of email on auth.users
  for each row execute function public.handle_user_email_change();

-- -----------------------------------------------------------------------------
-- İç yardımcılar (istemci çağıramaz)
-- -----------------------------------------------------------------------------

-- Oturumdaki aktif kullanıcının kimliği; oturum yoksa ya da hesap pasifse hata.
create or replace function public._require_user()
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare v uuid := auth.uid();
begin
  if v is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not exists (select 1 from public.profiles p where p.id = v and p.is_active) then
    raise exception 'account_disabled' using errcode = '42501';
  end if;
  return v;
end $$;

-- Yaprak ekler; kart dolunca ücretsiz kahveye çevirir.
create or replace function public._add_stamps(p_user uuid, p_count int, p_kind text, p_title text, p_desc text,
  p_staff uuid default null, p_ref text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_goal int := greatest(1, public.setting_int('loyalty.stamp_goal', 8));
  a public.loyalty_accounts;
  v_total int;
  v_earned int;
begin
  select * into a from public.loyalty_accounts where user_id = p_user for update;
  if not found then
    insert into public.loyalty_accounts (user_id) values (p_user) returning * into a;
  end if;
  if coalesce(p_count, 0) <= 0 then
    return jsonb_build_object('stamps', a.stamps, 'rewards', a.rewards, 'rewards_earned', 0, 'goal', v_goal);
  end if;
  v_total := a.stamps + p_count;
  v_earned := v_total / v_goal;
  update public.loyalty_accounts
     set stamps = v_total % v_goal, rewards = rewards + v_earned
   where user_id = p_user
  returning * into a;

  insert into public.loyalty_events (user_id, kind, stamps_delta, title, description, staff_id, ref)
  values (p_user, p_kind, p_count, p_title, p_desc, p_staff, p_ref);
  if v_earned > 0 then
    insert into public.loyalty_events (user_id, kind, rewards_delta, title, description, staff_id, ref)
    values (p_user, 'reward_earned', v_earned, 'Kartın doldu',
      case when v_earned = 1 then '1 kahve hediye tanımlandı' else v_earned || ' kahve hediye tanımlandı' end,
      p_staff, p_ref);
  end if;
  return jsonb_build_object('stamps', a.stamps, 'rewards', a.rewards, 'rewards_earned', v_earned, 'goal', v_goal);
end $$;

-- -----------------------------------------------------------------------------
-- Günün Çarkı kuponları
-- -----------------------------------------------------------------------------
create table public.user_coupons (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  prize_id text references public.wheel_prizes (id) on update cascade on delete set null,
  -- Kazanıldığı andaki dilim bilgisi (panelde dilim değişse de kupon aynı kalır).
  prize jsonb not null check (jsonb_typeof(prize) = 'object'),
  source text not null default 'wheel' check (source in ('wheel', 'admin')),
  won_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  used_token text
);
alter table public.user_coupons enable row level security;
create index user_coupons_user_idx on public.user_coupons (user_id, won_at desc);
create index user_coupons_used_idx on public.user_coupons (used_at desc) where used_at is not null;
create policy user_coupons_read on public.user_coupons for select to authenticated
  using (user_id = auth.uid() or public.has_panel_perm_any(array['customers', 'wheel', 'activity']));
revoke all on public.user_coupons from anon, authenticated;
grant select on public.user_coupons to authenticated;

create table public.wheel_spins (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  prize_id text references public.wheel_prizes (id) on update cascade on delete set null,
  coupon_id uuid references public.user_coupons (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.wheel_spins enable row level security;
create index wheel_spins_user_idx on public.wheel_spins (user_id, created_at desc);
create index wheel_spins_created_idx on public.wheel_spins (created_at desc);
create policy wheel_spins_read on public.wheel_spins for select to authenticated
  using (user_id = auth.uid() or public.has_panel_perm_any(array['wheel', 'analytics']));
revoke all on public.wheel_spins from anon, authenticated;
grant select on public.wheel_spins to authenticated;

-- Çarkın sıradaki hakkı (null = şimdi çevirebilir).
create or replace function public._wheel_next_at(p_user uuid)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select case when s.created_at + make_interval(hours => greatest(1, public.setting_int('wheel.cooldown_hours', 24))) > now()
              then s.created_at + make_interval(hours => greatest(1, public.setting_int('wheel.cooldown_hours', 24))) end
    from public.wheel_spins s where s.user_id = p_user order by s.created_at desc limit 1
$$;

-- Çarkı çevirir: dilim sunucuda, ağırlığa göre kriptografik rastgelelikle seçilir.
-- Dönen index, aktif dilimlerin (sort, id) sırasındaki konumudur; uygulama çarkı aynı sırayla çizer.
create or replace function public.spin_wheel()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public._require_user();
  v_next timestamptz;
  v_total int;
  v_r double precision;
  v_acc int := 0;
  v_idx int := 0;
  v_pick public.wheel_prizes;
  v_pick_idx int;
  p record;
  c public.user_coupons;
  v_days int;
begin
  if not public.setting_bool('wheel.enabled', true) then
    return jsonb_build_object('ok', false, 'code', 'disabled');
  end if;
  -- Aynı kullanıcının eşzamanlı iki çevirmesini engelle.
  perform 1 from public.loyalty_accounts where user_id = v_user for update;
  v_next := public._wheel_next_at(v_user);
  if v_next is not null then
    return jsonb_build_object('ok', false, 'code', 'cooldown', 'next_at', v_next);
  end if;
  select coalesce(sum(weight), 0) into v_total from public.wheel_prizes where is_active;
  if v_total <= 0 then
    return jsonb_build_object('ok', false, 'code', 'no_prizes');
  end if;
  v_r := public.secure_random() * v_total;
  for p in select * from public.wheel_prizes w where w.is_active order by w.sort, w.id loop
    if v_pick.id is null and p.weight > 0 then
      v_acc := v_acc + p.weight;
      if v_r < v_acc then
        select * into v_pick from public.wheel_prizes where id = p.id;
        v_pick_idx := v_idx;
      end if;
    end if;
    v_idx := v_idx + 1;
  end loop;
  if v_pick.id is null then
    -- Yuvarlama payı: son ağırlıklı dilim.
    select w.* into v_pick from public.wheel_prizes w where w.is_active and w.weight > 0 order by w.sort desc, w.id desc limit 1;
    select count(*) into v_pick_idx from public.wheel_prizes w where w.is_active and (w.sort, w.id) < (v_pick.sort, v_pick.id);
  end if;

  v_days := coalesce(v_pick.valid_days, least(90, greatest(1, public.setting_int('wheel.coupon_days', 7))));
  insert into public.user_coupons (user_id, prize_id, prize, source, expires_at)
  values (v_user, v_pick.id, jsonb_build_object('id', v_pick.id, 'icon', v_pick.icon, 'value', v_pick.value, 'label', v_pick.label,
            'title', v_pick.title, 'detail', v_pick.detail, 'tone', v_pick.tone),
          'wheel', now() + make_interval(days => v_days))
  returning * into c;
  insert into public.wheel_spins (user_id, prize_id, coupon_id) values (v_user, v_pick.id, c.id);
  insert into public.loyalty_events (user_id, kind, title, description, ref)
  values (v_user, 'wheel_won', 'Çarktan kupon kazandın', v_pick.title, 'coupon:' || c.id);

  return jsonb_build_object('ok', true, 'index', v_pick_idx, 'prize_id', v_pick.id,
    'coupon', jsonb_build_object('id', c.id, 'prize_id', c.prize_id, 'prize', c.prize, 'won_at', c.won_at, 'expires_at', c.expires_at),
    'next_at', public._wheel_next_at(v_user));
end $$;

-- -----------------------------------------------------------------------------
-- Kasa QR'ı: panel tek kullanımlık, kısa ömürlü kod üretir; müşteri uygulamayla okutur.
-- QR içeriği: SERENITY:QR:<token>
-- Müşteri okuturken ne yapacağını seçer: 'stamp' (yaprak), 'redeem' (ücretsiz kahve),
-- 'coupon' (çark kuponu). Sonuç kasa ekranına Realtime ile düşer (used_label).
-- -----------------------------------------------------------------------------
create table public.qr_tokens (
  token text primary key check (token ~ '^[A-Za-z0-9]{20,40}$'),
  stamps int not null default 1 check (stamps between 1 and 10),
  note text check (char_length(note) <= 80),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by uuid references public.profiles (id) on delete set null,
  used_action text check (used_action in ('stamp', 'redeem', 'coupon')),
  used_label text check (char_length(used_label) <= 160),
  cancelled_at timestamptz
);
alter table public.qr_tokens enable row level security;
create index qr_tokens_creator_idx on public.qr_tokens (created_by, created_at desc);
create index qr_tokens_used_idx on public.qr_tokens (used_at desc) where used_at is not null;
create policy qr_tokens_panel_read on public.qr_tokens for select to authenticated
  using (public.has_panel_perm_any(array['qr', 'activity', 'analytics']));
revoke all on public.qr_tokens from anon, authenticated;
grant select on public.qr_tokens to authenticated;

create or replace function public.issue_qr_token(p_stamps int default 1, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_token text;
  v_ttl int := least(900, greatest(30, public.setting_int('loyalty.qr_ttl_seconds', 120)));
  v_exp timestamptz := now() + make_interval(secs => v_ttl);
begin
  if not public.has_panel_perm('qr', true) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_stamps is null or p_stamps < 1 or p_stamps > least(10, public.setting_int('loyalty.max_stamps_per_qr', 10)) then
    return jsonb_build_object('ok', false, 'code', 'invalid_stamps');
  end if;
  -- Aynı kasiyerin kullanılmamış eski kodu geçersiz olur (dönen QR).
  update public.qr_tokens set cancelled_at = now()
   where created_by = auth.uid() and used_at is null and cancelled_at is null and expires_at > now();
  v_token := public.random_code(28, 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789');
  insert into public.qr_tokens (token, stamps, note, created_by, expires_at)
  values (v_token, p_stamps, left(nullif(trim(p_note), ''), 80), auth.uid(), v_exp);
  return jsonb_build_object('ok', true, 'token', v_token, 'payload', 'SERENITY:QR:' || v_token, 'expires_at', v_exp, 'ttl', v_ttl, 'stamps', p_stamps);
end $$;

create or replace function public.cancel_qr_token(p_token text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_panel_perm('qr', true) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.qr_tokens set cancelled_at = now()
   where token = p_token and used_at is null and cancelled_at is null
     and (created_by = auth.uid() or public.is_admin());
end $$;

-- Müşteri QR'ı okuttu.
create or replace function public.claim_qr_token(p_token text, p_mode text default 'stamp', p_coupon uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public._require_user();
  t public.qr_tokens;
  p public.profiles;
  a public.loyalty_accounts;
  c public.user_coupons;
  v_res jsonb;
  v_ref_res jsonb;
  v_today_count int;
  v_ref_bonus int := 0;
  v_ref_stamps int := greatest(0, public.setting_int('referral.reward_stamps', 1));
  v_name text;
  v_mode text := coalesce(p_mode, 'stamp');
begin
  if v_mode not in ('stamp', 'redeem', 'coupon') then
    return jsonb_build_object('ok', false, 'code', 'invalid_mode');
  end if;
  -- Kaba kuvvet denemesine karşı: dakikada en fazla 20 okutma denemesi.
  if not public._rate_ok(v_user, 'qr_claim', 20, interval '1 minute') then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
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

  select * into p from public.profiles where id = v_user;
  v_name := public.short_name(p.first_name, p.last_name);
  select * into a from public.loyalty_accounts where user_id = v_user for update;

  -- ---- Ücretsiz kahve kullanımı ----
  if v_mode = 'redeem' then
    if a.rewards < 1 then
      return jsonb_build_object('ok', false, 'code', 'no_reward');
    end if;
    update public.loyalty_accounts set rewards = rewards - 1, rewards_redeemed = rewards_redeemed + 1 where user_id = v_user
    returning * into a;
    insert into public.loyalty_events (user_id, kind, rewards_delta, title, description, staff_id, ref)
    values (v_user, 'reward_redeemed', -1, 'Ücretsiz kahve kullanıldı', 'Afiyet olsun!', t.created_by, 'qr:' || left(p_token, 8));
    update public.qr_tokens set used_at = now(), used_by = v_user, used_action = 'redeem',
      used_label = v_name || ' · ücretsiz kahve kullandı' where token = p_token;
    return jsonb_build_object('ok', true, 'mode', 'redeem', 'stamps', a.stamps, 'rewards', a.rewards);
  end if;

  -- ---- Çark kuponu kullanımı ----
  if v_mode = 'coupon' then
    select * into c from public.user_coupons where id = p_coupon and user_id = v_user for update;
    if not found then
      return jsonb_build_object('ok', false, 'code', 'coupon_not_found');
    end if;
    if c.used_at is not null then
      return jsonb_build_object('ok', false, 'code', 'coupon_used');
    end if;
    if c.expires_at <= now() then
      return jsonb_build_object('ok', false, 'code', 'coupon_expired');
    end if;
    update public.user_coupons set used_at = now(), used_token = left(p_token, 8) where id = c.id;
    insert into public.loyalty_events (user_id, kind, title, description, staff_id, ref)
    values (v_user, 'coupon_used', 'Çark kuponu kullanıldı', c.prize ->> 'title', t.created_by, 'coupon:' || c.id);
    update public.qr_tokens set used_at = now(), used_by = v_user, used_action = 'coupon',
      used_label = left(v_name || ' · kupon: ' || coalesce(c.prize ->> 'title', 'İndirim'), 160) where token = p_token;
    return jsonb_build_object('ok', true, 'mode', 'coupon', 'coupon_id', c.id, 'prize', c.prize, 'stamps', a.stamps, 'rewards', a.rewards);
  end if;

  -- ---- Yaprak ----
  select count(*) into v_today_count from public.loyalty_events e
   where e.user_id = v_user and e.kind = 'purchase'
     and e.created_at >= (public.tr_today()::timestamp at time zone 'Europe/Istanbul');
  if v_today_count >= public.setting_int('loyalty.max_qr_per_day', 10) then
    return jsonb_build_object('ok', false, 'code', 'daily_limit');
  end if;

  update public.qr_tokens set used_at = now(), used_by = v_user, used_action = 'stamp',
    used_label = v_name || ' · +' || t.stamps || ' yaprak' where token = p_token;

  v_res := public._add_stamps(v_user, t.stamps, 'purchase', coalesce(t.note, 'Kasada okutma'),
    '+' || t.stamps || ' yaprak', t.created_by, 'qr:' || left(p_token, 8));
  update public.loyalty_accounts
     set total_coffee = total_coffee + t.stamps, last_purchase_at = now()
   where user_id = v_user;

  -- Davet ödülü: davet edilen ilk kahvesini alınca iki tarafa da yaprak.
  if p.referred_by is not null and p.referral_rewarded_at is null and v_ref_stamps > 0 then
    update public.profiles set referral_rewarded_at = now() where id = v_user;
    v_ref_res := public._add_stamps(v_user, v_ref_stamps, 'referral', 'Davet hediyesi', 'Arkadaşının davetiyle +' || v_ref_stamps || ' yaprak');
    if exists (select 1 from public.profiles r where r.id = p.referred_by and r.is_active) then
      perform public._add_stamps(p.referred_by, v_ref_stamps, 'referral', 'Davet ödülü',
        coalesce(nullif(p.first_name, ''), 'Arkadaşın') || ' katıldı · +' || v_ref_stamps || ' yaprak');
      perform public.notify_user(p.referred_by, 'loyalty', 'Davetin kabul edildi',
        coalesce(nullif(p.first_name, ''), 'Arkadaşın') || ' ilk kahvesini aldı, kartına ' || v_ref_stamps || ' yaprak eklendi.', '/history');
    end if;
    v_ref_bonus := v_ref_stamps;
    v_res := jsonb_build_object('stamps', (v_ref_res ->> 'stamps')::int, 'rewards', (v_ref_res ->> 'rewards')::int,
      'rewards_earned', coalesce((v_res ->> 'rewards_earned')::int, 0) + coalesce((v_ref_res ->> 'rewards_earned')::int, 0),
      'goal', (v_res ->> 'goal')::int);
  end if;

  return jsonb_build_object(
    'ok', true,
    'mode', 'stamp',
    'stamps_added', t.stamps,
    'stamps', (v_res ->> 'stamps')::int,
    'rewards', (v_res ->> 'rewards')::int,
    'rewards_earned', coalesce((v_res ->> 'rewards_earned')::int, 0),
    'completed', coalesce((v_res ->> 'rewards_earned')::int, 0) > 0,
    'referral_bonus', v_ref_bonus,
    'goal', (v_res ->> 'goal')::int
  );
end $$;

-- Kasiyer müşteriyi 6 haneli üye numarasıyla bulup yaprak ekler (telefonu yoksa / okutamıyorsa).
create or replace function public.staff_add_stamps(p_member_code text, p_stamps int, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
  v_name text;
  v_res jsonb;
begin
  if not public.has_panel_perm('qr', true) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_stamps is null or p_stamps < 1 or p_stamps > 10 then
    return jsonb_build_object('ok', false, 'code', 'invalid_stamps');
  end if;
  select id, public.short_name(first_name, last_name) into v_user, v_name
    from public.profiles where member_code = trim(p_member_code) and is_active;
  if v_user is null then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  v_res := public._add_stamps(v_user, p_stamps, 'purchase', coalesce(left(nullif(trim(p_note), ''), 80), 'Kasada eklendi'),
    '+' || p_stamps || ' yaprak (kasa)', auth.uid(), 'member');
  update public.loyalty_accounts set total_coffee = total_coffee + p_stamps, last_purchase_at = now() where user_id = v_user;
  perform public.log_admin_action('staff_add_stamps', 'profile', v_user::text, jsonb_build_object('stamps', p_stamps));
  return v_res || jsonb_build_object('ok', true, 'name', v_name);
end $$;

-- Kasiyer, üye numarasıyla müşterinin ücretsiz kahvesini kullandırır (telefonu yoksa).
create or replace function public.staff_redeem_reward(p_member_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
  v_name text;
  a public.loyalty_accounts;
begin
  if not public.has_panel_perm('qr', true) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select id, public.short_name(first_name, last_name) into v_user, v_name
    from public.profiles where member_code = trim(p_member_code) and is_active;
  if v_user is null then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  select * into a from public.loyalty_accounts where user_id = v_user for update;
  if a.rewards < 1 then
    return jsonb_build_object('ok', false, 'code', 'no_reward', 'name', v_name);
  end if;
  update public.loyalty_accounts set rewards = rewards - 1, rewards_redeemed = rewards_redeemed + 1 where user_id = v_user
  returning * into a;
  insert into public.loyalty_events (user_id, kind, rewards_delta, title, description, staff_id, ref)
  values (v_user, 'reward_redeemed', -1, 'Ücretsiz kahve kullanıldı', 'Kasada kullanıldı. Afiyet olsun!', auth.uid(), 'member');
  perform public.log_admin_action('staff_redeem_reward', 'profile', v_user::text, '{}'::jsonb);
  return jsonb_build_object('ok', true, 'name', v_name, 'rewards', a.rewards);
end $$;

-- Kasa ekranı: üye numarasıyla müşteri özeti (ad, yaprak, ücretsiz kahve, geçerli kuponlar).
create or replace function public.staff_lookup_member(p_member_code text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  if not public.has_panel_perm('qr') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select jsonb_build_object('ok', true, 'id', p.id, 'name', public.short_name(p.first_name, p.last_name),
      'member_code', p.member_code, 'stamps', a.stamps, 'rewards', a.rewards, 'total_coffee', a.total_coffee,
      'goal', public.setting_int('loyalty.stamp_goal', 8),
      'coupons', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.prize ->> 'title', 'value', c.prize ->> 'value', 'expires_at', c.expires_at) order by c.expires_at)
                  from public.user_coupons c where c.user_id = p.id and c.used_at is null and c.expires_at > now()), '[]'::jsonb))
    into v
    from public.profiles p join public.loyalty_accounts a on a.user_id = p.id
   where p.member_code = trim(p_member_code) and p.is_active;
  return coalesce(v, jsonb_build_object('ok', false, 'code', 'not_found'));
end $$;

-- Kasiyer, üye numarası + kupon ile kuponu kullandırır.
create or replace function public.staff_use_coupon(p_coupon uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.user_coupons; v_name text;
begin
  if not public.has_panel_perm('qr', true) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into c from public.user_coupons where id = p_coupon for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'coupon_not_found');
  end if;
  if c.used_at is not null then
    return jsonb_build_object('ok', false, 'code', 'coupon_used');
  end if;
  if c.expires_at <= now() then
    return jsonb_build_object('ok', false, 'code', 'coupon_expired');
  end if;
  update public.user_coupons set used_at = now(), used_token = 'staff' where id = c.id;
  insert into public.loyalty_events (user_id, kind, title, description, staff_id, ref)
  values (c.user_id, 'coupon_used', 'Çark kuponu kullanıldı', c.prize ->> 'title', auth.uid(), 'coupon:' || c.id);
  select public.short_name(first_name, last_name) into v_name from public.profiles where id = c.user_id;
  perform public.log_admin_action('staff_use_coupon', 'coupon', c.id::text, jsonb_build_object('user', c.user_id));
  return jsonb_build_object('ok', true, 'name', v_name, 'title', c.prize ->> 'title');
end $$;

-- -----------------------------------------------------------------------------
-- Kahve hediyesi: ücretsiz kahve, üye numarasıyla bir arkadaşın kartına aktarılır.
-- -----------------------------------------------------------------------------
create table public.coffee_gifts (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid references public.profiles (id) on delete set null,
  receiver_id uuid references public.profiles (id) on delete set null,
  note text check (char_length(note) <= 80),
  created_at timestamptz not null default now()
);
alter table public.coffee_gifts enable row level security;
create index coffee_gifts_sender_idx on public.coffee_gifts (sender_id, created_at desc);
create index coffee_gifts_receiver_idx on public.coffee_gifts (receiver_id, created_at desc);
create policy coffee_gifts_read on public.coffee_gifts for select to authenticated
  using (sender_id = auth.uid() or receiver_id = auth.uid() or public.has_panel_perm_any(array['customers', 'activity']));
revoke all on public.coffee_gifts from anon, authenticated;
grant select on public.coffee_gifts to authenticated;

-- Hediye öncesi alıcının adını göster ("Zeynep A."). Numara taramaya karşı hız sınırlı.
create or replace function public.lookup_member(p_member_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user uuid := public._require_user(); r public.profiles;
begin
  if not public._rate_ok(v_user, 'lookup_member', 30, interval '1 hour') then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;
  if p_member_code is null or trim(p_member_code) !~ '^[0-9]{6}$' then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  select * into r from public.profiles where member_code = trim(p_member_code) and is_active and role = 'customer';
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if r.id = v_user then
    return jsonb_build_object('ok', false, 'code', 'own');
  end if;
  return jsonb_build_object('ok', true, 'name', public.short_name(r.first_name, r.last_name), 'member_code', r.member_code);
end $$;

create or replace function public.gift_free_coffee(p_member_code text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public._require_user();
  me public.profiles;
  r public.profiles;
  a public.loyalty_accounts;
  g public.coffee_gifts;
  v_note text := left(nullif(trim(coalesce(p_note, '')), ''), 80);
begin
  if not public.setting_bool('gift.enabled', true) then
    return jsonb_build_object('ok', false, 'code', 'disabled');
  end if;
  if not public._rate_ok(v_user, 'gift_send', 10, interval '1 day') then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;
  select * into r from public.profiles where member_code = trim(coalesce(p_member_code, '')) and is_active and role = 'customer';
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if r.id = v_user then
    return jsonb_build_object('ok', false, 'code', 'own');
  end if;
  select * into a from public.loyalty_accounts where user_id = v_user for update;
  if a.rewards < 1 then
    return jsonb_build_object('ok', false, 'code', 'no_reward');
  end if;
  select * into me from public.profiles where id = v_user;

  update public.loyalty_accounts set rewards = rewards - 1 where user_id = v_user returning * into a;
  update public.loyalty_accounts set rewards = rewards + 1 where user_id = r.id;
  insert into public.coffee_gifts (sender_id, receiver_id, note) values (v_user, r.id, v_note) returning * into g;
  insert into public.loyalty_events (user_id, kind, rewards_delta, title, description, ref)
  values (v_user, 'gift_sent', -1, 'Kahve hediye edildi', public.short_name(r.first_name, r.last_name) || ' · ücretsiz kahve', 'gift:' || g.id);
  insert into public.loyalty_events (user_id, kind, rewards_delta, title, description, ref)
  values (r.id, 'gift_received', 1, 'Kahve hediyesi geldi',
    public.short_name(me.first_name, me.last_name) || ' sana bir kahve ısmarladı' || coalesce(': "' || v_note || '"', ''), 'gift:' || g.id);
  perform public.notify_user(r.id, 'loyalty', 'Sana bir kahve geldi',
    public.short_name(me.first_name, me.last_name) || ' sana bir kahve ısmarladı.' || coalesce(' "' || v_note || '"', ''), '/rewards');
  return jsonb_build_object('ok', true, 'id', g.id, 'rewards', a.rewards, 'receiver', public.short_name(r.first_name, r.last_name));
end $$;

-- -----------------------------------------------------------------------------
-- Davet kodu: kayıttan sonraki N gün içinde bir kez girilebilir; ödül ilk kahvede.
-- -----------------------------------------------------------------------------
create or replace function public.apply_invite_code(p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public._require_user();
  p public.profiles;
  v_ref uuid;
begin
  if not public._rate_ok(v_user, 'invite_apply', 10, interval '1 hour') then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;
  select * into p from public.profiles where id = v_user for update;
  if p.referred_by is not null then
    return jsonb_build_object('ok', false, 'code', 'already');
  end if;
  if p.created_at < now() - make_interval(days => public.setting_int('referral.window_days', 14)) then
    return jsonb_build_object('ok', false, 'code', 'too_late');
  end if;
  if exists (select 1 from public.loyalty_events e where e.user_id = v_user and e.kind = 'purchase') then
    return jsonb_build_object('ok', false, 'code', 'too_late');
  end if;
  select id into v_ref from public.profiles where invite_code = upper(trim(coalesce(p_code, ''))) and is_active;
  if v_ref is null then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if v_ref = v_user then
    return jsonb_build_object('ok', false, 'code', 'own');
  end if;
  update public.profiles set referred_by = v_ref where id = v_user;
  return jsonb_build_object('ok', true);
end $$;

-- -----------------------------------------------------------------------------
-- Profil: sözleşme onayı ve sosyal girişte "profili tamamla".
-- -----------------------------------------------------------------------------
create or replace function public.complete_profile(
  p_first_name text,
  p_last_name text default null,
  p_birth_date date default null,
  p_terms_version text default null,
  p_marketing boolean default false,
  p_invite_code text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public._require_user();
  v_first text := left(trim(coalesce(p_first_name, '')), 40);
  v_last text := nullif(left(trim(coalesce(p_last_name, '')), 40), '');
  v_current text := public.setting('legal.terms_version', 'null'::jsonb) #>> '{}';
  v_row public.profiles;
  v_inv jsonb;
begin
  if char_length(v_first) < 2 then
    return jsonb_build_object('ok', false, 'code', 'invalid_name');
  end if;
  if p_birth_date is not null and (p_birth_date < date '1900-01-01' or p_birth_date > public.tr_today()) then
    return jsonb_build_object('ok', false, 'code', 'invalid_birth_date');
  end if;
  if v_current is not null and coalesce(p_terms_version, '') <> v_current then
    return jsonb_build_object('ok', false, 'code', 'terms_outdated', 'terms_version', v_current);
  end if;

  update public.profiles p
     set first_name = v_first,
         last_name = coalesce(v_last, p.last_name),
         birth_date = coalesce(p_birth_date, p.birth_date),
         terms_accepted_at = now(),
         terms_version = left(coalesce(v_current, p_terms_version), 20),
         marketing_consent_at = case when coalesce(p_marketing, false) then coalesce(p.marketing_consent_at, now()) end
   where p.id = v_user
  returning * into v_row;

  if nullif(trim(coalesce(p_invite_code, '')), '') is not null and v_row.referred_by is null then
    v_inv := public.apply_invite_code(p_invite_code);
    select * into v_row from public.profiles where id = v_user;
  end if;
  return jsonb_build_object('ok', true, 'profile', to_jsonb(v_row), 'invite', v_inv);
end $$;

-- Pazarlama izni (ticari elektronik ileti) aç/kapa — onay zamanı sunucuda tutulur.
create or replace function public.set_marketing_consent(p_on boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user uuid := public._require_user();
begin
  update public.profiles
     set marketing_consent_at = case when p_on then coalesce(marketing_consent_at, now()) end
   where id = v_user;
  return jsonb_build_object('ok', true, 'marketing', p_on);
end $$;

-- -----------------------------------------------------------------------------
-- Favoriler
-- -----------------------------------------------------------------------------
create table public.user_favorites (
  user_id uuid not null references public.profiles (id) on delete cascade,
  product_id text not null references public.products (id) on update cascade on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);
alter table public.user_favorites enable row level security;
create policy user_favorites_own on public.user_favorites for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.user_favorites from anon, authenticated;
grant select, insert, delete on public.user_favorites to authenticated;
