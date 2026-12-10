-- =============================================================================
-- Koordinat paneliyle eşitlik — ortak temel
-- =============================================================================
-- Koordinat'tan gelen özellikler için yeni panel modülleri:
--   students   Öğrenci Doğrulama
--   discounts  Seviye indirimleri ve müşteri rolleri
--   app_health Uygulama Sağlığı
-- ve yeni ayar anahtarı önekleri için modül eşlemesi (setting_module).
-- Özelliklerin kendi tabloları/RPC'leri 202612121001xx… migration'larındadır.
-- =============================================================================

create or replace function public.panel_modules()
returns text[] language sql immutable set search_path = '' as $$
  select array['dashboard', 'qr', 'activity', 'customers', 'loyalty', 'analytics', 'menu', 'campaigns',
               'content', 'wheel', 'games', 'notifications', 'feedback', 'legal', 'settings', 'audit',
               'students', 'discounts', 'app_health']
$$;

-- app_settings anahtar öneki → düzenleme yetkisi veren modül.
--   fal.* / quests.*                 → games   (Ayarlar → Oyun & Fal)
--   birthday.* / campaign.*          → loyalty (Ayarlar → Sadakat & Kampanya)
--   splash.* / onboarding.* / kasa.* / smart.* / app.* → settings
--   students.* → students · discounts.* / roles.* → discounts · app_health.* → app_health
create or replace function public.setting_module(p_key text)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_key like 'loyalty.%' or p_key like 'referral.%' or p_key like 'gift.%'
      or p_key like 'birthday.%' or p_key like 'campaign.%' then 'loyalty'
    when p_key like 'wheel.%' then 'wheel'
    when p_key like 'games.%' or p_key like 'fal.%' or p_key like 'quests.%' then 'games'
    when p_key like 'home.%' or p_key like 'business.%' or p_key like 'company.%' then 'content'
    when p_key like 'legal.%' then 'legal'
    when p_key like 'students.%' then 'students'
    when p_key like 'discounts.%' or p_key like 'roles.%' then 'discounts'
    when p_key like 'app_health.%' then 'app_health'
    else 'settings'
  end
$$;
