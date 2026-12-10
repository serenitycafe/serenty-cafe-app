# Serenity Cafe: tasarım sistemi (Organic Minimalism)

Bu belge uygulamanın tasarım kurallarını tanımlar. Tüm ekranlar yalnızca `src/theme.js` tokenlarını ve `src/components/ui.js` bileşenlerini kullanır. Bir ekranda sabit renk, sabit boşluk veya ölçek dışı bir radius görürseniz bu bir hatadır.

Hedef: sıcak, görsel öncelikli, kendinden emin bir hiyerarşiye ve bol boşluğa sahip, her gün açılacak bir premium kafe uygulaması.

## İlkeler
1. **Görsel öncelikli, ama ölçülü.** Ürün, kampanya, hikâye ve blog fotoğrafları içeriğin kendisidir (`Photo`). Fotoğraf üzerindeki metin her zaman `Scrim` ile okunur kılınır. Ayarlar, listeler ve formlar fotoğrafsız, sakin kalır.
2. **Sakin zemin, tek koyu yüzey.** Zemin Warm Cream (`bg`). Editoryal bantlar için sıcak latte tonu (`surfaceOat`). Beyaz (`surface`) yalnızca etkileşimli listeler, form alanları ve QR kartı içindir. Koyu `surfaceInverse` (Deep Forest) ekran başına en fazla bir kez kullanılır (Huzur Kartı).
3. **Yumuşak derinlik, tek seviye.** Liste ve metin yüzeylerinde gölge yoktur. `elevation.soft` (sıcak, düşük opaklıklı gölge) yalnızca fotoğraflı kartlarda, Huzur Kartı'nda, QR kartında ve fotoğraf üstünde yüzen düğmelerde kullanılır. `elevation.float` sheet, toast ve kutlama kartı içindir.
4. **Gradient yalnızca okunurluk için.** Dekoratif gradient yoktur. Tek istisna `Scrim`: fotoğraf üzerindeki metnin kontrastını sağlayan espresso tonlu geçiş.
5. **Sınırlı, sıcak renk.**
   - Eylem ve aktif durum: `primary` (Serenity Green).
   - Ödül ve marka vurgusu (yaprak, seviye, "CAFE" yazısı, fotoğraf üstü üst etiket): `accent` (Soft Gold). Gold açık zeminde metin olamaz; bunun yerine `accentText`, koyu zeminde/fotoğrafta `accentOnInverse` kullanılır.
   - Favori kalbi ve hata: `danger` (terracotta). Başka renk yoktur.
6. **Her şey kart değildir.** Önce boşluk, tipografi ve ince çizgiyle gruplanır. Ana sayfadaki ziyaret bilgileri ve blog listesi kutusuz, çizgiyle ayrılmış açık listelerdir. Ayarlar için `ListGroup` + `ListRow` (iOS inset grouped) kullanılır.
7. **Ekrana özel, asimetrik kompozisyon.** Ana sayfada her bölüm farklı kurgulanır: tam genişlik fırsat carousel'i, büyük + iki küçük karodan oluşan asimetrik ızgara, latte bandı üzerinde dikey hikâyeler, geniş Arcade afişi, editoryal blog (öne çıkan yazı + kısa liste). Aynı düzen alt alta tekrar edilmez.
8. **Marka varlığı.** "Serenity Cafe" adı `Wordmark` ile verilir: ana sayfa başlığı, tanıtım, giriş, QR kartı, profil imzası, blog imzası ve ana sayfa kapanışı. Slogan ("Keyfin en huzurlu hali.") yalnızca imza/kapanış yerlerinde, Playfair italik ile kullanılır.
9. **Anlamlı rozet.** "Sana özel", "Sevilen" gibi etiketler yalnızca karar verdiren yerde, ekran başına en fazla bir tür kullanılır.
10. **Emoji yok.** İkonlar yalnızca `Icon` (Lucide, stroke 1.75) ile verilir. Marka logoları (instagram/apple/google) da `Icon` üzerinden gelir.

## Tokenlar (`src/theme.js`)

### Renk
Marka paleti sabittir: Serenity Green `#2D5925`, Deep Forest `#193B24`, Sage `#78936A`, Soft Gold `#C5A46D`, Warm Cream `#F7F3EA`, White, Dark Olive `#233026`, Soft Border `#DDE5D8`.

| Token | Değer | Kullanım | Kontrast |
|---|---|---|---|
| `bg` | `#F7F3EA` | Ekran zemini | — |
| `surface` | `#FFFFFF` | Liste, form, QR kartı | — |
| `surfaceMuted` | `#EFEADF` | Arama, segment, bilgi kutusu | — |
| `surfaceOat` (yeni) | `#EFE6D5` | Latte bandı, seviye kutusu, hızlı erişim, fotoğraf yer tutucu | `textSecondary` 5.0:1, `text` 11.1:1, `primary` 6.6:1, `accentText` 5.0:1 |
| `surfaceInverse` | `#193B24` | Huzur Kartı | — |
| `text` | `#233026` | Gövde | 12.5:1 cream |
| `textStrong` | `#193B24` | Başlık | 11.2:1 cream |
| `textSecondary` | `#566557` | Açıklama | 5.6:1 cream, 6.2:1 beyaz |
| `textTertiary` | `#78936A` | Yalnızca ikon / büyük metin | 3.1:1 |
| `textEspresso` (yeni) | `#3B2B20` | Blog gövde metni (`type.article`) | 12.2:1 cream, 10.9:1 oat |
| `textOnPhoto` (yeni) | `#F7F3EA` | Fotoğraf üstü başlık | ≥ 6.5:1 (scrim ≥ 0.72 bölgesinde, en kötü durum beyaz piksel) |
| `textOnPhotoSecondary` (yeni) | `#E9E0CF` | Fotoğraf üstü meta | ≥ 5.5:1 (aynı koşul) |
| `accentOnInverse` | `#E3CB9A` | Koyu zemin / fotoğraf üstü gold metin | 7.8:1 forest, ≥ 4.6:1 scrim |
| `accentText` | `#7A5C28` | Açık zeminde gold metin | 5.6:1 cream |
| `scrim` (yeni) | 4 durak, `rgba(28,20,14, 0 → 0.28 → 0.74 → 0.90)` | `Scrim` bileşeni | — |
| `scrimTop` (yeni) | `rgba(28,20,14,0.38)` | Fotoğraf üstü yüzen düğmeler / durum çubuğu | — |

Fotoğraf üstü metin kuralı: metin bloğu kartın alt kısmına (`justifyContent: 'flex-end'`) yerleşir. Bu bölgede scrim opaklığı ≥ 0.72'dir; en kötü durumda (saf beyaz fotoğraf pikseli) bile yukarıdaki oranlar sağlanır. Fotoğraf üstündeki "Sana özel" etiketi düz krem zemin üzerinde `accentText` ile yazılır (5.6:1).

### Tipografi (`type`, `<T v="…">`)
| Rol | Font | Kullanım |
|---|---|---|
| `display` 40 | Playfair | Tek büyük rakam veya hero, nadiren |
| `largeTitle` 30 | Playfair | Sekme ekranı başlığı, ana sayfa karşılaması, blog başlığı |
| `title` 22 | Playfair | Detay başlığı, editoryal bölüm başlığı (`SectionHeader serif`, 24) |
| `headline` 17 | Manrope 700 | Liste bölüm başlığı, kart başlığı |
| `body` 16 | Manrope 500 | Gövde metni |
| `article` 17/28 (yeni) | Manrope 400, espresso | Blog paragrafı |
| `quote` 21/30 (yeni) | Playfair italik | Blog alıntısı, gold sol çizgiyle |
| `callout` 15 | Manrope 500 | Liste satırı başlığı |
| `subhead` 14 | Manrope 600 | Etiket, fiyat |
| `footnote` 13 | Manrope 500 | İkincil açıklama |
| `caption` 12 | Manrope 600 | Meta bilgi |
| `overline` 11 | Manrope 700, büyük harf | Bölüm üst etiketi. Türkçe büyük harf (`İ`) `T` içinde `toLocaleUpperCase('tr-TR')` ile üretilir |

Kurallar:
- Serif (Playfair) yalnızca marka (`Wordmark`), editoryal başlıklar (ana sayfa bölüm başlıkları, blog), fotoğraf üstü başlıklar ve rakam vurgusu içindir. Buton, liste, form ve etiketlerde kullanılmaz.
- Ağırlık olarak 800 (extrabold) kullanılmaz. 700 en kalın ağırlıktır.
- Metin her zaman `<T>` veya `maxFontSizeMultiplier` ile yazılır (Dynamic Type). Fotoğraflı kartlar `minHeight` kullanır, büyük yazıda büyür.

### Boşluk (`space`, 4pt ızgara)
- Değerler: `xxs 4`, `xs 8`, `sm 12`, `md 16`, `lg 20`, `xl 24`, `xxl 32`, `xxxl 40`, `huge 56`.
- `layout.gutter = 20`: ekran kenar boşluğu.
- `layout.section = 32`: stack ekranlarında bölümler arası boşluk. Ana sayfada editoryal bölümler arası `huge` (56) / `huge − xs` (48): bol boşluk hiyerarşinin parçasıdır.
- Kart içi boşluk 16; fotoğraflı büyük kartlarda 20.
- Liste satırı en az 56 yüksekliğindedir.
- Yatay şeritler (fırsatlar, hikâyeler) ve latte bandı ekran kenarına taşar; tablette de tam genişliktir, ilk öğe içerik sütunuyla hizalanır.

### Radius (`radius`)
| Değer | Kullanım |
|---|---|
| `xs 6` | Tag |
| `sm 10` | Küçük ikon zemini, liste thumbnail'ı |
| `md 14` | Buton, input, segment, menü thumbnail'ı |
| `lg 18` | Kart, liste grubu, ürün / hikâye / blog görseli |
| `xl 24` | Hero yüzey: Huzur Kartı, fırsat banner'ı, Arcade afişi, detay sayfası yaprağı, sheet |
| `pill` | Chip, "Sana özel" etiketi |

Başka değer kullanılmaz. İç içe öğelerde iç radius, dış radiustan küçüktür. Tek istisna tanıtım ekranındaki kemer biçimli fotoğraf (üst köşeler genişliğin yarısı).

### Fotoğraf oranları (`ratio`)
`banner 1.3` (telefon fırsat banner'ı; tablette 1.9), `portrait 0.75` (hikâye), `landscape 4/3` (blog), `wide 16/9`, `square 1`. Başka oran kullanılmaz.

### Derinlik (`elevation`)
- `none`: varsayılan.
- `soft` (yeni): `boxShadow: 0 10px 24px -8px rgba(59,43,32,0.22)`. Sıcak, düşük opaklıklı tek gölge. Fotoğraflı kartlar, Huzur Kartı, QR kartı, yüzen düğmeler (`IconButton variant="glass"`).
- `float`: sheet, toast, kutlama kartı.
- `boxShadow` RN 0.76+ (yeni mimari) ve web'de aynı sonucu verir.

### Hareket
- `motion.fast 140` ve `motion.base 220` kullanılır.
- Animasyon yalnızca durum değişimini anlatır: basma ölçeği, seçim, sayfalama noktaları, favori "pıt"ı, yaprak kazanma, segment geçişi, fotoğrafın iskeletten yumuşakça belirmesi.
- Otomatik kayan carousel ve dekoratif sürekli animasyon yoktur.

## Bileşenler (`src/components/ui.js`)
- `Screen({ header, tabBar, keyboard, footer, scroll, topInset })`: safe area ve tablet genişliğini sağlar. İçerik en fazla 640px genişliğinde ortalanır. `topInset={false}` ile kapak fotoğrafı durum çubuğunun altına uzanır (ürün, blog).
- `Wordmark({ size: xs|sm|md|lg, tone: dark|light, mark, align })` (yeni): Playfair "Serenity" + defne dalı işareti (`BrandLeaf`) + aralıklı "CAFE" ve iki ince çizgi. Logodaki kilit düzenin sade hali. Ekran okuyucu "Serenity Cafe" okur.
- `Photo({ source, ratio, rounded, style, accessibilityLabel, children })` (yeni): yüklenene kadar sıcak iskelet, sonra 220 ms belirme. Etiket verilmezse dekoratif sayılır.
- `Scrim({ position: bottom|top })` (yeni): fotoğraf okunurluğu için espresso tonlu geçiş (`expo-linear-gradient`).
- `PageDots({ count, x, step, light })` (yeni): kaydırma konumuna bağlı, aktif nokta uzayan sayfalama göstergesi.
- `PageTitle({ overline, title, subtitle, right })`: sekme ekranının büyük başlığı.
- `ScreenHeader({ title, subtitle, right, close, dark })`: stack ekranı gezinme çubuğu. Geri ve kapat düğmeleri 44pt'dir.
- `SectionHeader({ title, eyebrow, action, onAction, serif })`: `serif` editoryal bölümler içindir (ana sayfa).
- `T`: tipografi. `Icon({ name, size, color, strokeWidth, fill })`: Lucide ikonları, `src/components/icons.generated.js`.
- `Button({ title, variant, icon, iconRight, small, loading, disabled })`: varyantlar `primary`, `secondary`, `tertiary`, `inverse`, `accent`, `danger`. Yükseklik 52 (small: 44).
- `IconButton({ name, label, variant })`: 44×44, `label` zorunlu. Varyantlar: `plain`, `outline`, `soft`, `inverse`, `primary`, `glass` (yeni; fotoğraf üstünde krem zemin + `elevation.soft`).
- `Card`, `ListGroup` + `ListRow`, `Chip`, `SegmentedControl`, `TextField`, `Switch`, `EmptyState`, `Skeleton`, `useFakeLoading`, `Tag`, `Avatar`, `IconBadge`, `Divider`, `ProgressBar`, `LaurelSprig` (yalnızca dekor), `BrandLeaf`.
- `useResponsive()`: `isTablet` (genişlik ≥ 700), `contentWidth`, `width`.

## Ana sayfa kurgusu (`src/app/(tabs)/index.js`)
1. `Wordmark` + bildirim düğmesi; altında Playfair karşılama ("İyi akşamlar, Elif") ve açık/kapalı durumu.
2. Huzur Kartı (tek koyu yüzey) ve varsa ücretsiz kahve şeridi, hızlı erişim.
3. **Sana özel fırsatlar**: tam genişlik fotoğraf banner'ları, snap sayfalama, `PageDots`. Kişisel metin ("Elif, sabah kahven %15 indirimli"), süre ve "Fırsatı gör". Her banner kampanya detayına gider (`OFFERS[].campaignId`).
4. **Serenity'de denediniz mi?**: bir büyük + iki küçük fotoğraf karosu, kısa gerekçe ("Hatay'ın imzası") (`TRY_NEXT`).
5. **Serenity'den**: latte bandı üzerinde dikey hikâye kartları (`STORIES`), her biri ilgili yazıyı açar.
6. Serenity Arcade: tek geniş afiş.
7. **Serenity Journal**: öne çıkan yazı + kısa liste (`POSTS`, `JOURNAL`). Yazılar `src/app/blog/[id].js` ekranında açılır.
8. Üyelik seviyesi (oat kutu), ziyaret bilgileri (kutusuz liste), slogan ve `Wordmark` ile imza.

## Erişilebilirlik kontrol listesi
- Dokunma alanı en az 44×44: `IconButton` bunu sağlar, küçük öğelerde `hitSlop` kullanılır.
- Kontrast:
  - Normal metin `text`, `textStrong`, `textSecondary`, `textEspresso` ile yazılır.
  - Gold metin açık zeminde kullanılmaz (`accentText` kullanılır).
  - Fotoğraf üstündeki metin yalnızca `Scrim` ile ve `textOnPhoto*` / `accentOnInverse` renkleriyle yazılır.
- Her dokunulabilir öğenin `accessibilityRole` ve anlamlı `accessibilityLabel` değeri vardır.
  - Simge düğmeleri işlevi söyler ("Bildirimler, 2 okunmamış", "Favorilere ekle").
  - Fotoğraflı kartlar içeriği özetler ("Sana özel. Elif, sabah kahven %15 indirimli. … 3 gün kaldı.").
  - Favori düğmesi `selected` durumunu bildirir ve değişimi duyurur.
- Dekoratif SVG ve fotoğraflar ekran okuyucudan gizlenir; içerik taşıyan fotoğraflara `accessibilityLabel` verilir.
- Başlıklarda `accessibilityRole="header"` bulunur. `PageTitle` ve `SectionHeader` bunu sağlar.
- Sabit yükseklikli metin kutusu kullanılmaz; fotoğraflı kartlar `minHeight` ile büyür.
- Form içeren ekranlar `Screen keyboard` kullanır.
- Tablette ızgaralar `useResponsive().isTablet` ile düzen değiştirir (blog: öne çıkan yazı + liste yan yana; kapak fotoğrafları yuvarlatılmış ve sütuna oturur), içerik genişliği sınırlıdır.
- Koyu tema şimdilik desteklenmiyor: uygulama açık temaya kilitli. Tokenlar semantik adlarla tanımlı olduğundan koyu tema ikinci bir token seti olarak eklenebilir.

## Görseller
- Ürün fotoğrafları: `assets/products/` (`src/data/photos.js` → `PRODUCT_PHOTOS`), kaynaklar `assets/products/CREDITS.md`.
- Fırsat, hikâye ve blog fotoğrafları: `assets/home/` (`HOME_PHOTOS`, `photo(key)`), kaynaklar `assets/home/CREDITS.md`.
- Tümü temsili görsellerdir; yayına çıkmadan önce kafenin kendi fotoğraflarıyla değiştirilmesi önerilir.
