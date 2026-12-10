# Serenity Cafe — Supabase kurulumu

Proje: **bgvviteiakcdmssfsfvt** (`https://bgvviteiakcdmssfsfvt.supabase.co`).
Mobil uygulama ve yönetim paneli yalnızca **herkese açık** değerleri kullanır: proje URL'si ve anon/publishable anahtar.
`service_role` / secret anahtar **hiçbir zaman** uygulamaya, panele ya da repoya girmez. Yalnız edge function'lar
(Supabase'in kendi ortamında) kullanır.

## Klasör yapısı

```
supabase/
  config.toml                 CLI ayarları (auth, şifre kuralı, SMTP, Apple/Google, fonksiyon JWT ayarları)
  migrations/
    …100_core.sql             ayarlar, profiller, panel modülleri ve yetkileri, denetim kaydı
    …200_catalog.sql          menü, kampanyalar, fırsatlar, Journal, hikâyeler, seviyeler, rozetler, oyunlar, çark, yasal metinler
    …300_loyalty.sql          yaprak/ödül, kasa QR (issue/claim), çark ve kuponlar, hediye kahve, davet, profil tamamlama
    …400_games.sql            aylık oyun skorları, liderlik, ay birincisine ödül
    …500_engagement.sql       bildirimler, push, segmentler, görüş/şikâyet, analiz olayları, get_my_state
    …600_admin.sql            panel RPC'leri: müşteriler, aktivite, analiz, oyun/çark özetleri, panel kullanıcıları
    …700_platform.sql         depolama kovası, realtime, pg_cron işleri, fonksiyon yetki listesi
    …800_push.sql             push gönderim yardımcıları (yalnız service_role)
  seed.sql                    başlangıç verisi (src/data/catalog.js + landing yasal metinlerinden üretilir)
  scripts/generate-seed.mjs   node supabase/scripts/generate-seed.mjs → seed.sql
  templates/recovery.html     şifre sıfırlama e-postası (6 haneli kod)
  functions/
    send-notification/        panel bildirimi + zamanlanmış gönderim + Expo Push
    delete-account/           kullanıcının kendi hesabını silmesi (App Store 5.1.1(v))
    panel-users/              personel/yönetici hesabı oluşturma, şifre sıfırlama, silme
```

## 1. Bağla

```bash
npx supabase login
npx supabase link --project-ref bgvviteiakcdmssfsfvt
```

> Not: Bu proje, geliştirme makinesindeki Supabase CLI hesabında görünmüyordu. Projenin sahibi olan hesapla
> `supabase login` yapın ya da projeye bu hesabı ekleyin.

## 2. Eklentiler

Dashboard → **Database → Extensions**: `pg_cron`, `pg_net`, `pgcrypto` açık olsun.
`pg_cron` kapalıysa migration hata vermez, yalnız zamanlanmış işler kurulmaz; açtıktan sonra
`…700_platform.sql` içindeki `cron.schedule` bloğunu SQL Editor'de bir kez çalıştırın.

## 3. Şema ve başlangıç verisi

```bash
npx supabase db push --include-seed
```

Seed `on conflict do nothing` kullanır; paneldeki düzenlemelerin üzerine yazmaz. Menü/yasal metin varsayılanları
değişirse: `node supabase/scripts/generate-seed.mjs`.

## 4. Kimlik doğrulama

Dashboard → **Authentication** (çoğu `config.toml` ile gelir; `npx supabase config push` ile gönderilir):

- **Email**: açık, *Confirm email* kapalı (kayıt olan hemen giriş yapar). Şifre: en az 8 karakter, harf + rakam.
- **URL Configuration**: Site URL `serenitycafe://`, Redirect URLs `serenitycafe://**`.
- **Şifremi unuttum** → Resend SMTP. `cp supabase/.env.example supabase/.env`, `RESEND_API_KEY` ve
  `SMTP_SENDER_EMAIL` (ör. `no-reply@serenitycafetr.com`) değerlerini yazın (dosya git'e girmez), sonra
  `npx supabase config push`. Alan adının Resend'de doğrulanmış olması gerekir.
- **Apple** (iOS): Apple Developer → `com.serenitycafe.app` → *Sign in with Apple*. Supabase → Providers → Apple →
  Client IDs `com.serenitycafe.app`. Yerel giriş kullanıldığından secret gerekmez.
- **Google** (isteğe bağlı): Google Cloud'da Web + iOS + Android OAuth istemcileri. Supabase → Providers → Google:
  Client IDs `<web-id>,<ios-id>`, Client Secret = web secret, *Skip nonce check* açık. Uygulama için
  `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`, `GOOGLE_IOS_URL_SCHEME` (EAS ortam
  değişkeni). Tanımlı değilse Google düğmesi görünmez.
- **Attack Protection**: CAPTCHA ve *Leaked password protection* önerilir.

## 5. Edge function'lar ve sırlar

```bash
npx supabase secrets set PANEL_ORIGINS=https://serenitycafetr.com EXPO_ACCESS_TOKEN=<isteğe-bağlı>
npx supabase functions deploy send-notification delete-account panel-users
```

`PANEL_ORIGINS`: panelin yayınlandığı adres(ler), virgülle. `delete-account` ve `panel-users` ağ geçidinde JWT ister;
`send-notification` kimliği kendi içinde doğrular (panel JWT'si + `notifications` yetkisi **ya da** `x-cron-secret`).

## 6. Zamanlanmış işler

```bash
CS=$(openssl rand -base64 48 | tr -d '\n') && npx supabase secrets set CRON_SECRET="$CS" && echo "$CS"
```

SQL Editor'de (aynı değerle):

```sql
select vault.create_secret('https://bgvviteiakcdmssfsfvt.supabase.co', 'project_url');
select vault.create_secret('<CRON_SECRET_DEGERI>', 'cron_secret');
```

İşler: `serenity-dispatch` (her dakika: zamanı gelen bildirimler ve kişisel push kuyruğu), `serenity-daily`
(her gün 07:05 UTC: doğum günü kutlaması, geçen ayın oyun birincilerine ödül, eski kayıt temizliği),
`serenity-media-gc` (her ayın 1'i 03:30 UTC: R2'de kullanılmayan görsellerin temizliği — aşağıda).

### Görsel bakımı (Cloudflare R2)

Panelden yüklenen görseller R2'de durur (`https://serenitycafetr.com/media/…`). Ayda bir
`public.run_media_gc()` veritabanındaki tüm metin/JSON sütunlarını tarar, geçen `/media/…` adreslerinin
listesini sitenin worker'ına gönderir; worker listede olmayan görselleri siler. Güvenlik:
30 günden yeni görsele dokunulmaz; kullanılmayan görsel önce işaretlenir, en az 25 gün sonraki bakımda
hâlâ kullanılmıyorsa silinir (≈2 ay); veritabanı boş görünürse ya da görsellerin yarısından fazlası
silinecekse hiçbir şey silinmez.

```bash
GS=$(openssl rand -hex 32) && echo "$GS"
```

1. Cloudflare → Workers → `serenty-landing` → **Settings → Variables and Secrets → Add → Secret**:
   ad `MEDIA_GC_SECRET`, değer yukarıdaki.
2. SQL Editor (aynı değerle):

```sql
select vault.create_secret('<MEDIA_GC_SECRET_DEGERI>', 'media_gc_secret');
-- isteğe bağlı, varsayılan https://serenitycafetr.com:
-- select vault.create_secret('https://serenitycafetr.com', 'site_url');
```

Silmeden deneme: `select public.run_media_gc(true);` → sonuç:
`select status_code, content from net._http_response order by id desc limit 1;`
(Bilerek toplu silme: `select public.run_media_gc(false, true);`)

## 7. İlk yönetici

1. Uygulamadan ya da Dashboard → Authentication → **Add user** ile yöneticinin hesabını oluşturun.
2. SQL Editor:

```sql
update public.profiles set role = 'admin' where email = '<yonetici-eposta>';
```

Diğer personel hesapları panelden (**Ayarlar → Panel kullanıcıları**) açılır ve modül bazında yetki verilir.

## 8. Anahtarlar

Dashboard → **Project Settings → API Keys** → *anon / publishable* anahtarı:

- Mobil: `serentycafe-app/.env.local` → `EXPO_PUBLIC_SUPABASE_ANON_KEY` (yerel) ve EAS ortam değişkeni (derleme):
  ```bash
  npx eas-cli@latest env:create --name EXPO_PUBLIC_SUPABASE_URL --value https://bgvviteiakcdmssfsfvt.supabase.co --environment production --visibility plaintext
  npx eas-cli@latest env:create --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value <anon-key> --environment production --visibility plaintext
  ```
- Panel: `serentycafe-landing/.env.local` → `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (ve barındırma sağlayıcısının
  ortam değişkenleri).

Anon anahtar uygulama paketine gömülür ve herkese açıktır; veriyi RLS ve `security definer` fonksiyonlar korur.

## 9. Doğrulama listesi

- [ ] `db push` hatasız; Table Editor'de `products` 20, `legal_documents` 7 satır.
- [ ] Uygulamada üye ol → `profiles` satırı, 6 haneli üye no ve `SRN-` davet kodu oluştu.
- [ ] Panel → QR ekranı → kod üret; uygulamada okut → yaprak eklendi, panelde "okutuldu" düştü.
- [ ] Çark çevrildi, kupon panelde Müşteri detayında görünüyor; kupon QR ile kullanıldı.
- [ ] Panelden bildirim gönderildi; cihazda push geldi (EAS projectId + `EXPO_ACCESS_TOKEN` isteğe bağlı).
- [ ] Uygulamada Ayarlar → Hesabımı sil çalışıyor.
