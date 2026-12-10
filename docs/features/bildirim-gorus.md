# Bildirim Gönder + Öneri & Şikayet (Koordinat eşitliği)

## Kapsam
- **Bildirim:** iOS alt başlık (subtitle), tekrarlayan/zamanlı gönderimler (`notification_schedules`) + Duraklat/Sürdür/İptal,
  "Önce kendine dene" (test gönderimi, `is_test`), çift tıklama koruması (`send_key` idempotency),
  yalnız başlıkla taslak (`notification_drafts`), "Uygulama içi bildirimlere de ekle" (`in_app`; kapalıysa yalnız push),
  yeni push hedefleri (kart, QR, bildirimler, fal, öğrenci, https web bağlantısı).
- **Görüş:** panelden yeni sohbet başlatma (`feedback_admin_start`, `kind='admin'`), konuşma/mesaj silme,
  çevrimiçi + yazıyor göstergesi (Realtime presence, DB gerektirmez), açılış (puan) kartı, 30 gün saklama.
- **Mobil:** bildirimlerde alt başlık/görsel/web bağlantısı, görüş ekranında "Serenity ekibi yazıyor…" ve panelden başlatılan sohbetler.

## Kurulum
1. Migration: `supabase/migrations/20261212100800_notifications_feedback_parity.sql` (`supabase db push`).
   - Eski `notifications` taslak (`status='draft'`) ve panelden planlanmış (`scheduled`, `created_by` dolu) satırlar
     `notification_drafts` / `notification_schedules`'a taşınır. İçerik takvimi (smart modules) satırlarına dokunulmaz.
   - `feedback_purge_old()` için `serenity-feedback-retention` cron işi (her gün 00:30) pg_cron varsa kurulur.
2. Edge function: `supabase functions deploy send-notification`.
3. Sırlar (mevcut olanlar yeterli): `CRON_SECRET`, `PANEL_ORIGINS`, isteğe bağlı `EXPO_ACCESS_TOKEN`.
   Zamanlı/tekrarlı gönderimler mevcut `dispatch_due_notifications` cron'u (vault `project_url` + `cron_secret`) ile çalışır.
4. Yeni native paket yok.

## Notlar
- Tekrarlı planlar Europe/Istanbul saatine göre hesaplanır; 6 saatten fazla kaçırılan çalışma atlanır,
  10 dakikadan uzun takılan çalışma `failed` olur.
- Koordinat'taki "BlastSettings" (Çekirdek Patlaması oyun ayarı) Serenity'de karşılığı olmadığından taşınmadı.
