-- =============================================================================
-- Serenity Cafe — 07 · Platform: depolama, realtime, zamanlanmış işler ve fonksiyon yetkileri.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Storage: public-media → menü/kampanya/yazı/bildirim görselleri (herkes okur, panel yazar)
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('public-media', 'public-media', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "public-media panel insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'public-media' and public.has_panel_perm_any(array['menu', 'campaigns', 'content', 'notifications', 'games', 'wheel'], true));
create policy "public-media panel update" on storage.objects for update to authenticated
  using (bucket_id = 'public-media' and public.has_panel_perm_any(array['menu', 'campaigns', 'content', 'notifications', 'games', 'wheel'], true));
create policy "public-media panel delete" on storage.objects for delete to authenticated
  using (bucket_id = 'public-media' and public.has_panel_perm_any(array['menu', 'campaigns', 'content', 'notifications', 'games', 'wheel'], true));

-- -----------------------------------------------------------------------------
-- Realtime: uygulama kendi hesabını, panel kasa QR'ını ve geri bildirimleri canlı izler.
-- (RLS realtime'da da geçerlidir.)
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.loyalty_accounts, public.qr_tokens, public.user_coupons,
      public.feedback_threads, public.feedback_messages, public.notification_recipients;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Zamanlanmış işler
-- -----------------------------------------------------------------------------

-- Zamanı gelen bildirimler ve kişisel push kuyruğu için send-notification'ı tetikler.
-- Vault: project_url ve cron_secret (docs/SUPABASE_SETUP.md). Edge function sırrı: CRON_SECRET.
create or replace function public.dispatch_due_notifications()
returns void language plpgsql security definer set search_path = '' as $$
declare v_url text; v_secret text;
begin
  if not exists (select 1 from public.notifications n where n.status = 'scheduled' and n.scheduled_at <= now())
     and not exists (select 1 from public.push_queue q where q.processed_at is null)
     and not exists (select 1 from public.notifications n where n.status = 'sending' and n.sent_at < now() - interval '2 minutes') then
    return;
  end if;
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
    using v_url || '/functions/v1/send-notification',
          jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
          jsonb_build_object('mode', 'dispatch');
end $$;

-- Doğum günü kutlaması: bugün doğum günü olan üyelere tek bildirim (yılda bir).
create or replace function public.run_birthday_greetings()
returns int language plpgsql security definer set search_path = '' as $$
declare r record; n int := 0; v_today date := public.tr_today();
begin
  if not public.setting_bool('loyalty.birthday_notification', true) then
    return 0;
  end if;
  for r in
    select p.id, p.first_name from public.profiles p
     where p.is_active and p.role = 'customer' and p.birth_date is not null
       and extract(month from p.birth_date) = extract(month from v_today)
       and extract(day from p.birth_date) = extract(day from v_today)
       and not exists (select 1 from public.notifications n join public.notification_recipients rc on rc.notification_id = n.id
                        where rc.user_id = p.id and n.target = 'user' and n.title like 'İyi ki doğdun%'
                          and n.created_at > now() - interval '300 days')
  loop
    perform public.notify_user(r.id, 'loyalty', 'İyi ki doğdun' || coalesce(', ' || nullif(r.first_name, ''), '') || '!',
      'Bugün Serenity''ye uğra; doğum günü ikramın bizden. Kasada üye numaranı söylemen yeterli.', '/campaign/c4');
    n := n + 1;
  end loop;
  return n;
end $$;

-- Veri saklama: analiz olayları 180 gün, işlenmiş push kuyruğu 30 gün, kişisel bildirimler 180 gün,
-- hız sınırı sayaçları 2 gün, kasa QR kayıtları 400 gün; 120 gündür görülmeyen push token'ı pasif.
create or replace function public.run_retention()
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.app_events where created_at < now() - interval '180 days';
  delete from public.push_queue where processed_at is not null and processed_at < now() - interval '30 days';
  delete from public.notifications where target = 'user' and created_at < now() - interval '180 days';
  delete from public.rate_hits where at < now() - interval '2 days';
  delete from public.qr_tokens where created_at < now() - interval '400 days';
  update public.push_tokens set is_active = false where is_active and last_seen_at < now() - interval '120 days';
end $$;

create or replace function public.run_daily()
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.award_game_winners(null);
  perform public.run_birthday_greetings();
  perform public.run_retention();
end $$;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    if exists (select 1 from pg_available_extensions where name = 'pg_net') then
      create extension if not exists pg_net;
    end if;
    perform cron.schedule('serenity-dispatch', '* * * * *', 'select public.dispatch_due_notifications()');
    -- 07:05 UTC = 10:05 TSİ (doğum günü bildirimi sabah gider).
    perform cron.schedule('serenity-daily', '5 7 * * *', 'select public.run_daily()');
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Fonksiyon yetkileri — en son ve tek yerde.
-- Supabase yeni fonksiyonlara varsayılan olarak anon/authenticated EXECUTE verir; önce hepsi
-- kaldırılır, sonra yalnız istemcinin çağırması gerekenler açılır.
-- -----------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
grant execute on all functions in schema public to service_role;

-- RLS politikalarında ve tablo kısıtlarında kullanılan yardımcılar
grant execute on function public.is_admin(), public.has_panel_perm(text, boolean), public.has_panel_perm_any(text[], boolean),
  public.is_panel_user(), public.my_panel_access(), public.setting_module(text), public.panel_modules(),
  public.valid_href(text), public.tr_today(), public.tr_month(timestamptz) to authenticated;
grant execute on function public.valid_href(text), public.panel_modules() to anon;

-- Mobil uygulama RPC'leri
grant execute on function
  public.get_my_state(),
  public.claim_qr_token(text, text, uuid),
  public.spin_wheel(),
  public.lookup_member(text),
  public.gift_free_coffee(text, text),
  public.apply_invite_code(text),
  public.complete_profile(text, text, date, text, boolean, text),
  public.set_marketing_consent(boolean),
  public.submit_game_score(text, int),
  public.game_leaderboard(text, date, int),
  public.my_game_bests(),
  public.my_notifications(int),
  public.mark_notifications_read(uuid[]),
  public.mark_all_notifications_read(),
  public.hide_notification(uuid),
  public.register_push_token(text, text, text),
  public.unregister_push_token(text),
  public.feedback_create(int, text[], text, boolean),
  public.feedback_user_reply(uuid, text),
  public.feedback_mark_read(uuid),
  public.my_feedback()
to authenticated;

-- Panel RPC'leri (her biri yetkiyi kendisi kontrol eder)
grant execute on function
  public.issue_qr_token(int, text),
  public.cancel_qr_token(text),
  public.staff_add_stamps(text, int, text),
  public.staff_redeem_reward(text),
  public.staff_lookup_member(text),
  public.staff_use_coupon(uuid),
  public.award_game_winners(date),
  public.notification_segment_count(jsonb, text),
  public.notification_publish(uuid),
  public.notification_stats(uuid[]),
  public.feedback_admin_reply(uuid, text, boolean),
  public.admin_customers(text, text, text, int, int),
  public.admin_customer_detail(uuid),
  public.admin_adjust_loyalty(uuid, int, int, text),
  public.admin_give_coupon(uuid, text, int, text),
  public.admin_set_user_active(uuid, boolean, text),
  public.admin_set_user_role(uuid, text),
  public.admin_set_permissions(uuid, jsonb),
  public.panel_users_list(),
  public.panel_profile_names(uuid[]),
  public.panel_user_search(text, int),
  public.activity_feed(text, timestamptz, timestamptz, int, int),
  public.dashboard_overview(),
  public.analytics_summary(timestamptz, timestamptz),
  public.analytics_series(timestamptz, timestamptz),
  public.analytics_hourly(timestamptz, timestamptz),
  public.analytics_top_customers(timestamptz, timestamptz, int),
  public.analytics_tiers(),
  public.admin_game_overview(date),
  public.admin_wheel_overview(timestamptz, timestamptz)
to authenticated;
