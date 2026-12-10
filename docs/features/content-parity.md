# İçerik: Duyurular, Nasıl Çalışır, Journal yorum/etiket/soru, Blog analizi (Koordinat eşitliği)

Migration: `supabase/migrations/20261212100700_content_analytics_parity.sql`
(Analiz kısmı: `..._2.sql` + `docs/features/content-analytics-parity-analytics.md`)

Panel:
- `pages/ContentPanel.jsx`: "Duyurular" sekmesi (`home_announcements`), "Nasıl Çalışır" sekmesi
  (`app_settings` → `home.how_it_works`, adım görselleri R2'ye yüklenir; varsayılan görseller `public/how-it-works/`)
- `pages/BlogPanel.jsx`: araç çubuğu (H, kalın, liste, alıntı, satır içi görsel), yazı sonu sorusu, etiketler,
  yorum listesi + silme, satırda yorum sayısı, takvim açıksa "Yayından kaldırma" zamanı
- `components/BlogInsights.jsx`: Analiz → Journal (okunma, derinlik, kaynaklar), `analytics_blog_detail`

Mobil:
- Ana sayfa: `src/components/home/Announcements.js` (Arcade'den önce), `src/components/home/HowItWorks.js` (Üyelik'ten önce),
  `src/state/homeContent.js` (önbellekli duyuru deposu)
- Journal: `src/lib/journal.js` (yorum API, okuma oturumu olayları, ilgili yazılar), `src/components/journal/Comments.js`,
  `src/app/blog/[id].js` (liste/görsel blokları, okunma olayları, yazı sonu sorusu + yorumlar, etikete göre ilgili yazılar)
- `src/components/ui.js` Screen'e isteğe bağlı `onScroll` prop'u eklendi.

## Kurulum

1. `supabase db push` — **uygulamayı yayınlamadan ÖNCE**. Yeni uygulama `posts` sorgusunda `tags, question`
   sütunlarını istiyor; migration yoksa Journal yüklenmez.
2. Mobil: yeni native paket YOK. OTA güncelleme / yeni derleme yeterli (`assets/how-it-works/*.webp` paketle gelir).
3. Panel: normal derleme/deploy.

## Davranış

- **Duyurular:** başlık ≤80, metin ≤240, ikon (cafe, ribbon, gift, star, megaphone, sparkles), başlangıç/bitiş zamanı.
  Anonim + müşteri yalnız aktifleri okur; uygulama zaman penceresini istemcide de süzer. Yazma: `content` düzenleme yetkisi.
- **Nasıl Çalışır:** `home.how_it_works` (public ayar) `{eyebrow, title, steps:[{title,text,image}]}`; `{damga}`/`{bedava}`
  yer tutucuları kart hedefi / kart başına bedava ile değiştirilir. En çok 4 adım.
- **Yorumlar:** `post_comment_add` (15 sn aralık, günde 30), düzenle/sil (sahibi; panel `content` düzenleme yetkisi silebilir),
  yanıtlar tek seviye. Müşteriler tabloyu doğrudan okuyamaz; yalnız RPC.
- **Okunma:** `blog_post_viewed`, derinlik kilometre taşları, okuma bitti/çıkış olayları `app_events`'e gider.
- **Yayından kaldırma zamanı:** Akıllı Modüller'deki içerik takviminin (`smart.content_calendar`) RPC'lerini kullanır
  (`content_calendar_post_schedule/_unpublish`, `content_schedule`); kaldırma o modülün zamanlayıcısıyla işler.
  Takvim kapalıysa alan görünmez.

## Bilinen eksikler

- Duyurulardaki İngilizce alanlar eklenmedi (dil modülü Akıllı Modüller ajanında).
- `blog_list_viewed` olayı yok: Serenity'de ayrı Journal liste ekranı yok.
- Hikâyeler için ayrı zamanlama eklenmedi (içerik takvimi kapsıyor).
