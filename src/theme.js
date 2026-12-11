// Serenity Cafe tasarım sistemi — Luxury Dark · Editorial · Immersive · hafif Glassmorphism
// Palet "Bold Coffee": gece ormanı zemin (#17221B), tonlu yüzeyler (#27372D), taze yeşil eylem (#93CB70),
// sıcak sarı ödül (#FFCB51), pudra pembe duygusal vurgu (#E9ACA9).
// Kurallar: tonlu yüzeylerle derinlik (çizgi yerine ton farkı), yumuşak gölge + ortam ışıltısı,
// başlıklar Playfair (editoryal serif), gövde Manrope; kartlar 20–28, düğmeler kapsül.
// Kontrast oranları yorumlarda (WCAG AA: normal metin ≥ 4.5, büyük metin ≥ 3) — #17221B zemine göre.

import { Appearance } from 'react-native';
import { getPref } from './lib/prefs';

// Marka paleti
export const brand = {
  green: '#93CB70', // Fresh Green — eylem
  forest: '#17221B', // Night Forest — zemin
  sage: '#8FAE80', // Sage — süs, ikincil ikon
  gold: '#FFCB51', // Sun Gold — ödül
  cream: '#F7F3EA', // Warm Cream — koyu yüzeyde metin
  white: '#FFFFFF',
  olive: '#27372D', // Deep Olive — tonlu yüzey
  border: 'rgba(247,243,234,0.10)',
  blush: '#E9ACA9', // Blush — duygusal vurgu (fal, sevgi, kutlama)
};

// Kahve tonları (ikincil sıcaklık)
export const coffee = {
  espresso: '#1E1814',
  mocha: '#E9ACA9', // geriye uyum: "kahve" tonlu ikon artık blush
  caramel: '#E8A75A',
  latte: '#2A3A30',
  crema: '#33463A',
};

// Tema seçimi: Ayarlar › Görünüm (system | light | dark). "system" → telefonun teması.
// Açılışta bir kez belirlenir; değişince uygulama yeniden yüklenir (bkz. lib/prefs).
const themePref = getPref('theme');
/** Etkin şema: 'dark' | 'light' */
export const SCHEME = themePref === 'system' ? (Appearance.getColorScheme() === 'light' ? 'light' : 'dark') : themePref;
export const isDark = SCHEME === 'dark';
export const THEME_PREF = themePref;

// Semantik tokenlar — KOYU tema. Bileşenler yalnız semantik adları kullanır.
const darkColors = {
  ...brand,
  ...coffee,

  // zeminler (tonal surfaces: zemin → yüzey → yükseltilmiş yüzey)
  bg: '#17221B',
  surface: '#1F2D24', // kart / liste
  surfaceRaised: '#27372D', // seçili / yükseltilmiş
  surfaceMuted: '#243329', // gömülü alanlar: arama, segment, input
  surfaceInverse: '#0F1712', // en koyu vurgu yüzeyi (Huzur Kartı, oyun alanı)
  surfaceOat: '#1C2921', // editoryal bant
  glass: 'rgba(39,55,45,0.62)', // buzlu cam (BlurView üstü)
  glassBorder: 'rgba(247,243,234,0.12)',

  // metin
  text: '#E8E6DD', // 13.1:1
  textStrong: '#F7F3EA', // 14.6:1
  textSecondary: '#A9B7A6', // 7.6:1
  textTertiary: '#7D8F7B', // yalnız ikon / büyük metin — 4.4:1
  textOnInverse: '#F7F3EA',
  textOnInverseSecondary: '#B5C2B1',
  textOnPrimary: '#17221B', // yeşil düğme üstünde — 9.6:1
  textEspresso: '#E8E6DD', // editoryal gövde (blog)

  textOnPhoto: '#F7F3EA',
  textOnPhotoSecondary: '#E9E0CF',

  // vurgu
  primary: '#93CB70', // 9.6:1
  primarySoft: 'rgba(147,203,112,0.14)',
  accent: '#FFCB51', // ödül dolgusu
  accentSoft: 'rgba(255,203,81,0.13)',
  accentText: '#FFCB51', // 11.4:1
  accentOnInverse: '#FFCB51',

  // çizgiler (az kullanılır: derinlik tonla verilir)
  hairline: 'rgba(247,243,234,0.08)',
  hairlineStrong: 'rgba(247,243,234,0.16)',
  hairlineInverse: 'rgba(247,243,234,0.12)',
  gilt: 'rgba(255,203,81,0.5)',
  giltSoft: 'rgba(255,203,81,0.18)',
  veil: 'rgba(23,34,27,0.92)',

  // durum
  danger: '#F2897B', // 6.9:1
  dangerSoft: 'rgba(242,137,123,0.14)',
  success: '#93CB70',
  overlay: 'rgba(5,10,7,0.62)',
  scrim: ['rgba(10,15,12,0)', 'rgba(10,15,12,0.3)', 'rgba(10,15,12,0.76)', 'rgba(10,15,12,0.92)'],
  scrimTop: 'rgba(10,15,12,0.42)',

  // ikon çipi tonları
  tintGreenBg: 'rgba(147,203,112,0.14)',
  tintGoldBg: 'rgba(255,203,81,0.13)',
  tintCoffeeBg: 'rgba(233,172,169,0.14)',
  tintSageBg: 'rgba(247,243,234,0.07)',
  tintSage: '#C9D8C2',

  // tema bağımlı yardımcılar
  textOnAccent: '#17221B', // altın dolgu üstünde
  bar: 'rgba(23,34,27,0.78)', // yüzen sekme çubuğu / cam başlık zemini (BlurView üstü)
  blurTint: 'dark',
  statusBar: 'light', // varsayılan durum çubuğu simgeleri
  keyboard: 'dark',

  // eski adlar (geriye uyum)
  goldLight: '#FFDB85',
  goldSoft: 'rgba(255,203,81,0.13)',
  sageSoft: 'rgba(247,243,234,0.07)',
  greenSoft: 'rgba(147,203,112,0.14)',
  forestDeep: '#0F1712',
  muted: '#A9B7A6',
  mutedLight: '#7D8F7B',
};

// Semantik tokenlar — AÇIK tema ("Light Luxury"): sıcak krem zemin, beyaz kartlar, derin orman
// yeşili eylem (#3A7428, kremde 5.1:1), altın ödül dolgusu; kimlik yüzeyleri (Huzur Kartı, fal)
// koyu kalır: açık zeminde güçlü kontrast ve lüks his.
const lightColors = {
  ...darkColors,
  blush: '#C0716C',
  mocha: '#B4605B',
  latte: '#EFE6D5',
  crema: '#F3EADB',

  bg: '#F6F2E9',
  surface: '#FFFFFF',
  surfaceRaised: '#FBF8F2',
  surfaceMuted: '#EFE9DD',
  surfaceInverse: '#17221B',
  surfaceOat: '#EFE8DA',
  glass: 'rgba(255,255,255,0.72)',
  glassBorder: 'rgba(23,34,27,0.08)',

  text: '#27372D', // 11.6:1
  textStrong: '#17221B', // 14.9:1
  textSecondary: '#5E6B5F', // 5.4:1
  textTertiary: '#8A968A',
  textOnInverse: '#F7F3EA',
  textOnInverseSecondary: '#B5C2B1',
  textOnPrimary: '#FFFFFF', // derin yeşilde 5.7:1
  textEspresso: '#3B2B20',

  primary: '#3A7428', // 5.1:1
  primarySoft: 'rgba(58,116,40,0.10)',
  accent: '#FFCB51',
  accentSoft: 'rgba(255,203,81,0.22)',
  accentText: '#8A5A00', // 5.4:1
  accentOnInverse: '#FFCB51',

  hairline: 'rgba(23,34,27,0.08)',
  hairlineStrong: 'rgba(23,34,27,0.14)',
  hairlineInverse: 'rgba(247,243,234,0.12)',
  gilt: 'rgba(176,128,24,0.45)',
  giltSoft: 'rgba(176,128,24,0.18)',
  veil: 'rgba(246,242,233,0.94)',

  danger: '#B4412F', // 5.6:1
  dangerSoft: 'rgba(180,65,47,0.10)',
  success: '#3A7428',
  overlay: 'rgba(15,23,18,0.45)',

  tintGreenBg: 'rgba(58,116,40,0.10)',
  tintGoldBg: 'rgba(255,203,81,0.24)',
  tintCoffeeBg: 'rgba(192,113,108,0.13)',
  tintSageBg: 'rgba(23,34,27,0.05)',
  tintSage: '#4C6A43',

  textOnAccent: '#17221B',
  bar: 'rgba(255,255,255,0.82)',
  blurTint: 'light',
  statusBar: 'dark',
  keyboard: 'light',

  goldSoft: 'rgba(255,203,81,0.22)',
  sageSoft: 'rgba(23,34,27,0.05)',
  greenSoft: 'rgba(58,116,40,0.10)',
  muted: '#5E6B5F',
  mutedLight: '#8A968A',
};

export const colors = isDark ? darkColors : lightColors;

/** Zemin rengine göre durum çubuğu simgeleri: koyu zemin → 'light', açık zemin → 'dark'. */
export function statusBarFor(bg) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(bg || ''));
  if (!m) return colors.statusBar;
  const n = parseInt(m[1], 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.6 ? 'dark' : 'light';
}

// Gradyanlar (expo-linear-gradient): yalnız kimlik yüzeylerinde (profil kartı, Huzur Kartı, davet bandı).
const darkGradients = {
  forest: ['#2E4535', '#1F2F25', '#141D17'], // tonlu yeşil kimlik yüzeyi
  espresso: ['#3A2C24', '#251C17', '#17120F'],
  gold: ['#FFE19A', '#FFCB51', '#E5A93A'],
  latte: ['#24352A', '#1D2B22'], // açık tonlu kart
  mystic: ['#2B3F33', '#18241C', '#2A1F22'], // fal: orman gecesi → pudra gölgesi
  glow: ['rgba(147,203,112,0.22)', 'rgba(147,203,112,0)'], // ortam ışıltısı
  blush: ['#F3C3BF', '#E9ACA9', '#C98A87'],
};
const lightGradients = {
  ...darkGradients,
  latte: ['#FFFFFF', '#F4EEE2'], // açık tonlu kart
  glow: ['rgba(58,116,40,0.14)', 'rgba(58,116,40,0)'],
};
export const gradients = isDark ? darkGradients : lightGradients;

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
  title: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 26, letterSpacing: -0.2, color: colors.textStrong },
  headline: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 24, color: colors.text },
  body: { fontFamily: fonts.medium, fontSize: 16, lineHeight: 24, color: colors.text },
  callout: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 22, color: colors.text },
  subhead: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 20, color: colors.text },
  footnote: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: colors.textSecondary },
  caption: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 16, color: colors.textSecondary },
  overline: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 14, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.textSecondary },
  // editoryal giriş: bölüm başlığının üstündeki italik serif satır (altın tonlu metin, 5.6:1)
  kicker: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18, letterSpacing: 0.2, color: colors.accentText },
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
export const radius = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, pill: 999 };

// Derinlik: liste ve metin yüzeylerinde gölge yok. İki seviye:
//  soft  → fotoğraflı kartlar, Huzur Kartı, foto üstünde yüzen düğmeler (sıcak, düşük opaklık)
//  float → sheet, toast, kutlama kartı
// boxShadow RN 0.76+ (yeni mimari) ve web'de aynı sonucu verir.
export const elevation = {
  none: {},
  soft: { boxShadow: isDark ? '0px 18px 36px -14px rgba(0,0,0,0.55)' : '0px 18px 36px -16px rgba(23,34,27,0.28)' },
  // liste kartı: ton farkı + çok hafif gölge
  card: { boxShadow: isDark ? '0px 12px 28px -20px rgba(0,0,0,0.6)' : '0px 10px 24px -18px rgba(23,34,27,0.30)' },
  // ortam ışıltısı: yeşil eylem öğeleri için
  glow: { boxShadow: isDark ? '0px 10px 30px -8px rgba(147,203,112,0.45)' : '0px 10px 26px -10px rgba(58,116,40,0.45)' },
  float: {
    shadowColor: '#000000',
    shadowOpacity: isDark ? 0.35 : 0.14,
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
