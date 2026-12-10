# Analiz: AI kampanyalar, kayıtlar/kurulumlar, oyun detayı (Koordinat eşitliği)

Migration: `supabase/migrations/20261212100750_content_analytics_parity_2.sql`
Edge function: `supabase/functions/ai-campaigns`, `supabase/functions/installs-sync`
Panel: `panel/src/components/AiCampaigns.jsx`, `AcquisitionInsights.jsx`, `GameInsights.jsx` (Analiz sayfası)
Mobil: `src/lib/installs.js` (kurulum kaydı), `src/lib/gameSession.js` (oyun turu / ekran oturumu)

## Kurulum

```bash
supabase db push
supabase functions deploy ai-campaigns
supabase functions deploy installs-sync
supabase secrets set OPENAI_API_KEY=sk-...            # zorunlu (rapor + bildirim taslakları)
supabase secrets set AI_REPORT_MODEL=gpt-4o AI_DRAFT_MODEL=gpt-4o-mini   # isteğe bağlı
```

- `PANEL_ORIGINS` ve `CRON_SECRET` sırları zaten tanımlı olmalı (send-notification ile aynı).
- Zamanlayıcılar migration ile kurulur (pg_cron varsa): `serenity-ai-monthly-report` (her ayın 1'i 06:00 TSİ),
  `serenity-ai-campaign-results` (her gün, dönüşüm ölçümü), `serenity-installs-sync` (saatlik).
  Edge function çağrıları Vault'taki `project_url` ve `cron_secret` sırlarını kullanır (docs/SUPABASE_SETUP.md).
- Mobil: yeni native paket YOK (expo-application, expo-device, expo-crypto, async-storage zaten kurulu).
  Yeni JS kodu için OTA güncelleme / yeni derleme yeterli.

## Davranış

- **AI kampanyalar:** OpenAI'a yalnız toplu sayılar (`ai_monthly_metrics`) gider. Alıcıları SQL seçer
  (`ai_campaign_segment_users`): yalnız aktif müşteriler + ticari ileti izni + kampanya bildirimi açık.
  Hediyeler: yaprak (`_add_stamps`), ücretsiz kahve, indirim → tek kullanımlık kupon (`user_coupons`, source=admin;
  müşteri kasada QR okuturken "kupon kullan" seçer). Gönderim tek transaction (`ai_campaign_execute`):
  bildirim (`notifications`, type=campaign, target=user) + `push_queue`; push'u send-notification dispatch'i gönderir.
  Yetki: görüntüleme `analytics`, rapor/taslak/gönderim `analytics` düzenleme.
- **Kayıtlar:** Uygulama ilk açılışta cihazda rastgele kurulum kimliği üretir ve her açılışta `track_app_install`
  ile bildirir (giriş öncesi de). Girişte kurulum hesaba bağlanır → hesabın platformu (`user_platforms`).
  `installs-sync` push token'ı pasifleşen kurulumları "silindi" işaretler. Eski üyelerin platformu push token'ı /
  app_events'ten doldurulur.
- **Oyun detayı:** Uygulama `game_round {game, score, duration_s}` ve `game_session_ended {game, duration_s, rounds, exit}`
  olaylarını yazar; en yüksek skorlar sunucunun `game_bests` kaydından. Bu olaylar yalnız yeni sürümden itibaren dolar.

## Bilinen sınırlar

- `track_app_install` anon çağrılabilir (giriş öncesi kurulum sayımı için); sahte kurulum kimliği yazılabilir.
  Panel yalnız kayıtları (profiles) sayar, kurulum verisi platform tespiti içindir.
- Tur süresi istemcide ölçülür (oturum başı / önceki tur bitişi → skor mesajı).
