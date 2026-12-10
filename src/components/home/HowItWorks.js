// "Huzur Kartı Nasıl Çalışır?" (Koordinat components/home/HowItWorksCard.js uyarlaması).
// Krem panel: üst başlık + iki renkli başlık + alt metin; altında oklarla bağlı, eşit genişlikte
// numaralı adım kartları (illüstrasyon, başlık, açıklama). İçerik panelden gelir
// (app_settings 'home.how_it_works'); panel görseli yoksa assets/how-it-works sırayla kullanılır.
// {damga} → kart hedefi, {bedava} → ödül adedi, {damga+1} → kaçıncı ürün bedava;
// {urun…} → panelde seçilen ödül ürünü (src/lib/loyaltyItem.js).
import { memo } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { fillItem, getLoyaltyItem, useLoyaltyItem } from '../../lib/loyaltyItem';
import { colors, fonts, radius, space } from '../../theme';
import { Icon } from '../ui';

const ART = [
  require('../../../assets/how-it-works/step-1.webp'),
  require('../../../assets/how-it-works/step-2.webp'),
  require('../../../assets/how-it-works/step-3.webp'),
];
const ART_RATIO = 270 / 218;
const ARROW_GAP = 14;
const FONT_SCALE = 1.15;

export const DEFAULT_HOW_IT_WORKS = {
  eyebrow: 'Kolay ve keyifli',
  title: 'Huzur Kartı Nasıl Çalışır?',
  subtitle: 'Daha fazla {urun}, daha fazla ödül. Sadece 3 adımda hemen başla.',
  steps: [
    { title: 'Kasadaki QR kodu okut', text: 'Ödemeden önce kasadaki QR kodu uygulamayla okut, yaprağını al.' },
    { title: 'Her {urun.loc} bir yaprak kazan', text: 'Her alışverişte yaprak biriktir, seviyeni yükselt.' },
    { title: '{damga} yaprak, {bedava} {urun} bedava!', text: '{damga} yaprak biriktirdiğinde {bedava} {urun.poss2} bizden.' },
  ],
};

/** {damga} / {damga+1} / {bedava} ve {urun…} yer tutucularını sadakat ayarıyla doldurur. */
export function withStampGoal(text, goal, free, item = getLoyaltyItem()) {
  if (typeof text !== 'string' || !text) return text;
  const g = Number.isFinite(goal) && goal > 0 ? goal : 8;
  const f = Number.isFinite(free) && free > 0 ? free : 1;
  return fillItem(text, item)
    .replace(/\{damga\s*\+\s*1\}/gi, String(g + 1))
    .replace(/\{damga\}/gi, String(g))
    .replace(/\{bedava\}/gi, String(f));
}

const trUpper = (s) => s.replace(/i/g, 'İ').replace(/ı/g, 'I').toUpperCase();
// Başlığın "Nasıl Çalışır?" kısmı vurgulu; kalıp yoksa tamamı tek renk.
function splitTitle(title) {
  const i = title.search(/nasıl\s+çalışır/i);
  return i > 0 ? [title.slice(0, i), title.slice(i)] : [title, ''];
}

function HowItWorks({ config, stampGoal, freePerCard, width, style }) {
  const src = config && typeof config === 'object' ? config : DEFAULT_HOW_IT_WORKS;
  const item = useLoyaltyItem();
  const goal = (s) => withStampGoal(s, stampGoal, freePerCard, item);
  const eyebrow = src.eyebrow ?? DEFAULT_HOW_IT_WORKS.eyebrow;
  const subtitle = src.subtitle ?? DEFAULT_HOW_IT_WORKS.subtitle;
  const [lead, accent] = splitTitle(goal(src.title || DEFAULT_HOW_IT_WORKS.title));
  const steps = (Array.isArray(src.steps) && src.steps.length ? src.steps : DEFAULT_HOW_IT_WORKS.steps)
    .map((s) => (typeof s === 'string' ? { title: s, text: '' } : s || {}))
    .filter((s) => s.title || s.text)
    .slice(0, 4);
  if (!steps.length) return null;
  // Görsel genişliği açık verilir (yüzde genişlik expo-image'da güvenilir değil).
  const cardW = (width - space.sm * 2 - ARROW_GAP * (steps.length - 1)) / steps.length;
  const artW = Math.max(40, Math.floor(cardW - 12));

  return (
    <View
      style={[styles.panel, style]}
      accessible
      accessibilityLabel={`${lead}${accent}. ${goal(subtitle) || ''} ${steps.map((s, i) => `${i + 1}. ${goal(s.title)}. ${goal(s.text) || ''}`).join(' ')}`}
    >
      <View style={{ paddingHorizontal: space.xxs }}>
        {eyebrow ? <Text maxFontSizeMultiplier={FONT_SCALE} style={styles.eyebrow}>{trUpper(goal(eyebrow))}</Text> : null}
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={FONT_SCALE} style={styles.title}>
          {lead}
          {accent ? <Text style={{ color: colors.accentText }}>{accent}</Text> : null}
        </Text>
        {subtitle ? <Text maxFontSizeMultiplier={FONT_SCALE} style={styles.subtitle}>{goal(subtitle)}</Text> : null}
      </View>

      <View style={{ flexDirection: 'row', marginTop: space.md }}>
        {steps.map((step, i) => {
          const last = i === steps.length - 1;
          const badge = BADGES[i % BADGES.length];
          const img = typeof step.image === 'string' && /^https:\/\//.test(step.image) ? { uri: step.image } : ART[i % ART.length];
          return (
            <View key={i} style={{ flex: 1, marginRight: last ? 0 : ARROW_GAP }}>
              <View style={styles.card}>
                <Image source={img} resizeMode="contain" accessibilityIgnoresInvertColors style={{ width: artW, height: Math.round(artW / ART_RATIO), marginTop: space.xxs }} />
                <View style={[styles.badge, { backgroundColor: badge.bg }]}>
                  <Text allowFontScaling={false} style={[styles.badgeText, { color: badge.fg }]}>{i + 1}</Text>
                </View>
                <Text maxFontSizeMultiplier={FONT_SCALE} style={styles.stepTitle}>{goal(step.title)}</Text>
                {step.text ? <Text maxFontSizeMultiplier={FONT_SCALE} style={styles.stepText}>{goal(step.text)}</Text> : null}
              </View>
              {!last ? (
                <View pointerEvents="none" style={styles.arrow}>
                  <Icon name="chevron-right" size={12} color={colors.textTertiary} strokeWidth={2.2} />
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
    </View>
  );
}

export default memo(HowItWorks);

const BADGES = [
  { bg: colors.goldSoft, fg: colors.accentText },
  { bg: colors.forest, fg: colors.white },
  { bg: colors.accent, fg: colors.white },
];

const styles = StyleSheet.create({
  panel: { backgroundColor: '#FCFAF4', borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline, paddingHorizontal: space.sm, paddingTop: space.lg, paddingBottom: space.sm },
  eyebrow: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 14, letterSpacing: 2, color: colors.accentText },
  title: { marginTop: space.xxs, fontFamily: fonts.serif, fontSize: 23, lineHeight: 30, letterSpacing: -0.4, color: colors.textStrong },
  subtitle: { marginTop: 2, fontFamily: fonts.medium, fontSize: 13, lineHeight: 18, color: colors.textSecondary },
  card: { flex: 1, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.hairline, paddingHorizontal: 6, paddingTop: 6, paddingBottom: space.sm, alignItems: 'center' },
  badge: { position: 'absolute', top: 6, left: 6, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 14 },
  stepTitle: { marginTop: space.xxs, textAlign: 'center', fontFamily: fonts.bold, fontSize: 12, lineHeight: 15, letterSpacing: -0.2, color: colors.textStrong },
  stepText: { marginTop: space.xxs, textAlign: 'center', fontFamily: fonts.medium, fontSize: 11, lineHeight: 14, color: colors.textSecondary },
  arrow: { position: 'absolute', right: -ARROW_GAP, width: ARROW_GAP, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
});
