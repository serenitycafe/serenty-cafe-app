-- =============================================================================
-- Fal & Günlük Görev + Oyun ödülü planı (Koordinat: migrations_fal_referral.sql, quests_daily.sql,
-- security_hardening_20260930.sql (fal_reserve…), game_award_schedule.sql)
-- =============================================================================
-- FAL
--   • Kahve falı (fincan fotoğrafı yalnız ritüel — OpenAI'ye GÖNDERİLMEZ) ve 3 kartlık tarot.
--     Yorumu edge function `fal-analyze` üretir (OPENAI_API_KEY sunucuda).
--   • Günlük ücretsiz hak (app_settings fal.settings.daily_free, TSİ günü) + birikmeli FAL KREDİSİ
--     (fal_wallets). Kredi: davet (fal.settings.referral_credit — davet eden ve edilen) ve günlük görev.
--   • Hak ayırma (fal_reserve) kullanıcı başına kilitli: aynı anda N istekle N ücretsiz fal alınamaz;
--     üretim başarısızsa fal_release hakkı/krediyi geri verir. Üçü yalnız service_role'e açık.
--   • Ayarlar (panel → Ayarlar → Oyun & Fal → Fal & Görev; setting_module: fal.* / quests.* → games):
--       fal.settings     { enabled, daily_free 0–10, referral_credit 0–10, types {coffee, tarot} }
--       fal.persona      { name, title, welcome }   (uygulamadaki falcı kimliği; prompt'a ad olarak girer)
--       quests.settings  { enabled, reward_credits 0–10 }
--
-- GÜNLÜK GÖREV (Koordinat: aynı gün 1 fal + 1 damga + 1 oyun → fal kredisi)
--   Serenity'de üç koşul da SUNUCUDA doğrulanır: fal_readings, loyalty_events(kind='purchase'),
--   game_play_days. Günde bir kez (quest_claims unique (user_id, claim_date)).
--
-- OYUN ÖDÜLÜ — "ödül dönemi" (Koordinat game_award_schedule.sql uyarlaması)
--   • Dönem = son dağıtımdan şu ana. Uygulamadaki sıralama (game_leaderboard, p_month = null) bu dönemi
--     sayar; dağıtım dönemi kapatır, yenisi başlar. Belirli bir ay (p_month dolu) eskisi gibi aylık
--     en iyiler (game_bests) döner.
--   • Her gönderilen skor game_scores'a yazılır (dönem sıralaması + panelden şüpheli skor silme).
--   • Otomatik dağıtım: panelde seçilen ayın GÜNÜ + SAATİ (TSİ) — app_settings games.award_schedule.
--     pg_cron 5 dakikada bir game_award_tick() çağırır. Kahve adedi games.prize_rewards.
--   • "Şimdi dağıt": anında, o anki birincilere; planlı dağıtım yine kendi gününde yapılır.
--   • award_game_winners (eski, run_daily her gün çağırıyor) artık plan denetimine yönlendirir:
--     cron → game_award_tick(), panel → game_award_distribute_now(). run_daily DEĞİŞTİRİLMEDİ.
--
-- ⚠️ Bu dosya şu MEVCUT fonksiyonları `create or replace` ile yeniden tanımlar (imzalar aynı):
--     submit_game_score, game_leaderboard, admin_game_overview, award_game_winners
--   ve game_awards tablosunun birincil anahtarını (month, game_id) → id yapar (ayda birden çok dağıtım).
-- =============================================================================

-- Geçiş: eski düzende henüz dağıtılmamış geçen ay varsa ŞİMDİ (eski kurala göre) dağıtılır; yeni
-- dönem bu ayın başından başlar. İdempotent (ay+oyun başına bir kez).
select public.award_game_winners(null);

-- -----------------------------------------------------------------------------
-- 1) Varsayılan ayarlar (panelde games modülü yetkisi var olan anahtarı günceller; yeni anahtarı
--    yalnız settings yetkisi oluşturabildiği için satırlar burada açılır)
-- -----------------------------------------------------------------------------
insert into public.app_settings (key, value, is_public, description) values
  ('fal.settings', '{"enabled":true,"daily_free":1,"referral_credit":1,"types":{"coffee":true,"tarot":true}}'::jsonb, true,
   'Fal: modül açık/kapalı, günlük ücretsiz hak, davet başına kredi, açık fal türleri'),
  ('fal.persona', '{"name":"Defne","title":"Serenity Falcısı","welcome":"Kahveni iç, fincanını kapat; telvenin anlattığını birlikte okuyalım."}'::jsonb, true,
   'Uygulamadaki falcı kimliği (ad, unvan, karşılama metni)'),
  ('quests.settings', '{"enabled":true,"reward_credits":1}'::jsonb, true,
   'Günlük görev: aktif mi, ödül (fal kredisi)'),
  ('games.art', '{}'::jsonb, true,
   'Oyun lobisi görselleri: { reward, <oyun id> } → görsel adresi'),
  ('games.award_schedule', '{"enabled":true,"day":1,"time":"14:00"}'::jsonb, false,
   'Oyun ödülü otomatik dağıtım planı (ayın günü, saat TSİ)')
on conflict (key) do nothing;

-- -----------------------------------------------------------------------------
-- 2) Fal tabloları
-- -----------------------------------------------------------------------------
-- Birikmeli fal kredisi (günlük ücretsiz hak bitince harcanır). İstemci yazamaz.
create table if not exists public.fal_wallets (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  credits int not null default 0 check (credits >= 0),
  earned_total int not null default 0 check (earned_total >= 0),
  updated_at timestamptz not null default now()
);
alter table public.fal_wallets enable row level security;
drop trigger if exists fal_wallets_updated on public.fal_wallets;
create trigger fal_wallets_updated before update on public.fal_wallets
  for each row execute function public.set_updated_at();
drop policy if exists fal_wallets_read on public.fal_wallets;
create policy fal_wallets_read on public.fal_wallets for select to authenticated
  using (user_id = auth.uid() or public.has_panel_perm('customers'));
revoke all on public.fal_wallets from anon, authenticated;
grant select on public.fal_wallets to authenticated;

create table if not exists public.fal_readings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  fal_type text not null check (fal_type in ('coffee', 'tarot')),
  cards jsonb check (cards is null or jsonb_typeof(cards) = 'array'),
  summary jsonb,
  content text not null default '',
  is_free boolean not null default true,
  -- Üretim sürerken true (hak ayrıldı); tamamlanınca false. Bekleyen kayıt kullanıcıya görünmez.
  pending boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.fal_readings enable row level security;
create index if not exists fal_readings_user_idx on public.fal_readings (user_id, created_at desc);
create index if not exists fal_readings_created_idx on public.fal_readings (created_at desc);
drop policy if exists fal_readings_read on public.fal_readings;
create policy fal_readings_read on public.fal_readings for select to authenticated
  using (user_id = auth.uid() and not pending);
revoke all on public.fal_readings from anon, authenticated;
grant select on public.fal_readings to authenticated;

create table if not exists public.quest_claims (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  claim_date date not null,
  reward text not null default 'fal_credit',
  credits int not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, claim_date)
);
alter table public.quest_claims enable row level security;
create index if not exists quest_claims_date_idx on public.quest_claims (claim_date desc);
drop policy if exists quest_claims_read on public.quest_claims;
create policy quest_claims_read on public.quest_claims for select to authenticated
  using (user_id = auth.uid() or public.has_panel_perm('analytics'));
revoke all on public.quest_claims from anon, authenticated;
grant select on public.quest_claims to authenticated;

-- -----------------------------------------------------------------------------
-- 3) Fal yardımcıları
-- -----------------------------------------------------------------------------
-- TSİ gününün başlangıcı (timestamptz).
create or replace function public.tr_day_start(p_day date default null)
returns timestamptz language sql stable set search_path = '' as $$
  select (coalesce(p_day, public.tr_today())::timestamp at time zone 'Europe/Istanbul')
$$;

-- Fal ayarları (varsayılanlarla birleşik).
create or replace function public._fal_settings()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('enabled', true, 'daily_free', 1, 'referral_credit', 1,
                            'types', jsonb_build_object('coffee', true, 'tarot', true))
      || coalesce((select s.value from public.app_settings s where s.key = 'fal.settings' and jsonb_typeof(s.value) = 'object'), '{}'::jsonb)
$$;

create or replace function public._fal_int(p_v jsonb, p_min int, p_max int, p_def int)
returns int language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_v) = 'number' then greatest(p_min, least(p_max, (p_v #>> '{}')::numeric::int))
              when jsonb_typeof(p_v) = 'string' and (p_v #>> '{}') ~ '^\d{1,3}$' then greatest(p_min, least(p_max, (p_v #>> '{}')::int))
              else p_def end
$$;

-- Krediyi ekle (cüzdan yoksa açılır).
create or replace function public._fal_add_credits(p_user uuid, p_n int)
returns int language plpgsql security definer set search_path = '' as $$
declare v int;
begin
  if p_user is null or coalesce(p_n, 0) <= 0 then
    return coalesce((select w.credits from public.fal_wallets w where w.user_id = p_user), 0);
  end if;
  insert into public.fal_wallets (user_id, credits, earned_total) values (p_user, p_n, p_n)
  on conflict (user_id) do update
    set credits = public.fal_wallets.credits + excluded.credits,
        earned_total = public.fal_wallets.earned_total + excluded.earned_total
  returning credits into v;
  return v;
end $$;

-- -----------------------------------------------------------------------------
-- 4) Hak ayırma / tamamlama / geri bırakma — yalnız fal-analyze (service_role)
-- -----------------------------------------------------------------------------
create or replace function public.fal_reserve(p_user uuid, p_fal_type text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_cfg jsonb := public._fal_settings();
  v_daily int := public._fal_int(v_cfg -> 'daily_free', 0, 10, 1);
  v_start timestamptz := public.tr_day_start();
  v_stale int;
  v_used int;
  v_id uuid;
begin
  if p_user is null or not exists (select 1 from public.profiles p where p.id = p_user and p.is_active) then
    return jsonb_build_object('ok', false, 'code', 'not_authenticated');
  end if;
  if coalesce((v_cfg ->> 'enabled')::boolean, true) = false then
    return jsonb_build_object('ok', false, 'code', 'fal_disabled');
  end if;
  if p_fal_type not in ('coffee', 'tarot') then
    return jsonb_build_object('ok', false, 'code', 'invalid_type');
  end if;
  if coalesce((v_cfg -> 'types' ->> p_fal_type)::boolean, true) = false then
    return jsonb_build_object('ok', false, 'code', 'fal_type_disabled');
  end if;

  perform pg_advisory_xact_lock(hashtext('fal:' || p_user::text));

  -- Yarım kalmış (zaman aşımı vb.) bekleyen kayıtları temizle, harcanan krediyi iade et.
  select count(*) filter (where not r.is_free) into v_stale
    from public.fal_readings r where r.user_id = p_user and r.pending and r.created_at < now() - interval '5 minutes';
  delete from public.fal_readings r where r.user_id = p_user and r.pending and r.created_at < now() - interval '5 minutes';
  if v_stale > 0 then
    update public.fal_wallets set credits = credits + v_stale where user_id = p_user;
  end if;

  -- Kullanıcı başına aynı anda tek fal.
  if exists (select 1 from public.fal_readings r where r.user_id = p_user and r.pending) then
    return jsonb_build_object('ok', false, 'code', 'busy');
  end if;

  select count(*) into v_used from public.fal_readings r where r.user_id = p_user and r.created_at >= v_start;
  if v_used < v_daily then
    insert into public.fal_readings (user_id, fal_type, is_free, pending) values (p_user, p_fal_type, true, true)
    returning id into v_id;
    return jsonb_build_object('ok', true, 'id', v_id, 'is_free', true);
  end if;

  update public.fal_wallets set credits = credits - 1 where user_id = p_user and credits > 0;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'daily_limit');
  end if;
  insert into public.fal_readings (user_id, fal_type, is_free, pending) values (p_user, p_fal_type, false, true)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id, 'is_free', false);
end $$;

create or replace function public.fal_release(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid; v_free boolean;
begin
  delete from public.fal_readings r where r.id = p_id and r.pending returning r.user_id, r.is_free into v_user, v_free;
  if v_user is not null and not v_free then
    perform public._fal_add_credits(v_user, 1);
    update public.fal_wallets set earned_total = greatest(0, earned_total - 1) where user_id = v_user;
  end if;
end $$;

create or replace function public.fal_complete(p_id uuid, p_summary jsonb, p_content text, p_cards jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v public.fal_readings;
begin
  update public.fal_readings
     set summary = p_summary, content = left(coalesce(p_content, ''), 8000),
         cards = case when jsonb_typeof(p_cards) = 'array' then p_cards else null end, pending = false
   where id = p_id and pending
  returning * into v;
  if not found then
    return null;
  end if;
  return jsonb_build_object('id', v.id, 'fal_type', v.fal_type, 'summary', v.summary, 'content', v.content,
                            'cards', v.cards, 'is_free', v.is_free, 'created_at', v.created_at);
end $$;

-- -----------------------------------------------------------------------------
-- 5) Uygulama: fal durumu
-- -----------------------------------------------------------------------------
-- { enabled, types, daily_free, used_today, free_left, credits, persona, last {id, fal_type, created_at} }
create or replace function public.fal_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := public._require_user();
  v_cfg jsonb := public._fal_settings();
  v_daily int := public._fal_int(v_cfg -> 'daily_free', 0, 10, 1);
  v_used int;
begin
  select count(*) into v_used from public.fal_readings r
   where r.user_id = v_user and r.created_at >= public.tr_day_start();
  return jsonb_build_object(
    'enabled', coalesce((v_cfg ->> 'enabled')::boolean, true),
    'types', jsonb_build_object('coffee', coalesce((v_cfg -> 'types' ->> 'coffee')::boolean, true),
                                'tarot', coalesce((v_cfg -> 'types' ->> 'tarot')::boolean, true)),
    'daily_free', v_daily,
    'used_today', v_used,
    'free_left', greatest(0, v_daily - v_used),
    'credits', coalesce((select w.credits from public.fal_wallets w where w.user_id = v_user), 0),
    'referral_credit', public._fal_int(v_cfg -> 'referral_credit', 0, 10, 1),
    'persona', coalesce(public.setting('fal.persona'), '{}'::jsonb),
    'busy', exists (select 1 from public.fal_readings r where r.user_id = v_user and r.pending and r.created_at > now() - interval '5 minutes'),
    'last', (select jsonb_build_object('id', r.id, 'fal_type', r.fal_type, 'created_at', r.created_at)
               from public.fal_readings r where r.user_id = v_user and not r.pending order by r.created_at desc limit 1)
  );
end $$;

-- -----------------------------------------------------------------------------
-- 6) Davet → fal kredisi (Koordinat: davet eden VE edilen kazanır).
--    Serenity'de davet, davet edilenin ilk alışverişinde ödüllenir (claim_qr_token →
--    profiles.referral_rewarded_at). Aynı anda iki tarafa fal.settings.referral_credit kredi.
--    Tetikleyici yalnız ekler; claim_qr_token'a dokunulmaz.
-- -----------------------------------------------------------------------------
create or replace function public._fal_referral_credit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_n int := public._fal_int(public._fal_settings() -> 'referral_credit', 0, 10, 1);
begin
  if v_n > 0 and old.referral_rewarded_at is null and new.referral_rewarded_at is not null and new.referred_by is not null then
    perform public._fal_add_credits(new.id, v_n);
    if exists (select 1 from public.profiles r where r.id = new.referred_by and r.is_active) then
      perform public._fal_add_credits(new.referred_by, v_n);
    end if;
  end if;
  return new;
end $$;
drop trigger if exists profiles_fal_referral_credit on public.profiles;
create trigger profiles_fal_referral_credit after update of referral_rewarded_at on public.profiles
  for each row execute function public._fal_referral_credit();

-- -----------------------------------------------------------------------------
-- 7) Günlük görev
-- -----------------------------------------------------------------------------
create or replace function public._quest_progress(p_user uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'fal_today', (select count(*) from public.fal_readings r where r.user_id = p_user and not r.pending and r.created_at >= public.tr_day_start()),
    'stamp_today', (select count(*) from public.loyalty_events e where e.user_id = p_user and e.kind = 'purchase' and e.created_at >= public.tr_day_start()),
    'game_today', (select count(*) from public.game_play_days d where d.user_id = p_user and d.day = public.tr_today())
  )
$$;

-- { enabled, reward_credits, claimed_today, fal_today, stamp_today, game_today, credits, fal_enabled }
create or replace function public.get_quest_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := public._require_user();
  v_q jsonb := coalesce(public.setting('quests.settings'), '{}'::jsonb);
begin
  return public._quest_progress(v_user) || jsonb_build_object(
    'enabled', coalesce((v_q ->> 'enabled')::boolean, true),
    'reward_credits', public._fal_int(v_q -> 'reward_credits', 0, 10, 1),
    'fal_enabled', coalesce((public._fal_settings() ->> 'enabled')::boolean, true),
    'claimed_today', exists (select 1 from public.quest_claims c where c.user_id = v_user and c.claim_date = public.tr_today()),
    'credits', coalesce((select w.credits from public.fal_wallets w where w.user_id = v_user), 0)
  );
end $$;

-- Dönen: { ok, already?, credits, reward } | { ok:false, code: quests_disabled | need_fal | need_stamp | need_game }
create or replace function public.claim_daily_quest()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public._require_user();
  v_q jsonb := coalesce(public.setting('quests.settings'), '{}'::jsonb);
  v_reward int := public._fal_int(v_q -> 'reward_credits', 0, 10, 1);
  v_p jsonb;
  v_credits int;
begin
  if coalesce((v_q ->> 'enabled')::boolean, true) = false then
    return jsonb_build_object('ok', false, 'code', 'quests_disabled');
  end if;
  perform pg_advisory_xact_lock(hashtext('quest:' || v_user::text));
  if exists (select 1 from public.quest_claims c where c.user_id = v_user and c.claim_date = public.tr_today()) then
    return jsonb_build_object('ok', true, 'already', true,
      'credits', coalesce((select w.credits from public.fal_wallets w where w.user_id = v_user), 0));
  end if;
  v_p := public._quest_progress(v_user);
  if (v_p ->> 'fal_today')::int < 1 and coalesce((public._fal_settings() ->> 'enabled')::boolean, true) then
    return jsonb_build_object('ok', false, 'code', 'need_fal');
  end if;
  if (v_p ->> 'stamp_today')::int < 1 then
    return jsonb_build_object('ok', false, 'code', 'need_stamp');
  end if;
  if (v_p ->> 'game_today')::int < 1 then
    return jsonb_build_object('ok', false, 'code', 'need_game');
  end if;
  insert into public.quest_claims (user_id, claim_date, credits) values (v_user, public.tr_today(), v_reward);
  v_credits := public._fal_add_credits(v_user, v_reward);
  return jsonb_build_object('ok', true, 'already', false, 'reward', v_reward, 'credits', v_credits);
end $$;

-- -----------------------------------------------------------------------------
-- 8) Analiz: "Fal baktıran" (Analiz → Kullanım)
-- -----------------------------------------------------------------------------
create or replace function public.analytics_fal(p_from timestamptz, p_to timestamptz)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._need('analytics');
  return jsonb_build_object(
    'fal_readers', (select count(distinct r.user_id) from public.fal_readings r where not r.pending and r.created_at between p_from and p_to),
    'fal_readings', (select count(*) from public.fal_readings r where not r.pending and r.created_at between p_from and p_to),
    'coffee', (select count(*) from public.fal_readings r where not r.pending and r.fal_type = 'coffee' and r.created_at between p_from and p_to),
    'tarot', (select count(*) from public.fal_readings r where not r.pending and r.fal_type = 'tarot' and r.created_at between p_from and p_to),
    'quest_claims', (select count(*) from public.quest_claims c where c.created_at between p_from and p_to)
  );
end $$;

-- =============================================================================
-- OYUN ÖDÜLÜ — dönem, plan, şimdi dağıt, skor silme, lobi
-- =============================================================================

-- Her skor gönderimi (dönem sıralaması ve şüpheli skor silme için).
create table if not exists public.game_scores (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  game_id text not null references public.games (id) on update cascade on delete cascade,
  score int not null check (score >= 0),
  created_at timestamptz not null default now()
);
alter table public.game_scores enable row level security;
create index if not exists game_scores_board_idx on public.game_scores (game_id, created_at);
create index if not exists game_scores_user_idx on public.game_scores (user_id, game_id, created_at desc);
create index if not exists game_scores_created_idx on public.game_scores (created_at);
drop policy if exists game_scores_read on public.game_scores;
create policy game_scores_read on public.game_scores for select to authenticated
  using (user_id = auth.uid() or public.has_panel_perm_any(array['games', 'analytics']));
revoke all on public.game_scores from anon, authenticated;
grant select on public.game_scores to authenticated;

-- Bu ayın mevcut en iyileri dönem sıralamasına taşınır (geçiş anındaki tablo boş açılmasın).
-- Yalnız ilk kurulumda (tablo boşken): tekrar çalıştırmada skorlar çoğalmasın.
insert into public.game_scores (user_id, game_id, score, created_at)
select b.user_id, b.game_id, b.best, b.best_at from public.game_bests b
 where b.month = public.tr_month() and b.best > 0
   and not exists (select 1 from public.game_scores);

create table if not exists public.game_award_runs (
  id bigint generated always as identity primary key,
  period_start timestamptz not null,
  period_end timestamptz not null,
  trigger text not null check (trigger in ('schedule', 'manual', 'legacy')),
  scheduled_for timestamptz,
  triggered_by uuid references auth.users (id) on delete set null,
  rewards int not null default 1,
  results jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create unique index if not exists game_award_runs_scheduled_uniq on public.game_award_runs (scheduled_for) where scheduled_for is not null;
create index if not exists game_award_runs_end_idx on public.game_award_runs (period_end desc);
alter table public.game_award_runs enable row level security;
drop policy if exists game_award_runs_read on public.game_award_runs;
create policy game_award_runs_read on public.game_award_runs for select to authenticated
  using (public.has_panel_perm('games'));
revoke all on public.game_award_runs from anon, authenticated;
grant select on public.game_award_runs to authenticated;

-- game_awards → dönem bazlı (ayda birden çok dağıtım olabilir).
-- Tekrar çalıştırılabilir: anahtar değişimi yalnız id sütunu henüz yokken yapılır.
do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'game_awards' and column_name = 'id') then
    alter table public.game_awards drop constraint if exists game_awards_pkey;
    alter table public.game_awards add column id bigint generated always as identity;
    alter table public.game_awards add primary key (id);
  end if;
end $$;
alter table public.game_awards
  add column if not exists run_id bigint references public.game_award_runs (id) on delete set null,
  add column if not exists period_start timestamptz,
  add column if not exists period_end timestamptz;
create unique index if not exists game_awards_run_game_uniq on public.game_awards (run_id, game_id) where run_id is not null;
create index if not exists game_awards_month_idx on public.game_awards (month desc, game_id);
create index if not exists game_awards_awarded_idx on public.game_awards (awarded_at desc);
update public.game_awards
   set period_start = month::timestamp at time zone 'Europe/Istanbul',
       period_end = (month + interval '1 month')::timestamp at time zone 'Europe/Istanbul'
 where period_start is null;

-- Plan: { enabled, day 1–31 (kısa ayda son gün), time "HH:MM" TSİ, armed_at } + kahve adedi games.prize_rewards.
create or replace function public._game_award_schedule()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('enabled', true, 'day', 1, 'time', '14:00')
      || coalesce((select s.value from public.app_settings s where s.key = 'games.award_schedule' and jsonb_typeof(s.value) = 'object'), '{}'::jsonb)
      || jsonb_build_object('coffees', greatest(1, least(10, public.setting_int('games.prize_rewards', 1))))
$$;

-- p_local: TSİ duvar saati. O ayın planlı dağıtım anı.
create or replace function public._game_award_due_in_month(p_local timestamp)
returns timestamptz language plpgsql stable security definer set search_path = '' as $$
declare
  v_cfg jsonb := public._game_award_schedule();
  v_month timestamp := date_trunc('month', p_local);
  v_last int := extract(day from (v_month + interval '1 month' - interval '1 day'))::int;
  v_day int := greatest(1, least(31, coalesce((v_cfg ->> 'day')::int, 1)));
  v_time time := coalesce((v_cfg ->> 'time')::time, time '14:00');
begin
  return (v_month + make_interval(days => least(v_day, v_last) - 1) + v_time) at time zone 'Europe/Istanbul';
end $$;

-- Mevcut dönemin başlangıcı = son dağıtım anı.
create or replace function public.game_award_period_start()
returns timestamptz language sql stable security definer set search_path = '' as $$
  select coalesce((select max(r.period_end) from public.game_award_runs r),
                  public.tr_month()::timestamp at time zone 'Europe/Istanbul')
$$;

-- Bu planlı an işlendi mi? (planlı dağıtım yapıldı ya da o andan sonra elle dağıtıldı)
create or replace function public._game_award_due_done(p_due timestamptz)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.game_award_runs r where r.scheduled_for = p_due or r.period_end >= p_due)
$$;

-- Bir sonraki otomatik dağıtım anı (kapalıysa null).
create or replace function public.game_award_next_run()
returns timestamptz language plpgsql stable security definer set search_path = '' as $$
declare
  v_cfg jsonb := public._game_award_schedule();
  v_local timestamp := now() at time zone 'Europe/Istanbul';
  v_armed timestamptz := nullif(v_cfg ->> 'armed_at', '')::timestamptz;
  v_due timestamptz;
begin
  if coalesce((v_cfg ->> 'enabled')::boolean, true) = false then
    return null;
  end if;
  v_due := public._game_award_due_in_month(v_local);
  if v_due <= now() and (public._game_award_due_done(v_due) or (v_armed is not null and v_due < v_armed)) then
    v_due := public._game_award_due_in_month(v_local + interval '1 month');
  end if;
  return v_due;
end $$;

-- Geçiş sınırı: yeni dönem bu ayın başından başlar; bu ayın planlı anı (eski düzende ayın 1'i)
-- "işlenmiş" sayılır ki ilk tick mevcut ayı erken dağıtmasın.
do $$
declare
  v_boundary timestamptz := public.tr_month()::timestamp at time zone 'Europe/Istanbul';
begin
  if not exists (select 1 from public.game_award_runs) then
    insert into public.game_award_runs (period_start, period_end, trigger, scheduled_for, rewards)
    values ((public.tr_month() - interval '1 month')::timestamp at time zone 'Europe/Istanbul', v_boundary, 'legacy',
            public._game_award_due_in_month(now() at time zone 'Europe/Istanbul'), 0);
    update public.app_settings set value = value || jsonb_build_object('armed_at', now()) where key = 'games.award_schedule';
  end if;
end $$;

-- Dönem sıralaması (tam liste): kullanıcı başına aralıktaki EN İYİ skor; eşitlikte önce ulaşan.
create or replace function public._game_period_ranked(p_game text, p_start timestamptz, p_end timestamptz)
returns table (rank bigint, user_id uuid, name text, public_name text, avatar text, member_code text,
               score int, achieved_at timestamptz, score_id uuid)
language sql stable security definer set search_path = '' as $$
  with best as (
    select distinct on (s.user_id) s.id, s.user_id, s.score, s.created_at
      from public.game_scores s
     where s.game_id = p_game and s.score > 0 and s.created_at >= p_start and s.created_at < p_end
     order by s.user_id, s.score desc, s.created_at asc
  )
  select row_number() over (order by b.score desc, b.created_at asc),
         b.user_id,
         public.short_name(p.first_name, p.last_name),
         case when p.show_on_leaderboard then public.short_name(p.first_name, p.last_name) else 'Serenity üyesi' end,
         upper(left(coalesce(nullif(trim(p.first_name), ''), 'S'), 1)),
         p.member_code, b.score, b.created_at, b.id
    from best b join public.profiles p on p.id = b.user_id and p.is_active and p.role = 'customer'
   order by b.score desc, b.created_at asc
$$;

-- Skor gönder (imza aynı): ayın en iyisi (game_bests) + her skor game_scores'a; rank = dönem sırası.
create or replace function public.submit_game_score(p_game text, p_score int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public._require_user();
  g public.games;
  v_month date := public.tr_month();
  b public.game_bests;
  v_prev int;
  v_improved boolean := false;
  v_rank bigint;
  v_pbest int;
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
  if p_score > 0 then
    insert into public.game_scores (user_id, game_id, score) values (v_user, p_game, p_score);
  end if;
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

  select r.rank, r.score into v_rank, v_pbest
    from public._game_period_ranked(p_game, public.game_award_period_start(), 'infinity') r where r.user_id = v_user;
  return jsonb_build_object('ok', true, 'best', b.best, 'improved', v_improved, 'rank', v_rank, 'plays', b.plays,
                            'period_best', coalesce(v_pbest, 0));
end $$;

-- Liderlik (imza aynı). p_month null → mevcut ödül dönemi (game_scores); dolu → o takvim ayı (game_bests).
create or replace function public.game_leaderboard(p_game text, p_month date default null, p_limit int default 20)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_lim int := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_month date := coalesce(date_trunc('month', p_month)::date, public.tr_month());
  v_start timestamptz;
  v_rows jsonb;
  v_me jsonb;
  v_total int;
begin
  if v_user is null and not public.is_panel_user() then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_month is null then
    v_start := public.game_award_period_start();
    select
      coalesce(jsonb_agg(jsonb_build_object('rank', r.rank, 'name', r.public_name, 'avatar', r.avatar, 'score', r.score,
                                            'me', r.user_id = v_user) order by r.rank) filter (where r.rank <= v_lim), '[]'::jsonb),
      (array_agg(jsonb_build_object('rank', r.rank, 'name', r.public_name, 'avatar', r.avatar, 'score', r.score, 'me', true))
         filter (where r.user_id = v_user))[1],
      count(*)
    into v_rows, v_me, v_total
    from public._game_period_ranked(p_game, v_start, 'infinity') r;
    return jsonb_build_object('month', v_month, 'rows', v_rows, 'me', v_me, 'total', v_total,
                              'period_start', v_start, 'next_run_at', public.game_award_next_run());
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
              from ranked r where r.rank <= v_lim), '[]'::jsonb),
    (select jsonb_build_object('rank', r.rank, 'name', r.name, 'avatar', r.avatar, 'score', r.best, 'me', true) from ranked r where r.user_id = v_user),
    (select count(*) from ranked)
  into v_rows, v_me, v_total;
  return jsonb_build_object('month', v_month, 'rows', v_rows, 'me', v_me, 'total', v_total);
end $$;

-- Uygulama: dönem başlangıcı + sonraki dağıtım (geri sayım şeridi). Kişisel veri yok.
create or replace function public.game_award_period()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('period_start', public.game_award_period_start(), 'next_run_at', public.game_award_next_run())
$$;

-- Dağıtım — tek gövde (planlı + elle).
create or replace function public._game_award_distribute(p_trigger text, p_by uuid, p_rewards int, p_scheduled_for timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_start timestamptz;
  v_end timestamptz := now();
  v_rewards int := greatest(1, least(10, coalesce(p_rewards, 1)));
  v_run bigint;
  g record;
  v_uid uuid;
  v_name text;
  v_score int;
  v_label text;
  v_results jsonb := '[]'::jsonb;
  v_winners int := 0;
begin
  perform pg_advisory_xact_lock(hashtext('serenity_game_award'));
  if p_trigger = 'schedule' and public._game_award_due_done(p_scheduled_for) then
    return jsonb_build_object('ok', false, 'code', 'already_done');
  end if;
  v_start := public.game_award_period_start();
  if v_start >= v_end then
    return jsonb_build_object('ok', false, 'code', 'period_empty');
  end if;
  v_label := to_char(v_start at time zone 'Europe/Istanbul', 'DD.MM') || '–' || to_char(v_end at time zone 'Europe/Istanbul', 'DD.MM.YYYY');

  insert into public.game_award_runs (period_start, period_end, trigger, scheduled_for, triggered_by, rewards)
  values (v_start, v_end, p_trigger, p_scheduled_for, p_by, v_rewards)
  returning id into v_run;

  for g in select * from public.games where prize order by sort, id loop
    if not g.is_active then
      v_results := v_results || jsonb_build_object('game', g.id, 'name', g.name, 'status', 'disabled');
      continue;
    end if;
    v_uid := null;
    select r.user_id, r.name, r.score into v_uid, v_name, v_score
      from public._game_period_ranked(g.id, v_start, v_end) r order by r.rank limit 1;
    if v_uid is null then
      v_results := v_results || jsonb_build_object('game', g.id, 'name', g.name, 'status', 'no_scores');
      continue;
    end if;

    insert into public.loyalty_accounts (user_id, rewards) values (v_uid, v_rewards)
    on conflict (user_id) do update set rewards = public.loyalty_accounts.rewards + excluded.rewards;
    insert into public.loyalty_events (user_id, kind, rewards_delta, title, description, staff_id, ref)
    values (v_uid, 'game_prize', v_rewards, 'Oyun ödülü', g.name || ' · ' || v_label || ' birincisi', p_by,
            'game:' || g.id || ':run:' || v_run);
    perform public.notify_user(v_uid, 'game', g.name || ' birincisisin!',
      'Sıralamada birinci oldun (' || v_score || ' puan); kartına ' || v_rewards || ' ücretsiz kahve tanımlandı.', '/rewards');
    insert into public.game_awards (month, game_id, user_id, score, rewards, awarded_by, run_id, period_start, period_end)
    values (public.tr_month(v_start), g.id, v_uid, v_score, v_rewards, p_by, v_run, v_start, v_end);

    v_winners := v_winners + 1;
    v_results := v_results || jsonb_build_object('game', g.id, 'name', g.name, 'status', 'awarded',
      'user_id', v_uid, 'user', v_name, 'score', v_score);
  end loop;

  update public.game_award_runs set results = v_results where id = v_run;
  if p_by is not null then
    perform public.log_admin_action('game_award_distribute', 'games', v_run::text,
      jsonb_build_object('trigger', p_trigger, 'rewards', v_rewards, 'results', v_results));
  end if;
  return jsonb_build_object('ok', true, 'run_id', v_run, 'period_start', v_start, 'period_end', v_end,
    'winners', v_winners, 'coffees', v_rewards, 'results', v_results);
end $$;

-- pg_cron → 5 dakikada bir. Vakti geldiyse dağıtır.
create or replace function public.game_award_tick()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_cfg jsonb := public._game_award_schedule();
  v_armed timestamptz := nullif(v_cfg ->> 'armed_at', '')::timestamptz;
  v_due timestamptz;
begin
  -- Eski skor kayıtları (dönem sıralaması yalnız yakın geçmişi kullanır).
  delete from public.game_scores where created_at < now() - interval '400 days';
  if coalesce((v_cfg ->> 'enabled')::boolean, true) = false then
    return jsonb_build_object('ok', false, 'code', 'schedule_disabled');
  end if;
  v_due := public._game_award_due_in_month(now() at time zone 'Europe/Istanbul');
  if now() < v_due then
    return jsonb_build_object('ok', false, 'code', 'not_due', 'due', v_due);
  end if;
  if v_armed is not null and v_due < v_armed then
    return jsonb_build_object('ok', false, 'code', 'next_month');
  end if;
  if public._game_award_due_done(v_due) then
    return jsonb_build_object('ok', false, 'code', 'already_done');
  end if;
  return public._game_award_distribute('schedule', null, (v_cfg ->> 'coffees')::int, v_due);
end $$;

-- Eski giriş noktası (run_daily her gün çağırır; panelin eski sürümü de). İmza aynı.
create or replace function public.award_game_winners(p_month date default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    return public.game_award_tick();
  end if;
  perform public._need('games', true);
  return public._game_award_distribute('manual', auth.uid(), public.setting_int('games.prize_rewards', 1), null);
end $$;

-- ---------- Panel RPC'leri ----------
-- Durum: plan, mevcut dönem, her ödüllü oyunun ilk 3'ü, son ödüller.
create or replace function public.game_award_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_start timestamptz;
  v_cfg jsonb;
begin
  perform public._need_any(array['games', 'analytics']);
  v_cfg := public._game_award_schedule();
  v_start := public.game_award_period_start();
  return jsonb_build_object(
    'schedule', jsonb_build_object(
      'enabled', coalesce((v_cfg ->> 'enabled')::boolean, true),
      'day', coalesce((v_cfg ->> 'day')::int, 1),
      'time', coalesce(v_cfg ->> 'time', '14:00'),
      'coffees', coalesce((v_cfg ->> 'coffees')::int, 1)),
    'period_start', v_start,
    'next_run_at', public.game_award_next_run(),
    'now', now(),
    'games', coalesce((select jsonb_agg(jsonb_build_object(
        'game', g.id, 'name', g.name, 'enabled', g.is_active,
        'players', (select count(distinct s.user_id) from public.game_scores s where s.game_id = g.id and s.created_at >= v_start),
        'top', coalesce((select jsonb_agg(jsonb_build_object('rank', r.rank, 'user_id', r.user_id, 'name', r.name,
                    'member_code', r.member_code, 'score', r.score, 'achieved_at', r.achieved_at, 'score_id', r.score_id) order by r.rank)
                  from public._game_period_ranked(g.id, v_start, 'infinity') r where r.rank <= 3), '[]'::jsonb)
      ) order by g.sort, g.id) from public.games g where g.prize), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(h order by h.awarded_at desc) from (
        select a.game_id as game, g.name as game_name, public.short_name(p.first_name, p.last_name) as name, p.member_code,
               a.score, a.rewards as coffees, a.awarded_at, a.period_start, a.period_end,
               coalesce(r.trigger, 'legacy') as trigger
          from public.game_awards a
          left join public.games g on g.id = a.game_id
          left join public.profiles p on p.id = a.user_id
          left join public.game_award_runs r on r.id = a.run_id
         where a.user_id is not null
         order by a.awarded_at desc limit 25) h), '[]'::jsonb)
  );
end $$;

create or replace function public.game_award_set_schedule(p_enabled boolean, p_day int, p_time text, p_coffees int)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public._need('games', true);
  if p_day is null or p_day < 1 or p_day > 31 then
    return jsonb_build_object('ok', false, 'code', 'invalid_day');
  end if;
  if p_time is null or p_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    return jsonb_build_object('ok', false, 'code', 'invalid_time');
  end if;
  if p_coffees is null or p_coffees < 1 or p_coffees > 10 then
    return jsonb_build_object('ok', false, 'code', 'invalid_coffees');
  end if;
  insert into public.app_settings (key, value, is_public, description, updated_by)
  values ('games.award_schedule',
          jsonb_build_object('enabled', coalesce(p_enabled, true), 'day', p_day, 'time', p_time, 'armed_at', now()),
          false, 'Oyun ödülü otomatik dağıtım planı (ayın günü, saat TSİ)', auth.uid())
  on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by;
  insert into public.app_settings (key, value, is_public, description, updated_by)
  values ('games.prize_rewards', to_jsonb(p_coffees), true, 'Ödül dönemi birincisine verilen ücretsiz kahve', auth.uid())
  on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by;
  return jsonb_build_object('ok', true, 'next_run_at', public.game_award_next_run());
end $$;

create or replace function public.game_award_distribute_now(p_coffees int default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform public._need('games', true);
  return public._game_award_distribute('manual', auth.uid(),
    coalesce(p_coffees, public.setting_int('games.prize_rewards', 1)), null);
end $$;

-- Şüpheli/hileli skoru sil: game_scores satırı gider, o ayın game_bests'i kalan skorlardan yeniden kurulur.
create or replace function public.admin_delete_game_score(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s public.game_scores;
  v_month date;
  v_best int;
  v_at timestamptz;
begin
  perform public._need('games', true);
  delete from public.game_scores where id = p_id returning * into s;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  v_month := public.tr_month(s.created_at);
  select x.score, x.created_at into v_best, v_at from public.game_scores x
   where x.user_id = s.user_id and x.game_id = s.game_id and public.tr_month(x.created_at) = v_month
   order by x.score desc, x.created_at asc limit 1;
  if v_best is null then
    delete from public.game_bests where user_id = s.user_id and game_id = s.game_id and month = v_month;
  else
    update public.game_bests set best = v_best, best_at = v_at, updated_at = now()
     where user_id = s.user_id and game_id = s.game_id and month = v_month;
  end if;
  perform public.log_admin_action('delete_game_score', 'game_scores', p_id::text,
    jsonb_build_object('user_id', s.user_id, 'game_id', s.game_id, 'score', s.score, 'at', s.created_at));
  return jsonb_build_object('ok', true);
end $$;

-- admin_game_overview (imza aynı): game_awards artık ayda birden çok satır olabilir → en son ödül.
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
                    from public.game_awards a left join public.profiles p on p.id = a.user_id
                   where a.month = v_month and a.game_id = g.id order by a.awarded_at desc limit 1)
      ) order by g.sort) from public.games g), '[]'::jsonb),
    'awards', coalesce((select jsonb_agg(jsonb_build_object('month', a.month, 'game_id', a.game_id, 'user', public.short_name(p.first_name, p.last_name),
        'member_code', p.member_code, 'score', a.score, 'rewards', a.rewards, 'awarded_at', a.awarded_at) order by a.awarded_at desc)
        from (select * from public.game_awards order by awarded_at desc limit 120) a left join public.profiles p on p.id = a.user_id), '[]'::jsonb)
  );
end $$;

-- pg_cron: 5 dakikada bir plan denetimi.
do $$
begin
  if to_regclass('cron.job') is not null then
    perform cron.schedule('serenity-game-award-tick', '*/5 * * * *', 'select public.game_award_tick()');
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 9) Yetkiler (platform migration'ı varsayılan EXECUTE'u kapattı; yalnız gerekenler açılır)
-- -----------------------------------------------------------------------------
revoke execute on function
  public._fal_settings(), public._fal_int(jsonb, int, int, int), public._fal_add_credits(uuid, int),
  public.fal_reserve(uuid, text), public.fal_release(uuid), public.fal_complete(uuid, jsonb, text, jsonb),
  public._fal_referral_credit(), public._quest_progress(uuid),
  public._game_award_schedule(), public._game_award_due_in_month(timestamp), public._game_award_due_done(timestamptz),
  public._game_period_ranked(text, timestamptz, timestamptz),
  public._game_award_distribute(text, uuid, int, timestamptz), public.game_award_tick(),
  public.game_award_period_start(), public.game_award_next_run()
from public, anon, authenticated;
grant execute on all functions in schema public to service_role;

grant execute on function public.tr_day_start(date) to authenticated;

-- Mobil uygulama
grant execute on function
  public.fal_status(),
  public.get_quest_status(),
  public.claim_daily_quest()
to authenticated;
-- Lobi giriş yapmadan da açılabilir: yalnız iki tarih döner.
grant execute on function public.game_award_period() to anon, authenticated;

-- Panel (her biri yetkiyi kendisi denetler)
grant execute on function
  public.analytics_fal(timestamptz, timestamptz),
  public.game_award_status(),
  public.game_award_set_schedule(boolean, int, text, int),
  public.game_award_distribute_now(int),
  public.admin_delete_game_score(uuid)
to authenticated;
