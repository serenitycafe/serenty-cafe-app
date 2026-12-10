# Akıllı Modüller (panel `/akilli-moduller`)

Koordinat "Akıllı Modüller"in Serenity karşılığı. Hepsi **varsayılan kapalı**; panelden açılır.

| Modül | Ayar anahtarı | Ne yapar |
|---|---|---|
| Kayıp Tahmini (churn) | `smart.churn` | Gece 03:30 (TR) risk puanı; "Seni özledik" kampanyası (AI metin, A/B, kontrol grubu, yaprak / ücretsiz kahve / indirim kuponu) |
| İçerik Takvimi | `smart.content_calendar` | Zamanlanmış/tekrarlı bildirim, açılış ekranı, fırsat kartı (offers), hikâye (stories), Journal yazısı (posts) |
| Otomasyonlar | `smart.automations` | Hoş geldin / ilk ziyaret / ücretsize 1 kaldı / geri kazanma / ücretsiz hakkı hatırlatma akışları |
| Hava tetikleyicileri | `smart.weather` (Otomasyonlar da açık olmalı) | 3 ücretsiz kaynak + uzlaşı; yağmur/kar/soğuk/sıcakta QR okutmada bonus yaprak / ücretsiz kahve / indirim, push, AI otomatik pilot |
| Dil | `profiles.preferred_lang` | Uygulama cihaz dilini yazar; otomasyon/hava/takvim push'ları EN metin varsa İngilizce gider |

## Dosyalar
- Migration: `supabase/migrations/20261212100200_smart_modules.sql`
- Edge: `supabase/functions/smart-ai/` (AI metin/kampanya), `supabase/functions/weather-sync/` (hava çekimi)
- Panel: `serentycafe-landing/panel/src/pages/SmartModulesPanel.jsx`, `panel/src/components/smart/*` (ContentExtras.jsx dokunulmadı)
- Mobil: `src/lib/smartModules.js`, `src/components/SmartHomeSection.js`; ekler: `src/app/(tabs)/index.js` (1 satır), `src/app/scan.js` (QR sonucunda hava ödülü), `src/lib/appConfig.js` + `src/components/SplashOverlay.js` (takvimli açılış ekranı `smart.splash_live`)

## Kurulum
1. Migration'ı uygula (`supabase db push`).
2. Sırlar (Edge Function secrets):
   - `OPENAI_API_KEY` — **zorunlu** (smart-ai; yoksa AI düğmeleri "OPENAI_API_KEY tanımlı değil" hatası verir, diğer her şey çalışır)
   - `SMART_AI_MODEL` — isteğe bağlı (vars. `gpt-4o`)
   - `CRON_SECRET`, `PANEL_ORIGINS` — mevcut ortak sırlar
3. Vault: `project_url` ve `cron_secret` (diğer cron'larla aynı; `weather_cron_tick` ve `churn_nightly` pg_net ile edge çağırır).
4. Deploy: `supabase functions deploy smart-ai` ve `supabase functions deploy weather-sync`
   (kimlik fonksiyon içinde doğrulanır: panel kullanıcısı + `has_panel_perm` ya da `x-cron-secret`).
5. pg_cron (migration kurar): `serenity-content-calendar` her dk, `serenity-weather` 5 dk, `serenity-automation` 10 dk, `serenity-smart-nightly` 00:30 UTC (03:30 TR).
6. Hava için panelde Otomasyonlar › Hava tetikleyicileri › konum gir.

## Notlar
- Push'lar Serenity hattından gider: `notifications` → `notification_recipients` → `push_queue` → `serenity-dispatch`. Kampanya türü push yalnız ticari ileti izni (`marketing_consent_at`) + kampanya tercihi açık müşterilere.
- Churn kampanyaları `smart_campaigns` tablosunda (AI Kampanyalar `ai_campaigns`'tan ayrı; Analiz sayfasındaki listede görünmez).
- İçerik takviminin yönettiği offers/stories `is_active`/pencere alanları dakikalık tick ile güncellenir; İçerik sayfasından elle değiştirmek bir sonraki geçişte takvim tarafından ezilebilir.
- Yeni native paket yok; mobilde rebuild gerekmez (OTA yeterli).
