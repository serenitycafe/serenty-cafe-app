# Fal & Görev + Oyun ödül zamanlaması

Koordinat'taki Fal (kahve falı, tarot), Günlük Görev ve Oyunlar sekmesindeki ek özelliklerin (lobi görselleri, ödül zamanlaması, skor silme) Serenity karşılığı.

## Kurulum

1. **Migration:** `supabase/migrations/20261212100100_fal_quests.sql` (`supabase db push`).
   - Dosya en başta `award_game_winners(null)` çalıştırır, yani geçen ayın ödülleri eski mantıkla bir kez dağıtılır. Ardından ödül dağıtımı dönem bazlı sisteme geçer.
   - pg_cron işi `serenity-game-award-tick` (`*/5 * * * *`) eklenir. pg_cron yoksa iş atlanır; bu durumda ödüller yalnızca panelden "Şimdi dağıt" ile verilir.
2. **OpenAI anahtarı (zorunlu):**
   ```
   supabase secrets set OPENAI_API_KEY=sk-...
   supabase secrets set OPENAI_MODEL=gpt-4o-mini   # isteğe bağlı
   ```
   Anahtar yoksa fonksiyon `503 not_configured` döner, kullanıcının hakkı düşmez ve uygulamada "Falcımız şu an hazırlanıyor" uyarısı görünür.
3. **Edge function:** `supabase functions deploy fal-analyze`. JWT doğrulaması açık kalır; fonksiyon kullanıcı oturumu ister.
4. **Uygulama:** Yeni native paket yok (`expo-camera` zaten var). OTA güncellemesi yeterli.
   - İsteğe bağlı: `app.json` kamera izin metnine "fal için fincan fotoğrafı" ifadesi eklenebilir. Bu değişiklik yeni bir build gerektirir.

## Ayarlar (Panel → Ayarlar → Oyun & Fal)

| Anahtar | Nerede | İçerik |
|---|---|---|
| `fal.settings` | Fal & Görev → Fal | `enabled`, `daily_free` (0–10), `referral_credit` (0–10), `types.coffee/tarot` |
| `fal.persona` | Fal & Görev → Falcı kimliği | `name`, `title`, `welcome`; ad yapay zekâ isteminde de kullanılır |
| `quests.settings` | Fal & Görev → Günlük Görev | `enabled`, `reward_credits` |
| `games.art` | Oyunlar → Lobi Görselleri | `{ reward, <oyun id>: url }`; boşsa uygulama kendi afişini gösterir |
| `games.award_schedule` | Oyunlar → Otomatik Dağıtım | `enabled`, `day` (1–28), `time` (TR saati), `armed_at` |

## Nasıl çalışır

- **Hak:** Her gün `daily_free` ücretsiz fal verilir (TR gününe göre). Bu hak bitince `fal_wallets.credits` kullanılır. Kredi iki yoldan gelir: günlük görev ödülü ve davet. Davet kredisini `profiles.referral_rewarded_at` tetikleyicisi iki tarafa birden verir.
- **Akış:** `fal-analyze` önce `fal_reserve` ile hak ayırır (aynı anda tek fal; `busy`), ardından OpenAI'yi çağırır. Başarılı olursa `fal_complete`, hata olursa `fal_release` çalışır ve ayrılan hak iade edilir.
- **Kahve falı fotoğrafı yalnızca ritüeldir.** Cihazdan çıkmaz, yapay zekâya gönderilmez.
- **Günlük görev:** Aynı TR gününde 1 fal, 1 damga (`loyalty_events kind='purchase'`) ve 1 oyun (`game_play_days`) gerekir. Üçü de sunucuda kontrol edilir; ödül `claim_daily_quest` ile alınır.
- **Oyun ödülleri:** Skorlar `game_scores` tablosuna kaydedilir. Dönem son dağıtımdan bir sonrakine kadar sürer. `game_award_tick` vakti gelince her oyunun birincisine kahve ödülü verir, bildirim gönderir ve `game_awards` tablosuna `run_id` ile yazar. Panelden skor silinebilir; silinen skorun ayındaki `game_bests` yeniden hesaplanır.

## Bilinen eksikler

- Koordinat'taki `game_lobby_boards` (lobi panoları) taşınmadı.
- Fal kişiselleştirme tercihleri (ilişki durumu, merak edilen konu) yalnızca cihazda saklanır.
- Mobil `leaderboard` ekranındaki alt başlık hâlâ "Bu ay" diyor; tablo artık ödül dönemini gösteriyor.
