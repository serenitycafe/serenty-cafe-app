-- =============================================================================
-- İstemci fonksiyon yetkilerini geri ver.
-- Canlıda public şemasındaki 20261210/20261211 fonksiyonlarının EXECUTE yetkileri anon/authenticated'dan
-- toplu kaldırılmıştı (proacl yalnız postgres + service_role). Sonuç: my_panel_access çağrılamıyor →
-- panel "Bu hesabın panel yetkisi yok" diyor; get_my_state vb. ile mobil uygulama ve RLS'teki is_admin()
-- da çalışmıyor. Aşağıdakiler o migration'lardaki grant'ların birebir kopyasıdır (tekrar çalıştırmak zararsız).
-- =============================================================================

-- 20261210100700_platform.sql
grant execute on function public.is_admin(), public.has_panel_perm(text, boolean), public.has_panel_perm_any(text[], boolean),
  public.is_panel_user(), public.my_panel_access(), public.setting_module(text), public.panel_modules(),
  public.valid_href(text), public.tr_today(), public.tr_month(timestamptz) to authenticated;

-- 20261210100700_platform.sql
grant execute on function public.valid_href(text), public.panel_modules() to anon;

-- 20261210100700_platform.sql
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

-- 20261210100700_platform.sql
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

-- 20261211100100_site_content.sql
grant execute on function public.legal_fill(text), public.legal_documents_public(text) to anon, authenticated;
