/**
 * Çok dil (tr · en). Kaynak dil Türkçe: anahtar, metnin Türkçesidir.
 *
 *   import { t } from '../i18n';
 *   t('Ödüllerim')                              → "Ödüllerim" | "My rewards"
 *   t('{n} ücretsiz {name} hazır', { n, name }) → yer tutucular {ad} biçiminde
 *   tp(n, '{n} yaprak', '{n} leaf', '{n} leaves') → İngilizcede tekil/çoğul ayrımı
 *
 * Dil açılışta bir kez belirlenir (prefs: system → cihaz dili İngilizce ise en, değilse tr) ve
 * oturum boyunca değişmez; Ayarlar'dan değişince uygulama yeniden yüklenir. Bu yüzden t()
 * modül düzeyindeki sabitlerde de güvenle kullanılabilir.
 * Çevirisi olmayan anahtar Türkçe kalır (eksik çeviri uygulamayı bozmaz).
 */
import { getPref } from '../lib/prefs';
import EN from './en';

function deviceLang() {
  try {
    const loc = Intl.DateTimeFormat().resolvedOptions().locale || '';
    return loc.toLowerCase().startsWith('en') ? 'en' : 'tr';
  } catch {
    return 'tr';
  }
}

const pref = getPref('lang');
/** Etkin dil: 'tr' | 'en' */
export const LANG = pref === 'system' ? deviceLang() : pref;
export const isEN = LANG === 'en';
/** Tarih / sayı biçimleri için BCP-47 yerel ayarı */
export const LOCALE = isEN ? 'en-GB' : 'tr-TR';

const fill = (s, vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? String(vars[k]) : m)) : s);

/** Çeviri: Türkçe kaynak metin → etkin dil. */
export function t(tr, vars) {
  const s = isEN ? (EN[tr] ?? tr) : tr;
  return fill(s, vars);
}

/**
 * Sayıya bağlı metin. Türkçede tek biçim (tr), İngilizcede tekil (one) / çoğul (other).
 * Örn. tp(n, '{n} kahve', '{n} coffee', '{n} coffees')
 */
export function tp(n, tr, one, other) {
  const s = isEN ? (Number(n) === 1 ? one : other) : tr;
  return fill(s, { n });
}

/** Küçük harf / büyük harf dönüşümü etkin dile göre (Türkçe i/İ kuralı). */
export const lower = (s) => String(s ?? '').toLocaleLowerCase(LOCALE);
export const upper = (s) => String(s ?? '').toLocaleUpperCase(LOCALE);
