-- =============================================================================
-- Serenity Cafe — 06 · Yönetim paneli RPC'leri: müşteriler, sadakat düzeltme, roller ve
-- yetkiler, kasa hareketleri, gösterge paneli, analiz, oyun ve çark raporları.
-- Her fonksiyon yetkiyi kendisi kontrol eder.
-- =============================================================================

create or replace function public._tier_of(p_total int)
returns text language sql stable security definer set search_path = '' as $$
  select t.id from public.tiers t where t.is_active and t.min_coffee <= coalesce(p_total, 0)
   order by t.min_coffee desc limit 1
$$;

-- ---------- Müşteriler ----------
-- p_filter: all | active | inactive_14 | reward | new_7 | birthday | marketing | disabled | staff
-- p_sort: recent | coffee | stamps | last_purchase | name
create or replace function public.admin_customers(p_search text default null, p_filter text default 'all', p_sort text default 'recent', p_limit int default 50, p_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_q text := nullif(lower(trim(coalesce(p_search, ''))), ''); v_rows jsonb; v_total int;
begin
  perform public._need('customers');
  with base as (
    select p.id, p.first_name, p.last_name, p.email, p.phone, p.member_code, p.role, p.is_active,
           p.created_at, p.last_seen_at, p.birth_date, p.marketing_consent_at,
           a.stamps, a.rewards, a.total_coffee, a.last_purchase_at, a.rewards_redeemed
      from public.profiles p join public.loyalty_accounts a on a.user_id = p.id
     where (v_q is null or lower(p.first_name || ' ' || coalesce(p.last_name, '')) like '%' || v_q || '%'
            or lower(coalesce(p.email, '')) like '%' || v_q || '%' or p.member_code = v_q
            or replace(coalesce(p.phone, ''), ' ', '') like '%' || replace(v_q, ' ', '') || '%')
       and case coalesce(p_filter, 'all')
             when 'active' then a.last_purchase_at >= now() - interval '30 days'
             when 'inactive_14' then (a.last_purchase_at is null or a.last_purchase_at < now() - interval '14 days') and p.role = 'customer'
             when 'reward' then a.rewards > 0
             when 'new_7' then p.created_at >= now() - interval '7 days'
             when 'birthday' then extract(month from p.birth_date) = extract(month from public.tr_today())
             when 'marketing' then p.marketing_consent_at is not null
             when 'disabled' then not p.is_active
             when 'staff' then p.role in ('staff', 'admin')
             else true end
  )
  select (select count(*) from base),
         coalesce((select jsonb_agg(to_jsonb(q) || jsonb_build_object('tier', public._tier_of(q.total_coffee))) from (
           select * from base
            order by
              case when p_sort = 'coffee' then base.total_coffee end desc nulls last,
              case when p_sort = 'stamps' then base.stamps end desc nulls last,
              case when p_sort = 'last_purchase' then base.last_purchase_at end desc nulls last,
              case when p_sort = 'name' then lower(base.first_name) end asc,
              base.created_at desc
            limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0)) q), '[]'::jsonb)
    into v_total, v_rows;
  return jsonb_build_object('rows', v_rows, 'total', coalesce(v_total, 0));
end $$;

create or replace function public.admin_customer_detail(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._need('customers');
  return jsonb_build_object(
    'profile', (select to_jsonb(p) from public.profiles p where p.id = p_user),
    'account', (select to_jsonb(a) from public.loyalty_accounts a where a.user_id = p_user),
    'tier', (select public._tier_of(a.total_coffee) from public.loyalty_accounts a where a.user_id = p_user),
    'events', coalesce((select jsonb_agg(e order by e.created_at desc) from (
        select * from public.loyalty_events where user_id = p_user order by created_at desc limit 100) e), '[]'::jsonb),
    'coupons', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.prize ->> 'title', 'value', c.prize ->> 'value',
        'won_at', c.won_at, 'expires_at', c.expires_at, 'used_at', c.used_at, 'source', c.source) order by c.won_at desc)
        from public.user_coupons c where c.user_id = p_user), '[]'::jsonb),
    'games', coalesce((select jsonb_agg(jsonb_build_object('game_id', b.game_id, 'month', b.month, 'best', b.best, 'plays', b.plays) order by b.month desc, b.game_id)
        from public.game_bests b where b.user_id = p_user), '[]'::jsonb),
    'gifts', jsonb_build_object(
        'sent', (select count(*) from public.coffee_gifts g where g.sender_id = p_user),
        'received', (select count(*) from public.coffee_gifts g where g.receiver_id = p_user)),
    'feedback', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'rating', t.rating, 'status', t.status, 'last_message_at', t.last_message_at) order by t.last_message_at desc)
        from public.feedback_threads t where t.user_id = p_user), '[]'::jsonb),
    'push_devices', (select count(*) from public.push_tokens t where t.user_id = p_user and t.is_active),
    'referred_by', (select jsonb_build_object('id', r.id, 'name', trim(r.first_name || ' ' || coalesce(r.last_name, ''))) from public.profiles p join public.profiles r on r.id = p.referred_by where p.id = p_user),
    'referrals', (select count(*) from public.profiles p where p.referred_by = p_user)
  );
end $$;

create or replace function public.admin_adjust_loyalty(p_user uuid, p_stamps int default 0, p_rewards int default 0, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a public.loyalty_accounts;
begin
  perform public._need('customers', true);
  if abs(coalesce(p_stamps, 0)) > 100 or abs(coalesce(p_rewards, 0)) > 20 then
    return jsonb_build_object('ok', false, 'code', 'too_large');
  end if;
  if p_note is null or char_length(trim(p_note)) < 3 then
    return jsonb_build_object('ok', false, 'code', 'note_required');
  end if;
  select * into a from public.loyalty_accounts where user_id = p_user for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if coalesce(p_stamps, 0) > 0 then
    perform public._add_stamps(p_user, p_stamps, 'admin_adjust', 'Yaprak eklendi', left(p_note, 200), auth.uid(), 'admin');
  elsif coalesce(p_stamps, 0) < 0 then
    update public.loyalty_accounts set stamps = greatest(0, stamps + p_stamps) where user_id = p_user;
    insert into public.loyalty_events (user_id, kind, stamps_delta, title, description, staff_id, ref)
    values (p_user, 'admin_adjust', p_stamps, 'Yaprak düzeltmesi', left(p_note, 200), auth.uid(), 'admin');
  end if;
  if coalesce(p_rewards, 0) <> 0 then
    update public.loyalty_accounts set rewards = greatest(0, rewards + p_rewards) where user_id = p_user;
    insert into public.loyalty_events (user_id, kind, rewards_delta, title, description, staff_id, ref)
    values (p_user, 'admin_adjust', p_rewards, case when p_rewards > 0 then 'Hediye kahve' else 'Ücretsiz kahve düzeltmesi' end, left(p_note, 200), auth.uid(), 'admin');
  end if;
  if coalesce(p_rewards, 0) > 0 then
    perform public.notify_user(p_user, 'loyalty', 'Sana bir kahve ısmarladık', left(p_note, 200), '/rewards');
  end if;
  perform public.log_admin_action('adjust_loyalty', 'profile', p_user::text,
    jsonb_build_object('stamps', p_stamps, 'rewards', p_rewards, 'note', p_note));
  return jsonb_build_object('ok', true, 'account', (select to_jsonb(x) from public.loyalty_accounts x where x.user_id = p_user));
end $$;

-- Müşteriye elle çark kuponu tanımla (ör. şikâyet telafisi).
create or replace function public.admin_give_coupon(p_user uuid, p_prize text, p_days int default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare w public.wheel_prizes; c public.user_coupons;
begin
  perform public._need_any(array['customers', 'wheel'], true);
  select * into w from public.wheel_prizes where id = p_prize;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'invalid_prize');
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_user and p.is_active) then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  insert into public.user_coupons (user_id, prize_id, prize, source, expires_at)
  values (p_user, w.id, jsonb_build_object('id', w.id, 'icon', w.icon, 'value', w.value, 'label', w.label, 'title', w.title, 'detail', w.detail, 'tone', w.tone),
          'admin', now() + make_interval(days => least(90, greatest(1, coalesce(p_days, w.valid_days, public.setting_int('wheel.coupon_days', 7))))))
  returning * into c;
  perform public.notify_user(p_user, 'loyalty', 'Sana bir kupon tanımlandı', w.title || coalesce(' · ' || left(p_note, 100), ''), '/rewards');
  perform public.log_admin_action('give_coupon', 'profile', p_user::text, jsonb_build_object('prize', p_prize, 'note', p_note));
  return jsonb_build_object('ok', true, 'coupon_id', c.id);
end $$;

create or replace function public.admin_set_user_active(p_user uuid, p_active boolean, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public._need('customers', true);
  if p_user = auth.uid() then
    return jsonb_build_object('ok', false, 'code', 'self');
  end if;
  if not public.is_admin() and exists (select 1 from public.profiles p where p.id = p_user and p.role in ('admin', 'staff')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.profiles set is_active = p_active, deleted_note = case when p_active then null else left(p_reason, 200) end where id = p_user;
  perform public.log_admin_action(case when p_active then 'user_activate' else 'user_deactivate' end, 'profile', p_user::text, jsonb_build_object('reason', p_reason));
  return jsonb_build_object('ok', true);
end $$;

-- ---------- Panel kullanıcıları, roller, yetkiler (yalnız yönetici) ----------
create or replace function public.admin_set_user_role(p_user uuid, p_role text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_role not in ('customer', 'staff', 'admin') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if p_user = auth.uid() and p_role <> 'admin' then
    return jsonb_build_object('ok', false, 'code', 'self');
  end if;
  update public.profiles set role = p_role where id = p_user;
  if p_role <> 'staff' then
    delete from public.panel_permissions where user_id = p_user;
  end if;
  perform public.log_admin_action('set_role', 'profile', p_user::text, jsonb_build_object('role', p_role));
  return jsonb_build_object('ok', true);
end $$;

-- p_perms: {"qr":"edit","menu":"view", …}
create or replace function public.admin_set_permissions(p_user uuid, p_perms jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_user and p.role = 'staff') then
    return jsonb_build_object('ok', false, 'code', 'not_staff');
  end if;
  delete from public.panel_permissions where user_id = p_user;
  insert into public.panel_permissions (user_id, module, level, granted_by)
  select p_user, k, v, auth.uid() from jsonb_each_text(coalesce(p_perms, '{}'::jsonb)) as e(k, v)
   where v in ('view', 'edit') and k = any (public.panel_modules());
  perform public.log_admin_action('set_permissions', 'profile', p_user::text, coalesce(p_perms, '{}'::jsonb));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.panel_users_list()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', p.id, 'email', p.email, 'name', trim(p.first_name || ' ' || coalesce(p.last_name, '')), 'role', p.role,
      'is_active', p.is_active, 'created_at', p.created_at, 'last_seen_at', p.last_seen_at,
      'perms', coalesce((select jsonb_object_agg(pp.module, pp.level) from public.panel_permissions pp where pp.user_id = p.id), '{}'::jsonb)
    ) order by p.role, p.first_name) from public.profiles p where p.role in ('staff', 'admin')), '[]'::jsonb);
end $$;

-- Panelde kimlik gösterimi: yalnız "Ad S.", üye numarası ve rol (iletişim bilgisi yok).
create or replace function public.panel_profile_names(p_ids uuid[])
returns table (id uuid, name text, member_code text, role text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_panel_user() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
  select p.id, public.short_name(p.first_name, p.last_name), p.member_code, p.role
    from public.profiles p
   where p.id = any ((coalesce(p_ids, '{}'::uuid[]))[1:500]);
end $$;

-- Kişi seçici: ad / üye numarası / e-posta ile arama (en az 2 karakter). E-posta maskelenir.
create or replace function public.panel_user_search(p_query text, p_limit int default 20)
returns table (id uuid, name text, member_code text, email_hint text)
language plpgsql stable security definer set search_path = '' as $$
declare q text := trim(coalesce(p_query, ''));
begin
  if not public.has_panel_perm_any(array['notifications', 'customers', 'wheel']) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if length(q) < 2 then
    return;
  end if;
  q := replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_');
  return query
  select p.id, trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), p.member_code,
         case when p.email is null then null else left(p.email, 2) || '***@' || split_part(p.email, '@', 2) end
    from public.profiles p
   where p.role = 'customer'
     and (p.member_code = q or p.first_name ilike q || '%' or p.last_name ilike q || '%'
          or (p.first_name || ' ' || coalesce(p.last_name, '')) ilike '%' || q || '%' or p.email ilike q || '%')
   order by p.first_name
   limit least(greatest(coalesce(p_limit, 20), 1), 50);
end $$;

create or replace function public.notification_stats(p_ids uuid[])
returns table (notification_id uuid, reads bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._need('notifications');
  return query
  select r.notification_id, count(*) from public.notification_reads r
   where r.notification_id = any ((coalesce(p_ids, '{}'::uuid[]))[1:500])
   group by r.notification_id;
end $$;

-- ---------- Kasa hareketleri (yaprak, ücretsiz kahve, kupon, hediye) ----------
-- p_kind: all | purchase | reward_redeemed | coupon_used | gift | reward_earned | admin_adjust | game_prize | wheel_won
create or replace function public.activity_feed(p_kind text default 'all', p_from timestamptz default null, p_to timestamptz default null, p_limit int default 100, p_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._need_any(array['activity', 'qr']);
  return coalesce((select jsonb_agg(x order by x.created_at desc) from (
    select e.id, e.kind, e.title, e.description, e.stamps_delta, e.rewards_delta, e.created_at, e.ref,
           public.short_name(p.first_name, p.last_name) as customer, p.member_code,
           (select trim(s.first_name || ' ' || coalesce(s.last_name, '')) from public.profiles s where s.id = e.staff_id) as staff
      from public.loyalty_events e join public.profiles p on p.id = e.user_id
     where (coalesce(p_kind, 'all') = 'all'
            or (p_kind = 'gift' and e.kind in ('gift_sent', 'gift_received'))
            or e.kind = p_kind)
       and (p_from is null or e.created_at >= p_from) and (p_to is null or e.created_at < p_to)
     order by e.created_at desc
     limit least(greatest(coalesce(p_limit, 100), 1), 500) offset greatest(coalesce(p_offset, 0), 0)) x), '[]'::jsonb);
end $$;

-- ---------- Gösterge paneli ----------
create or replace function public.dashboard_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_start timestamptz := public.tr_today()::timestamp at time zone 'Europe/Istanbul';
begin
  perform public._need('dashboard');
  return jsonb_build_object(
    'today', jsonb_build_object(
      'stamps', coalesce((select sum(e.stamps_delta) from public.loyalty_events e where e.kind = 'purchase' and e.created_at >= v_start), 0),
      'customers', (select count(distinct e.user_id) from public.loyalty_events e where e.kind = 'purchase' and e.created_at >= v_start),
      'redemptions', (select count(*) from public.loyalty_events e where e.kind = 'reward_redeemed' and e.created_at >= v_start),
      'coupons_used', (select count(*) from public.loyalty_events e where e.kind = 'coupon_used' and e.created_at >= v_start),
      'new_users', (select count(*) from public.profiles p where p.created_at >= v_start and p.role = 'customer'),
      'spins', (select count(*) from public.wheel_spins s where s.created_at >= v_start),
      'game_players', (select count(*) from public.game_play_days d where d.day = public.tr_today())
    ),
    'totals', jsonb_build_object(
      'customers', (select count(*) from public.profiles p where p.role = 'customer' and p.is_active),
      'open_rewards', coalesce((select sum(a.rewards) from public.loyalty_accounts a), 0),
      'active_coupons', (select count(*) from public.user_coupons c where c.used_at is null and c.expires_at > now()),
      'open_feedback', (select count(*) from public.feedback_threads t where t.status = 'open'),
      'push_devices', (select count(*) from public.push_tokens t where t.is_active),
      'marketing_consents', (select count(*) from public.profiles p where p.role = 'customer' and p.is_active and p.marketing_consent_at is not null)
    ),
    'recent', coalesce((select jsonb_agg(x order by x.created_at desc) from (
        select e.id, e.kind, e.title, e.description, e.stamps_delta, e.rewards_delta, e.created_at,
               public.short_name(p.first_name, p.last_name) as customer
          from public.loyalty_events e join public.profiles p on p.id = e.user_id
         order by e.created_at desc limit 25) x), '[]'::jsonb)
  );
end $$;

-- ---------- Analiz ----------
create or replace function public.analytics_summary(p_from timestamptz, p_to timestamptz)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._need('analytics');
  return jsonb_build_object(
    'new_users', (select count(*) from public.profiles p where p.role = 'customer' and p.created_at between p_from and p_to),
    'buyers', (select count(distinct e.user_id) from public.loyalty_events e where e.kind = 'purchase' and e.created_at between p_from and p_to),
    'stamps', coalesce((select sum(e.stamps_delta) from public.loyalty_events e where e.kind = 'purchase' and e.created_at between p_from and p_to), 0),
    'rewards_earned', coalesce((select sum(e.rewards_delta) from public.loyalty_events e where e.kind = 'reward_earned' and e.created_at between p_from and p_to), 0),
    'rewards_redeemed', (select count(*) from public.loyalty_events e where e.kind = 'reward_redeemed' and e.created_at between p_from and p_to),
    'gifts', (select count(*) from public.coffee_gifts g where g.created_at between p_from and p_to),
    'spins', (select count(*) from public.wheel_spins s where s.created_at between p_from and p_to),
    'coupons_used', (select count(*) from public.user_coupons c where c.used_at between p_from and p_to),
    'game_players', (select count(distinct d.user_id) from public.game_play_days d
                      where d.day between (p_from at time zone 'Europe/Istanbul')::date and (p_to at time zone 'Europe/Istanbul')::date),
    'referrals', (select count(*) from public.profiles p where p.referral_rewarded_at between p_from and p_to),
    'active_users', (select count(distinct p.id) from public.profiles p where p.last_seen_at between p_from and p_to),
    'feedback', (select count(*) from public.feedback_threads t where t.created_at between p_from and p_to),
    'avg_rating', (select round(avg(t.rating)::numeric, 2) from public.feedback_threads t where t.created_at between p_from and p_to),
    'repeat_rate', (select round(100.0 * count(*) filter (where n > 1) / nullif(count(*), 0), 1) from (
        select e.user_id, count(*) n from public.loyalty_events e where e.kind = 'purchase' and e.created_at between p_from and p_to group by e.user_id) t)
  );
end $$;

create or replace function public.analytics_series(p_from timestamptz, p_to timestamptz)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._need('analytics');
  return coalesce((select jsonb_agg(jsonb_build_object(
      'day', d.day,
      'new_users', (select count(*) from public.profiles p where p.role = 'customer' and (p.created_at at time zone 'Europe/Istanbul')::date = d.day),
      'stamps', coalesce((select sum(e.stamps_delta) from public.loyalty_events e where e.kind = 'purchase' and (e.created_at at time zone 'Europe/Istanbul')::date = d.day), 0),
      'buyers', (select count(distinct e.user_id) from public.loyalty_events e where e.kind = 'purchase' and (e.created_at at time zone 'Europe/Istanbul')::date = d.day),
      'redemptions', (select count(*) from public.loyalty_events e where e.kind = 'reward_redeemed' and (e.created_at at time zone 'Europe/Istanbul')::date = d.day),
      'spins', (select count(*) from public.wheel_spins s where (s.created_at at time zone 'Europe/Istanbul')::date = d.day),
      'coupons_used', (select count(*) from public.user_coupons c where (c.used_at at time zone 'Europe/Istanbul')::date = d.day)
    ) order by d.day)
    from (select generate_series((p_from at time zone 'Europe/Istanbul')::date, (p_to at time zone 'Europe/Istanbul')::date, interval '1 day')::date as day) d
    where d.day <= (p_from at time zone 'Europe/Istanbul')::date + 400), '[]'::jsonb);
end $$;

create or replace function public.analytics_hourly(p_from timestamptz, p_to timestamptz)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._need('analytics');
  return coalesce((select jsonb_agg(jsonb_build_object('dow', x.dow, 'hour', x.hour, 'stamps', x.stamps)) from (
    select extract(isodow from e.created_at at time zone 'Europe/Istanbul')::int as dow,
           extract(hour from e.created_at at time zone 'Europe/Istanbul')::int as hour,
           sum(e.stamps_delta) as stamps
      from public.loyalty_events e
     where e.kind = 'purchase' and e.created_at between p_from and p_to
     group by 1, 2) x), '[]'::jsonb);
end $$;

create or replace function public.analytics_top_customers(p_from timestamptz, p_to timestamptz, p_limit int default 20)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._need('analytics');
  return coalesce((select jsonb_agg(x) from (
    select p.id, trim(p.first_name || ' ' || coalesce(p.last_name, '')) as name, p.member_code,
           sum(e.stamps_delta) as stamps, count(*) as visits, max(e.created_at) as last_at
      from public.loyalty_events e join public.profiles p on p.id = e.user_id
     where e.kind = 'purchase' and e.created_at between p_from and p_to
     group by p.id order by stamps desc limit least(coalesce(p_limit, 20), 100)) x), '[]'::jsonb);
end $$;

create or replace function public.analytics_tiers()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._need('analytics');
  return coalesce((select jsonb_agg(jsonb_build_object('tier', tier, 'users', n)) from (
    select coalesce(public._tier_of(a.total_coffee), 'none') as tier, count(*) n
      from public.loyalty_accounts a join public.profiles p on p.id = a.user_id
     where p.role = 'customer' and p.is_active group by 1) x), '[]'::jsonb);
end $$;

-- ---------- Oyun ve çark raporları ----------
create or replace function public.admin_game_overview(p_month date default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_month date := coalesce(date_trunc('month', p_month)::date, public.tr_month());
begin
  perform public._need_any(array['games', 'analytics']);
  return jsonb_build_object(
    'month', v_month,
    'games', coalesce((select jsonb_agg(jsonb_build_object(
        'id', g.id, 'name', g.name, 'prize', g.prize, 'is_active', g.is_active,
        'players', (select count(*) from public.game_bests b where b.game_id = g.id and b.month = v_month),
        'plays', coalesce((select sum(b.plays) from public.game_bests b where b.game_id = g.id and b.month = v_month), 0),
        'top', coalesce((select jsonb_agg(t) from (
            select public.short_name(p.first_name, p.last_name) as name, p.member_code, b.best as score, b.best_at
              from public.game_bests b join public.profiles p on p.id = b.user_id and p.is_active and p.role = 'customer'
             where b.game_id = g.id and b.month = v_month and b.best > 0
             order by b.best desc, b.best_at asc limit 10) t), '[]'::jsonb),
        'award', (select jsonb_build_object('user', public.short_name(p.first_name, p.last_name), 'score', a.score, 'awarded_at', a.awarded_at, 'rewards', a.rewards)
                    from public.game_awards a left join public.profiles p on p.id = a.user_id where a.month = v_month and a.game_id = g.id)
      ) order by g.sort) from public.games g), '[]'::jsonb),
    'awards', coalesce((select jsonb_agg(jsonb_build_object('month', a.month, 'game_id', a.game_id, 'user', public.short_name(p.first_name, p.last_name),
        'member_code', p.member_code, 'score', a.score, 'rewards', a.rewards, 'awarded_at', a.awarded_at) order by a.month desc, a.game_id)
        from (select * from public.game_awards order by month desc limit 120) a left join public.profiles p on p.id = a.user_id), '[]'::jsonb)
  );
end $$;

create or replace function public.admin_wheel_overview(p_from timestamptz, p_to timestamptz)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._need_any(array['wheel', 'analytics']);
  return jsonb_build_object(
    'spins', (select count(*) from public.wheel_spins s where s.created_at between p_from and p_to),
    'spinners', (select count(distinct s.user_id) from public.wheel_spins s where s.created_at between p_from and p_to),
    'by_prize', coalesce((select jsonb_agg(jsonb_build_object('prize_id', w.id, 'title', w.title,
        'won', (select count(*) from public.user_coupons c where c.prize_id = w.id and c.won_at between p_from and p_to),
        'used', (select count(*) from public.user_coupons c where c.prize_id = w.id and c.used_at between p_from and p_to)) order by w.sort)
        from public.wheel_prizes w), '[]'::jsonb),
    'recent_used', coalesce((select jsonb_agg(x order by x.used_at desc) from (
        select c.id, c.prize ->> 'title' as title, c.used_at, public.short_name(p.first_name, p.last_name) as customer
          from public.user_coupons c join public.profiles p on p.id = c.user_id
         where c.used_at is not null order by c.used_at desc limit 30) x), '[]'::jsonb)
  );
end $$;
