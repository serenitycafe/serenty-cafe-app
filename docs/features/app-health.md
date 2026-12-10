# Uygulama Sağlığı (Koordinat app_health ile birebir)

Mobil uygulamanın çökme, donma, JS hatası, istek (Supabase) sağlığı, açılış/ekran performansı, kritik işlem
sonuçları (QR, hediye, skor, çark), oyun oturumları ve bildirim hattı. Panel: **Uygulama Sağlığı**
(`/uygulama-sagligi`, sorun detayı `/uygulama-sagligi/sorun/:id`), modül `app_health`.

## Parçalar

| Katman | Dosya |
|---|---|
| Şema + RPC'ler + uyarılar + dışa aktarma + cron | `supabase/migrations/20261212100300_app_health.sql` |
| Kaynak haritası çözücü | `supabase/functions/app-health-symbolicate/` |
| AI ön analiz (istek üzerine) | `supabase/functions/app-health-ai/` |
| Uyarı push'u (yöneticilere) | `supabase/functions/app-health-alert/` |
| Edge hata kaydı yardımcısı (`withHealth`) | `supabase/functions/_shared/health.ts` |
| Mobil telemetri | `src/lib/health/*` (crashLog, telemetry, healthApi, healthOps, healthPerf, useScreenTracking), `src/components/ErrorBoundary.js` |
| Kaynak haritası yükleyiciler | `scripts/upload-embedded-sourcemap.js` (mağaza paketi), `scripts/ota.js` (OTA yayını + harita) |
| Panel | `serentycafe-landing/panel/src/pages/AppHealthPanel.jsx`, `AppHealthIssue.jsx`, `components/health/*` |

Ham kayıtlar 7 gün, günlük anonim özet 400 gün tutulur. Emülatör/simülatör ve geliştirme derlemesi
(`__DEV__`) hiç kayıt göndermez (test için `.env.local`: `EXPO_PUBLIC_HEALTH_DEV=1`). Ağ kopması, zaman aşımı
ve iş kuralı redleri (süresi dolmuş QR, çark bekleme süresi…) hata sayılmaz; yalnız sayaçta görünür.

## Kurulum

1. Migration: `npx supabase db push` (dosya `20261212100300_app_health.sql`).
2. Edge function'lar:
   ```bash
   npx supabase functions deploy app-health-symbolicate app-health-ai app-health-alert
   ```
3. Sırlar:
   ```bash
   npx supabase secrets set OPENAI_API_KEY=sk-...          # AI analizi (yoksa panel "yapılandırılmamış" der)
   npx supabase secrets set APP_HEALTH_AI_MODEL=gpt-4o-mini # isteğe bağlı
   ```
   `CRON_SECRET`, `PANEL_ORIGINS`, `EXPO_ACCESS_TOKEN` mevcut kurulumdakiyle aynıdır (docs/SUPABASE_SETUP.md).
4. Zamanlanmış işler: pg_cron kuruluysa migration iki işi kendisi kurar:
   - `app-health-nightly` (00:17 UTC = 03:17 TSİ): günlük özet + 7 günden eski ham kaydı siler.
   - `app-health-alerts` (10 dk'da bir): uyarı kuralları, yöneticilere push, yeni JS gruplarına otomatik kaynak haritası.
   Edge çağrıları Vault'taki `project_url` + `cron_secret` ile yapılır (bildirim dağıtımıyla aynı sırlar).
   Vault sırları yoksa uyarılar yine panelde açılır; yalnız push ve otomatik kaynak haritası atlanır.
5. Panel yetkisi: yöneticiler otomatik görür; personele **Kullanıcılar → yetkiler → Uygulama Sağlığı**
   (görüntüle / düzenle). Durum değiştirme, uyarı kuralı ve AI analizi **düzenleme** yetkisi ister.
6. Uyarı push'u yalnız aktif **admin** hesaplarının uygulamada kayıtlı cihazlarına gider (uygulama içi bildirim
   kutusuna yazılmaz). Cooldown, tekilleştirme ve 10 dk'da en fazla 3 push sınırı SQL tarafındadır.

## Kaynak haritaları (dosya/satır)

Özel kova `sourcemaps` (migration oluşturur; politika yok → yalnız servis rolü). Anahtarlar:

- Mağaza paketi: `<platform>/embedded-<sürüm>-<build>.map` — her mağaza derlemesinden sonra:
  `node scripts/upload-embedded-sourcemap.js android --build <versionCode>` (iOS için harita yolunu da verin;
  ayrıntı dosyanın başında).
- OTA paketi (expo-updates): `<platform>/<update_id>.map` — OTA'yı `eas update` yerine
  `node scripts/ota.js "mesaj" [--branch production]` ile yayınlayın: aynı paketi yayınlar ve her platformun
  haritasını (sourcesContent'siz) update kimliğiyle yükler.

Uygulama her kayıtta `app_version`, `build_number`, `runtime_version`, `update_id`, `is_embedded_launch` gönderir;
çözücü önce OTA, sonra gömülü paket haritasını dener.

## Mobil

- Yeni native paket **eklenmedi**; yeni geliştirme derlemesi gerekmez (expo-updates başka bir özellikle zaten
  eklendi; telemetri onu kullanır).
- Koordinat'taki native modül (`modules/app-health`: iOS MetricKit / Android ApplicationExitInfo, bellek
  örnekleme, süreç başlangıç zamanı) taşınmadı. Bu yüzden native çökmeler yalnız `unclean_exit` (ön planda temiz
  kapanmadı) olarak, açılış süreleri yalnız JS başlangıcından (`*_js`) ölçülür; ANR/OOM ayrımı ve bellek
  metrikleri boş kalır.
- `expo-network` yok: bağlantı türü (`network_type`) gönderilmez, cihaz çevrimiçi varsayılır.
- Serenity'de kullanım analizi rızası olmadığından dokunuş/ürün olayı izleri (breadcrumb) toplanmaz.

## Notlar

- `_ah_scrub` (sunucu) ve `crashLog.scrub` (istemci) JWT, Bearer, e-posta, telefon, UUID, `SRN-XXXXXX` davet
  kodu ve `SERENITY:QR:<token>` içeriğini maskeler.
- QR ve Sadakat sekmesindeki tutarlılık raporu `qr_tokens`, `loyalty_events`, `loyalty_accounts`,
  `coffee_gifts` tablolarını yalnız okur; hiçbir bakiye değiştirilmez.
- Diğer edge function'ların sunucu hataları da kaydedilmek istenirse handler `withHealth('<ad>', …)` ile
  sarılabilir (`_shared/health.ts`); şu an yalnız app-health-* fonksiyonları sarılı.
