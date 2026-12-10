-- =============================================================================
-- Serenity Cafe — 04 · Serenity Arcade: skor kaydı, aylık liderlik tablosu, ay sonu ödülü.
-- Skorlar istemciden gelir; hileye karşı oyun başına üst sınır (games.max_score), saatlik
-- gönderim sınırı ve aylık en iyi skor tutulur. Ay birincisine ücretsiz kahve tanımlanır.
-- =============================================================================

create table public.game_bests (
  user_id uuid not null references public.profiles (id) on delete cascade,
  game_id text not null references public.games (id) on update cascade on delete cascade,
  month date not null,
  best int not null check (best >= 0),
  plays int not null default 0 check (plays >= 0),
  best_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, game_id, month)
);
alter table public.game_bests enable row level security;
create index game_bests_board_idx on public.game_bests (game_id, month, best desc, best_at);
create policy game_bests_read on public.game_bests for select to authenticated
  using (user_id = auth.uid() or public.has_panel_perm_any(array['games', 'customers', 'analytics']));
revoke all on public.game_bests from anon, authenticated;
grant select on public.game_bests to authenticated;

-- Oynanan günler (rozet: "Seri Katılımcı").
create table public.game_play_days (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  primary key (user_id, day)
);
alter table public.game_play_days enable row level security;
create policy game_play_days_read on public.game_play_days for select to authenticated
  using (user_id = auth.uid() or public.has_panel_perm_any(array['games', 'analytics']));
revoke all on public.game_play_days from anon, authenticated;
grant select on public.game_play_days to authenticated;

create table public.game_awards (
  month date not null,
  game_id text not null references public.games (id) on update cascade on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  score int,
  rewards int not null default 1,
  awarded_at timestamptz not null default now(),
  awarded_by uuid references auth.users (id) on delete set null,
  primary key (month, game_id)
);
alter table public.game_awards enable row level security;
create policy game_awards_read on public.game_awards for select to authenticated
  using (user_id = auth.uid() or public.has_panel_perm('games'));
revoke all on public.game_awards from anon, authenticated;
grant select on public.game_awards to authenticated;

-- Skor gönder: ayın en iyisi güncellenir. Dönen: { ok, best, improved, rank }.
create or replace function public.submit_game_score(p_game text, p_score int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public._require_user();
  g public.games;
  v_month date := public.tr_month();
  b public.game_bests;
  v_prev int;
  v_improved boolean := false;
  v_rank int;
begin
  select * into g from public.games where id = p_game and is_active;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'invalid_game');
  end if;
  if p_score is null or p_score < 0 or p_score > g.max_score then
    return jsonb_build_object('ok', false, 'code', 'invalid_score');
  end if;
  if not public._rate_ok(v_user, 'game_score', 120, interval '1 hour') then
    return jsonb_build_object('ok', false, 'code', 'rate_limited');
  end if;

  insert into public.game_play_days (user_id, day) values (v_user, public.tr_today()) on conflict do nothing;
  select x.best into v_prev from public.game_bests x where x.user_id = v_user and x.game_id = p_game and x.month = v_month;
  insert into public.game_bests (user_id, game_id, month, best, plays)
  values (v_user, p_game, v_month, p_score, 1)
  on conflict (user_id, game_id, month) do update
    set plays = public.game_bests.plays + 1,
        best = greatest(public.game_bests.best, excluded.best),
        best_at = case when excluded.best > public.game_bests.best then now() else public.game_bests.best_at end,
        updated_at = now()
  returning * into b;
  v_improved := p_score > coalesce(v_prev, -1);

  select 1 + count(*) into v_rank from public.game_bests x
    join public.profiles p on p.id = x.user_id and p.is_active and p.role = 'customer'
   where x.game_id = p_game and x.month = v_month and (x.best > b.best or (x.best = b.best and x.best_at < b.best_at));
  return jsonb_build_object('ok', true, 'best', b.best, 'improved', v_improved, 'rank', v_rank, 'plays', b.plays);
end $$;

-- Aylık liderlik tablosu: ilk p_limit + oturumdaki kullanıcının satırı.
create or replace function public.game_leaderboard(p_game text, p_month date default null, p_limit int default 20)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_month date := coalesce(date_trunc('month', p_month)::date, public.tr_month());
  v_rows jsonb;
  v_me jsonb;
  v_total int;
begin
  if v_user is null and not public.is_panel_user() then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  with ranked as (
    select x.user_id, x.best, x.best_at,
           case when p.show_on_leaderboard then public.short_name(p.first_name, p.last_name) else 'Serenity üyesi' end as name,
           upper(left(coalesce(nullif(trim(p.first_name), ''), 'S'), 1)) as avatar,
           row_number() over (order by x.best desc, x.best_at asc) as rank
      from public.game_bests x
      join public.profiles p on p.id = x.user_id and p.is_active and p.role = 'customer'
     where x.game_id = p_game and x.month = v_month and x.best > 0
  )
  select
    coalesce((select jsonb_agg(jsonb_build_object('rank', r.rank, 'name', r.name, 'avatar', r.avatar, 'score', r.best, 'me', r.user_id = v_user) order by r.rank)
              from ranked r where r.rank <= least(greatest(coalesce(p_limit, 20), 1), 100)), '[]'::jsonb),
    (select jsonb_build_object('rank', r.rank, 'name', r.name, 'avatar', r.avatar, 'score', r.best, 'me', true) from ranked r where r.user_id = v_user),
    (select count(*) from ranked)
  into v_rows, v_me, v_total;
  return jsonb_build_object('month', v_month, 'rows', v_rows, 'me', v_me, 'total', v_total);
end $$;

-- Kullanıcının bu ayki en iyi skorları { game_id: best }.
create or replace function public.my_game_bests()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(b.game_id, b.best), '{}'::jsonb)
    from public.game_bests b where b.user_id = auth.uid() and b.month = public.tr_month()
$$;

-- Bir ayın oyun birincilerine ücretsiz kahve tanımlar (idempotent: ay+oyun başına bir kez).
-- p_month null ise geçen ay. Zamanlayıcı her gün çağırır; panelden elle de çalıştırılabilir.
create or replace function public.award_game_winners(p_month date default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_month date := coalesce(date_trunc('month', p_month)::date, (public.tr_month() - interval '1 month')::date);
  v_rewards int := greatest(1, public.setting_int('games.prize_rewards', 1));
  g record;
  w record;
  v_done jsonb := '[]'::jsonb;
begin
  if auth.uid() is not null and not public.has_panel_perm('games', true) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_month >= public.tr_month() then
    return jsonb_build_object('ok', false, 'code', 'month_not_finished');
  end if;
  for g in select * from public.games where prize and is_active order by sort loop
    if exists (select 1 from public.game_awards a where a.month = v_month and a.game_id = g.id) then
      continue;
    end if;
    select x.user_id, x.best into w
      from public.game_bests x join public.profiles p on p.id = x.user_id and p.is_active and p.role = 'customer'
     where x.game_id = g.id and x.month = v_month and x.best > 0
     order by x.best desc, x.best_at asc limit 1;
    if w.user_id is null then
      insert into public.game_awards (month, game_id, user_id, score, rewards, awarded_by) values (v_month, g.id, null, null, 0, auth.uid());
      continue;
    end if;
    insert into public.game_awards (month, game_id, user_id, score, rewards, awarded_by) values (v_month, g.id, w.user_id, w.best, v_rewards, auth.uid());
    update public.loyalty_accounts set rewards = rewards + v_rewards where user_id = w.user_id;
    insert into public.loyalty_events (user_id, kind, rewards_delta, title, description, staff_id, ref)
    values (w.user_id, 'game_prize', v_rewards, 'Oyun ödülü',
      g.name || ' · ' || to_char(v_month, 'MM.YYYY') || ' birincisi', auth.uid(), 'game:' || g.id || ':' || v_month);
    perform public.notify_user(w.user_id, 'game', g.name || ' birincisisin!',
      'Ayın birincisi oldun; kartına ' || v_rewards || ' ücretsiz kahve tanımlandı.', '/rewards');
    v_done := v_done || jsonb_build_object('game_id', g.id, 'user_id', w.user_id, 'score', w.best);
    w := null;
  end loop;
  if auth.uid() is not null then
    perform public.log_admin_action('award_game_winners', 'games', v_month::text, jsonb_build_object('winners', v_done));
  end if;
  return jsonb_build_object('ok', true, 'month', v_month, 'winners', v_done);
end $$;
