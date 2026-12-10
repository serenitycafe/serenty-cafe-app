# Öğrenci Doğrulama, Müşteri Rolleri, Seviye İndirimleri

Koordinat'tan port edildi (student_verification, student_tier_auto_assign, migrations_roles_discounts,
role_tier, loyalty_forced_tier, indirim_kaynak_birlestir).

## Parçalar
- Migration: `supabase/migrations/20261212100500_students_roles_discounts.sql`
  - `tiers` + `discount`, `color`, `is_student` (en fazla 1 öğrenci seviyesi; kahveyle kazanılmaz).
  - `custom_roles` (ad, varsayılan ücretsiz kahve, renk, seviye) ve `profiles.custom_role / forced_tier / is_student / student_verified_at`.
  - Efektif seviye = kahve seviyesi, zorunlu seviye, rol seviyesi ve (öğrenciyse) öğrenci seviyesi arasında min_coffee'si en yüksek olan.
  - `student_verifications` tablosu, `finalize_student_verification` (service_role), `admin_list_student_verifications`, `my_level()`.
  - `save_level_discounts`, `admin_set_customer_role`, `discount_for_user`; QR sonucu (`qr_tokens.result_discount/result_tier/result_tier_name/result_role`) trigger ile dolar.
- Edge function: `supabase/functions/student-verification/` (yükleme, geri çekme, panel görüntüleme/onay/red/R2 denetimi).
- Panel: Öğrenci Doğrulama ve Seviye İndirimleri sayfaları, Kullanıcılar'da Roller kartı, rol sütunu/filtresi/modalı, QR sonucu ve müşteri ekranında indirim.
- Mobil: `/student` ekranı; profilde indirim/rol/öğrenci etiketi; QR okutma sonucunda indirim satırı.

## Kurulum
1. Migration'ı uygula (`supabase db push`).
2. Özel (public olmayan) bir R2 bucket aç; medya worker'ının bucket'ından ayrı olsun. Secrets:
   ```
   supabase secrets set STUDENT_R2_ACCOUNT_ID=... STUDENT_R2_ACCESS_KEY_ID=... \
     STUDENT_R2_SECRET_ACCESS_KEY=... STUDENT_R2_BUCKET=...
   # isteğe bağlı: STUDENT_R2_ENDPOINT (varsayılan https://<account>.r2.cloudflarestorage.com)
   ```
   `STUDENT_R2_*` yoksa `R2_*` kullanılır. İkisi de yoksa fonksiyon `not_configured` döner.
   `PANEL_ORIGINS` (panel-users ile aynı) CORS için gerekli.
3. `supabase functions deploy student-verification`
4. Panel önizlemesi imzalı URL'yi doğrudan açar. Tarayıcıdan blob indirilecekse bucket CORS'una panel origin'ini ekle (GET).
5. Mobil: `expo-image-picker` ve `expo-document-picker` eklendi, `app.json`'a image-picker izin metinleri yazıldı. **Yeni dev/production build gerekir.**
6. Panel > Seviye İndirimleri: indirim oranlarını gir ve bir "Öğrenci" seviyesi oluştur (öğrenci işaretli). Varsayılan indirimler 0'dır.

## Bilinen sınırlar
- `admin_customers` ve `_tier_of` bu migration'da `create or replace` ile yeniden tanımlandı. Başka bir migration bunları değiştirirse rol/öğrenci filtreleri kaybolur.
- `segment_user_ids` (push hedefleri) öğrenci/rol bilmiyor.
- `admin_customer_detail` çekmecesi hâlâ kahve seviyesini gösteriyor; listede efektif seviye var.
- Rol veya zorunlu seviye değişince "seviye atladın" bildirimi gitmiyor.
- Hesap silinince bekleyen R2 belgesi hemen silinmiyor. Panel'deki "R2 Denetimi" yetim dosyaları temizler.
