# Ayarlar eşitliği (Açılış, Sadakat, Doğum Günü, Kampanya, Hatırlatma Notu, Sürüm)

Koordinat panelindeki ilgili Ayarlar sekmelerinin Serenity'ye birebir taşınması.

## Kurulum

1. Migration: `supabase/migrations/20261212100400_settings_parity.sql`
   (`20261212100000_koordinat_parity_core.sql` sonrasında). `supabase db push`.
2. Yeni native paketler: `expo-updates`, `expo-video` (`npx expo install` ile).
   **Yeni bir dev/EAS build gerekir**; eski build'lerde OTA ve onboarding videosu çalışmaz.
3. `app.json`: `runtimeVersion {policy: appVersion}` ve
   `updates.url = https://u.expo.dev/<projectId>` eklendi. `eas.json` build profillerine
   `channel` (development / preview / production) eklendi.
   OTA yayını: `eas update --channel production -m "..."`.
4. Yeni secret yok. Cron yok: doğum günü bildirimleri mevcut `serenity-daily`
   (07:05 UTC = 10:05 TSİ) → `run_daily` → `run_birthday_greetings` üzerinden çalışır.

## Ayar anahtarları (app_settings)

| Anahtar | Açıklama |
|---|---|
| `splash.config` | Açılış ekranı (arka plan, logo, süre) |
| `onboarding.config` | Karşılama slaytları (2–8), etiketler, video, auth başlığı |
| `campaign.timed` | Saatli kampanya (ana sayfa kartı, cihaz saatiyle) |
| `kasa.staff_note` | Kasa QR ekranındaki hatırlatma notu (≤160) |
| `loyalty.stamp_goal`, `loyalty.free_per_card` | Kart kuralı; `set_loyalty_config` RPC ile yazılır (sürümlenir) |
| `referral.max_stamps` | Davetten kazanılabilecek toplam yaprak (0 = sınırsız) |
| `birthday.enabled` | Yoksa eski `loyalty.birthday_notification` değerine düşer |
| `birthday.min_account_age_days`, `birthday.min_total_coffees` | Uygunluk / suistimal kuralları |
| `app.ota` | Kritik OTA zorlaması (Sürüm sekmesi) |

`presence_settings.window_minutes`: "mekânda" süresi (15–720 dk).

## Sunucu tarafı

- `_add_stamps` ve `run_birthday_greetings` **create or replace** edildi
  (kart başına bedava sayısı + davet üst sınırı; sadece uygun üyelere doğum günü hakkı).
- `qr_tokens.used_action` ve `loyalty_events.kind` CHECK'lerine `birthday` eklendi.
- Yeni RPC'ler: `set_loyalty_config`, `restore_loyalty_version`, `list_loyalty_versions`,
  `get_my_birthday_reward`, `claim_birthday_qr`, `qr_presence`, `my_presence`.
- Doğum tarihi bir kez girildikten sonra müşteri tarafından değiştirilemez (`lock_birth_date`).
