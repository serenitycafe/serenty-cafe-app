// Serenity Cafe tasarım sistemi — Organic UI · Luxury Minimalism · Soft Geometry (+ hafif Mystical Editorial)
// Kurallar: sınırlı ve sıcak palet, görsel öncelikli yüzeyler, tek seviye yumuşak
// derinlik (elevation.soft), 4pt boşluk ızgarası, yumuşak ve cömert radius ölçeği,
// serif (Playfair) marka, başlık ve rakam vurgusunda.
// Editoryal katman: italik serif "kicker" (altın), altın tonlu ince çizgi (gilt) ve ✦ süsü
// yalnız bölüm girişlerinde ve boş durumlarda; gövde metni her zaman sade Manrope.
// Kontrast oranları yorumlarda (WCAG AA: normal metin ≥ 4.5, büyük metin ≥ 3).

// Marka paleti (müşteriden gelen, değiştirilmez)
export const brand = {
  green: '#2D5925', // Serenity Green
  forest: '#193B24', // Deep Forest
  sage: '#78936A', // Sage Green
  gold: '#C5A46D', // Soft Gold
  cream: '#F7F3EA', // Warm Cream
  white: '#FFFFFF', // Pure White
  olive: '#233026', // Dark Olive
  border: '#DDE5D8', // Soft Border
};

// Kahve paleti: marka yeşilinin tamamlayıcısı. Yeşil = eylem ve kimlik, kahve = sıcaklık ve
// zemin derinliği, altın = ödül. Yeşil ve kahve aynı alt tonda (sıcak, düşük doygunluk) seçildi;
// yan yana geldiklerinde çatışmaz, koyu yüzeylerde altınla yüksek kontrast verir.
export const coffee = {
  espresso: '#2B1F18', // en koyu: koyu kahve yüzeyler (krem metin 14.6:1)
  mocha: '#5B4032', // kahve tonlu ikon / metin (cream üzerinde 8.9:1)
  caramel: '#B07D4F', // sıcak vurgu dolgusu (metin değil)
  latte: '#E8DAC5', // sıcak yüzey
  crema: '#F3EADB', // en açık sıcak zemin
};

// Semantik tokenlar. Uygulama şimdilik yalnızca açık temayı destekler
// (app.json → userInterfaceStyle: "light"); koyu tema eklenirse bu nesnenin
// ikinci bir kopyası tanımlanır, bileşenler yalnızca semantik adları kullanır.
export const colors = {
  ...brand,
  ...coffee,

  // zeminler
  bg: '#F7F3EA', // ekran zemini (cream)
  surface: '#FFFFFF', // kart / liste zemini
  surfaceMuted: '#F0E9DC', // gömülü alanlar: arama, segment, input (sıcak)
  surfaceInverse: '#193B24', // tek koyu vurgu yüzeyi (Huzur Kartı, oyun alanı)
  surfaceOat: '#EFE6D5', // sıcak "latte" bandı: editoryal bölümler, foto yer tutucu
  //   textSecondary oat üzerinde 5.0:1, text 11.1:1, primary 6.6:1, accentText 5.0:1

  // metin
  text: '#233026', // olive — 12.5:1 cream üzerinde
  textStrong: '#193B24', // başlıklar — 11.2:1
  textSecondary: '#566557', // açıklama — 5.6:1 cream, 6.2:1 beyaz
  textTertiary: '#78936A', // yalnızca ikon / büyük metin — 3.1:1
  textOnInverse: '#F7F3EA', // koyu yüzeyde — 11.2:1
  textOnInverseSecondary: '#B7C4B0', // koyu yüzeyde ikincil — 6.8:1
  textOnPrimary: '#F7F3EA', // yeşil buton üzerinde — 7.4:1
  textEspresso: '#3B2B20', // editoryal gövde metni (blog) — 12.2:1 cream, 10.9:1 oat

  // fotoğraf üzerindeki metin: her zaman Scrim ile birlikte kullanılır.
  // Metin, scrim opaklığının ≥ 0.72 olduğu alt bölgeye yerleşir; en kötü durumda
  // (saf beyaz piksel) bile: textOnPhoto 6.5:1, textOnPhotoSecondary 5.5:1, accentOnInverse 4.6:1
  textOnPhoto: '#F7F3EA',
  textOnPhotoSecondary: '#E9E0CF',

  // vurgu
  primary: '#2D5925', // eylemler, aktif durum — 7.4:1 cream üzerinde
  primarySoft: '#E3ECDF', // seçili zemin
  accent: '#C5A46D', // ödül vurgusu: yaprak, seviye (metin değil, dolgu)
  accentSoft: '#F3EAD7',
  accentText: '#7A5C28', // açık zeminde altın tonlu metin — 5.6:1
  accentOnInverse: '#E3CB9A', // koyu zeminde altın metin — 7.8:1

  // çizgiler
  hairline: '#E6DECF', // sıcak ince çizgi: cream ve beyaz üzerinde yumuşak ayrım (yeşil-gri yerine kahve-krem)
  hairlineStrong: '#D6CAB5',
  hairlineInverse: 'rgba(247,243,234,0.14)',
  gilt: 'rgba(197,164,109,0.55)', // altın ince çizgi: editoryal ayraç, süs
  giltSoft: 'rgba(197,164,109,0.22)',
  veil: 'rgba(247,243,234,0.94)', // sabitlenen başlık / yapışkan bölüm zemini (cream, hafif saydam)

  // durum
  danger: '#A8432F', // 6.0:1 beyaz üzerinde
  dangerSoft: '#F6E4DF',
  success: '#2D5925',
  overlay: 'rgba(25,59,36,0.48)',
  // espresso tonlu scrim durakları (üst → alt); gradient yalnızca fotoğraf okunurluğu için
  scrim: ['rgba(28,20,14,0)', 'rgba(28,20,14,0.28)', 'rgba(28,20,14,0.74)', 'rgba(28,20,14,0.9)'],
  scrimTop: 'rgba(28,20,14,0.38)', // foto üstündeki yüzen düğmeler için kısa üst scrim

  // ikon çipi tonları (liste satırı, hızlı işlem): her satır aynı yeşil değil, anlamına göre ton alır
  tintGreenBg: '#E3ECDF',
  tintGoldBg: '#F5EBD6',
  tintCoffeeBg: '#F0E4D4',
  tintSageBg: '#E8EEE3',
  tintSage: '#4C6A43', // sage zeminde 5.9:1

  // eski adlar (geriye uyum)
  goldLight: '#E3CB9A',
  goldSoft: '#F3EAD7',
  sageSoft: '#EEF2EA',
  greenSoft: '#E6EEE3',
  forestDeep: '#0F2617',
  muted: '#566557',
  mutedLight: '#78936A',
};

// Gradyanlar (expo-linear-gradient): yalnız kimlik yüzeylerinde (profil kartı, Huzur Kartı, davet bandı).
export const gradients = {
  forest: ['#2F5C2A', '#1C4228', '#11301C'], // marka yeşili → derin orman
  espresso: ['#6A4A39', '#3F2C22', '#2B1F18'], // mocha → espresso
  gold: ['#EBD3A2', '#C5A46D', '#A9844D'], // ödül, ilerleme çubuğu
  latte: ['#F7F0E3', '#EFE3D0'], // sıcak açık kart
  mystic: ['#24452F', '#16291E', '#2A1E17'], // fal: orman gecesi → espresso (mistik ama marka içinde)
};

export const fonts = {
  serif: 'PlayfairDisplay_700Bold',
  serifBlack: 'PlayfairDisplay_800ExtraBold',
  serifItalic: 'PlayfairDisplay_500Medium_Italic',
  regular: 'Manrope_400Regular',
  medium: 'Manrope_500Medium',
  semibold: 'Manrope_600SemiBold',
  bold: 'Manrope_700Bold',
  extrabold: 'Manrope_800ExtraBold',
};

// Tipografi ölçeği (iOS HIG oranlarına yakın). Serif yalnızca largeTitle/title/display.
export const type = {
  display: { fontFamily: fonts.serif, fontVariant: ['lining-nums'], fontSize: 40, lineHeight: 46, letterSpacing: -0.4, color: colors.textStrong },
  largeTitle: { fontFamily: fonts.serif, fontVariant: ['lining-nums'], fontSize: 30, lineHeight: 36, letterSpacing: -0.2, color: colors.textStrong },
  title: { fontFamily: fonts.serif, fontVariant: ['lining-nums'], fontSize: 22, lineHeight: 28, color: colors.textStrong },
  headline: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 24, color: colors.text },
  body: { fontFamily: fonts.medium, fontSize: 16, lineHeight: 24, color: colors.text },
  callout: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 22, color: colors.text },
  subhead: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 20, color: colors.text },
  footnote: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: colors.textSecondary },
  caption: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 16, color: colors.textSecondary },
  overline: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 14, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.textSecondary },
  // editoryal giriş: bölüm başlığının üstündeki italik serif satır (altın tonlu metin, 5.6:1)
  kicker: { fontFamily: fonts.serifItalic, fontSize: 15, lineHeight: 20, color: colors.accentText },
  // editoryal: blog gövdesi ve alıntı
  article: { fontFamily: fonts.regular, fontSize: 17, lineHeight: 28, color: colors.textEspresso },
  quote: { fontFamily: fonts.serifItalic, fontSize: 21, lineHeight: 30, color: colors.textStrong },
  number: { fontFamily: fonts.serif, fontVariant: ['lining-nums'], fontSize: 28, lineHeight: 32, color: colors.textStrong },
};

// 4pt ızgara
export const space = { xxs: 4, xs: 8, sm: 12, md: 16, lg: 20, xl: 24, xxl: 32, xxxl: 40, huge: 56 };

// Ekran kenar boşluğu ve bölümler arası mesafe
export const layout = { gutter: 20, section: 32, maxWidth: 640, tabBarHeight: 64, hit: 44 };

// Radius ölçeği: küçük öğeler küçük, büyük yüzeyler büyük — başka değer kullanılmaz
// Soft Geometry: büyük yüzeyler belirgin yuvarlak, küçük öğeler orantılı.
export const radius = { xs: 6, sm: 10, md: 16, lg: 22, xl: 28, pill: 999 };

// Derinlik: liste ve metin yüzeylerinde gölge yok. İki seviye:
//  soft  → fotoğraflı kartlar, Huzur Kartı, foto üstünde yüzen düğmeler (sıcak, düşük opaklık)
//  float → sheet, toast, kutlama kartı
// boxShadow RN 0.76+ (yeni mimari) ve web'de aynı sonucu verir.
export const elevation = {
  none: {},
  soft: { boxShadow: '0px 12px 28px -12px rgba(59,43,32,0.26)' },
  // liste kartı: neredeyse görünmez, kâğıt üstü kâğıt hissi
  card: { boxShadow: '0px 1px 0px rgba(59,43,32,0.04), 0px 10px 24px -18px rgba(59,43,32,0.28)' },
  float: {
    shadowColor: '#193B24',
    shadowOpacity: 0.08,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
};
// eski ad (geriye uyum) — artık gölge üretmez, sadece yüzen öğelerde kullanılmalı
export const shadow = { soft: {}, card: elevation.float, gold: {} };

export const motion = { fast: 140, base: 220, slow: 360 };

// Fotoğraf oranları (en / boy): tutarlı görsel ritim için yalnızca bunlar kullanılır
export const ratio = { banner: 1.3, portrait: 0.75, landscape: 4 / 3, wide: 16 / 9, square: 1 };

export const TAB_BAR_HEIGHT = 64;
