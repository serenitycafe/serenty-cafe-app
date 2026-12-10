# Personel hedef & prim (Koordinat eşitliği)

## Ne yapar
- **Ayarlar → Panel Kullanıcıları → (personel) Düzenle**: günlük / haftalık / aylık yeni üye hedefi,
  üye başına ücret, aylık hedef prim tutarı ve prim eşiği (%). Tablo `public.staff_goals` (yalnız yönetici yazar,
  personel kendi satırını okur). Her değişiklik `admin_audit_log`'a `staff_goals_insert|update|delete` olarak düşer.
- **QR ekranı**: üstte hedef kartları (`StaffGoals`), sağ sütunun başında "Aylık Prim ve Ücret Durumu" (`StaffPay`);
  ikisi de `my_staff_progress()` RPC'sinden. Hedef/ücret girilmemiş hesapta (ör. yönetici) çizilmez.
- **Analiz → Personel**: `analytics_staff(p_from, p_to, p_new_window_min default 10)` — personel başına
  okutma, yaprak, ücretsiz kahve, kupon (varsa), müşteri, yeni müşteri. Analiz modülü yetkisi gerekir.
- **Var olan hesaba panel erişimi**: Yeni Kullanıcı formunda girilen e-posta uygulamada (müşteri) kayıtlıysa
  `panel-users` edge function'ı `{ ok, needs_confirm, name }` döner; yönetici onaylarsa `attach_existing: true`
  ile aynı hesaba rol + yetkiler verilir, şifresi değişmez.

## Ölçüt
Koordinat'taki `qr_scans` tablosuna gerek yok: Serenity her kasa işlemini `loyalty_events.staff_id` ile kalıcı yazar
(QR'da `qr_tokens.created_by`, üye numarasıyla işlemde işlemi yapan hesap). **Yeni üye** = müşterinin ilk `purchase`
olayı o personelin + üyelik bu işlemden en fazla 10 dk önce açılmış. Dönemler Europe/Istanbul.
Prim oranlıdır: `bonus_amount × min(ay %, 100)`; aylık hedefin `bonus_threshold_pct`'sine ulaşınca kesinleşir.

## Kurulum
1. Migration: `supabase/migrations/20261212100600_staff_goals.sql` (`supabase db push`).
2. Edge function yeniden yayımla: `supabase functions deploy panel-users`.
3. Gizli anahtar / cron / mobil derleme gerekmez.
