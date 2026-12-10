# Serenity Cafe — Sadakat & Oyun Uygulaması

Serenity Cafe (Harbiye, Defne / Hatay) için Expo SDK 58 + React Native (JavaScript) ile yazılmış sadakat uygulaması.
Arka uç **Supabase**'tir (proje `bgvviteiakcdmssfsfvt`): kimlik doğrulama, veritabanı + RLS, RPC'ler, Realtime,
edge function'lar ve zamanlanmış işler. Kardeş projeler:

- `../serentycafe-landing` — tanıtım sitesi (`/`) ve yönetim paneli (`/serenity-p/`, kaynak `panel/` klasöründe: kasa QR ekranı, müşteriler, menü, kampanyalar, bildirimler, analiz…)
- `../serentycafe-landing` — tanıtım sitesi ve yasal metinler (Kullanım Koşulları, Gizlilik, KVKK, Açık Rıza, Çerez, Topluluk Kuralları, Hesap Silme)

## Kurulum

```bash
npm install
cp .env.example .env.local      # EXPO_PUBLIC_SUPABASE_ANON_KEY değerini doldurun
npx expo start
```

Arka ucun kurulumu (migration, seed, auth, edge function, cron, ilk yönetici): **[docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md)**.
Anahtar yoksa uygulama açılır ama giriş ekranında "sunucu yapılandırılmamış" uyarısı gösterir.

Kamera, Apple/Google girişi ve push bildirimleri yerel modül kullandığından Expo Go yerine geliştirme derlemesi gerekir:
`npx expo run:ios` / `npx expo run:android` ya da `npx eas-cli@latest build --profile development`.

## Mimari

| Katman | Dosya |
|---|---|
| Supabase istemcisi (oturum SecureStore'da, parçalı) | `src/lib/supabase.js` |
| RPC sarmalayıcı, hata kodları → Türkçe mesaj | `src/lib/api.js` |
| Oturum, `get_my_state` senkronu, Realtime (kart, kupon, görüş yanıtı) | `src/lib/session.js` |
| Katalog (menü, kampanya, Journal, seviye, rozet, oyun, çark, ayarlar): sunucu → cihaz önbelleği → gömülü varsayılan | `src/state/catalog.js`, `src/data/catalog.js` |
| Kişisel durum ve eylemler (QR okutma, çark, hediye, davet, skor, profil) | `src/state/AppState.js` |
| Giriş/kayıt/şifre sıfırlama, Apple/Google, profil tamamlama, hesap silme | `src/services/*.js` |
| Push kaydı, yerel bildirim ayarı, hafif analiz | `src/lib/push.js`, `src/lib/notify.js`, `src/lib/analytics.js` |

Kurallar: değerli alanlar (yaprak, ödül, kupon, skor) yalnız sunucuda `security definer` RPC'lerle değişir; istemci
yalnız sonucu gösterir. Yalnız anon/publishable anahtar uygulamaya girer. Seed, `src/data/catalog.js` ve landing'deki
yasal Markdown'dan üretilir: `node supabase/scripts/generate-seed.mjs`.

## Akışlar

- **Giriş:** e-posta + şifre, Apple (iOS), Google (yapılandırılmışsa). Kayıtta ve sosyal girişte Kullanım Koşulları onayı
  zorunlu, pazarlama izni isteğe bağlı (işaretsiz gelir). Sözleşme sürümü değişirse yeniden onay istenir.
- **QR:** kasa panelinde her satış için tek kullanımlık QR (`SERENITY:QR:<token>`, 120 sn). Müşteri okutur ve
  *yaprak al*, *ücretsiz kahve kullan* ya da *kupon kullan* seçer. Sonuç panele anında düşer.
- **Günün Çarkı:** 24 saatte bir; kupon 7 gün geçerli, kasada QR ile kullanılır. Dilimler panelden yönetilir
  (alkol ve tütün ürünü promosyonu yoktur — 4207 sayılı Kanun ve mağaza kuralları).
- **Hediye kahve:** ücretsiz kahveyi 6 haneli üye numarasıyla arkadaşa gönder. **Davet:** `SRN-XXXXXX` kodu; ilk
  alışverişte iki tarafa yaprak.
- **Oyunlar:** aylık liderlik; her oyunun ay birincisine ücretsiz kahve otomatik tanımlanır.
- **Bildirimler:** panelden segmentli gönderim; kampanya bildirimleri yalnız pazarlama izni verenlere gider.
- **Hesap silme:** Profil → Ayarlar → Hesabımı sil (App Store 5.1.1(v)).

## Kontroller

```bash
npx expo lint
npx expo-doctor
npx expo export --platform web      # bundle kontrolü
```

## Tasarım sistemi

Arayüz "Organic Minimalism" ilkeleriyle kuruldu: sıcak ve sınırlı palet, görsel öncelikli yüzeyler, bol boşluk ve ekrana özel, asimetrik kompozisyon. Kurallar, tokenlar ve erişilebilirlik kontrol listesi [DESIGN.md](DESIGN.md) dosyasındadır. Kısaca:

- **Marka:** "Serenity Cafe" adı `Wordmark` bileşeniyle verilir (Playfair "Serenity", defne dalı işareti, aralıklı "CAFE"). Ana sayfa başlığında, tanıtım ve giriş ekranlarında, QR kartında, profil ve blog imzasında kullanılır. Slogan yalnızca kapanışlarda yer alır.
- **Renk ve kontrast:** Warm Cream zemin, sıcak latte bandı (`surfaceOat`) ve tek koyu yüzey (Huzur Kartı). Gradient yalnızca fotoğraf üstü metni okunur kılan `Scrim` içindir. Tüm metin renkleri WCAG AA kontrastını geçer; oranlar `src/theme.js` yorumlarında ve DESIGN.md'de.
- **Derinlik:** Liste ve metin yüzeylerinde gölge yok. Fotoğraflı kartlar ve yüzen öğeler için tek seviye yumuşak, sıcak gölge (`elevation.soft`).
- **Tipografi:** Playfair Display marka, editoryal başlık, fotoğraf üstü başlık ve rakam vurgusunda; Manrope arayüz metninde.
- **Ölçekler ve ikonlar:** Boşluk 4pt ızgarasına, radius ve fotoğraf oranları sabit ölçeklere bağlıdır (`src/theme.js`). İkonlar tek bir çizgisel settendir: Lucide, `src/components/icons.generated.js`. Yeni ikon eklemek için `scripts/gen-icons.js` listesine ekleyip `node scripts/gen-icons.js` çalıştırın.
- **Bileşenler:** Tüm ekranlar `src/components/ui.js` kitini kullanır: `Screen`, `Wordmark`, `Photo`, `Scrim`, `PageDots`, `PageTitle`, `SectionHeader`, `ListGroup`/`ListRow`, `SegmentedControl`, `TextField`, `EmptyState`, `Skeleton`…
- **Mikro etkileşimler:** basma ölçeği, sayfalama noktaları, favori "pıt"ı ve haptik, fotoğrafın iskeletten yumuşakça belirmesi. Otomatik kayan carousel yok.
- **Erişilebilirlik:** 44pt dokunma alanı, VoiceOver/TalkBack etiketleri, Dynamic Type, safe area, klavye uyumu ve tablette ortalanmış, genişliği sınırlı yerleşim (yatay şeritler tam genişlik). Uygulama şimdilik açık temaya kilitlidir. Tokenlar semantik adlı olduğundan koyu tema ayrı bir token seti olarak eklenebilir.

