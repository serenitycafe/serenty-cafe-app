// =============================================================================
// SmartHomeSection — anasayfada "Akıllı Modüller"in kartları (Koordinat
// components/home/SmartHomeSection.js karşılığı, Serenity tasarım diliyle)
// =============================================================================
// Veri: lib/smartModules useSmartHome → home_smart_feed (TEK RPC, odaklanınca tazelenir). İki parça, her biri YALNIZ panelde
// ilgili modül açıksa ve sunucu bir şey döndürdüyse çizilir:
//   1) Hava fırsatları (smart.weather) — "Şimdi aktif · Yağmurlu · 12°C" + ödül + bitiş saati
//   2) Seni özledik    (smart.churn)   — kayıp kampanyası hediyesi hatırlatması
// Hepsi kapalıyken bileşen null döner → anasayfa yüksekliği hiç değişmez.
// -----------------------------------------------------------------------------
import { memo, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import CloudRain from 'lucide-react-native/icons/cloud-rain';
import CloudSnow from 'lucide-react-native/icons/cloud-snow';
import CloudLightning from 'lucide-react-native/icons/cloud-lightning';
import Cloud from 'lucide-react-native/icons/cloud';
import ThermometerSnowflake from 'lucide-react-native/icons/thermometer-snowflake';
import Sun from 'lucide-react-native/icons/sun';
import Zap from 'lucide-react-native/icons/zap';
import { colors, elevation, fonts, radius, space } from '../theme';
import { Icon, PressableScale } from './ui';
import { useSmartHome } from '../lib/smartModules';
import { fillItem, useLoyaltyItem } from '../lib/loyaltyItem';
import { LOCALE, t, tp, upper } from '../i18n';

const WEATHER_ICON = { rain: CloudRain, snow: CloudSnow, storm: CloudLightning, cold: ThermometerSnowflake, hot: Sun, clear: Sun, cloudy: Cloud, any: Zap };
const WEATHER_LABEL = { rain: t('Yağmurlu'), snow: t('Karlı'), storm: t('Fırtınalı'), cold: t('Soğuk'), hot: t('Sıcak'), clear: t('Güneşli'), cloudy: t('Bulutlu') };

function hhmm(iso) {
  try {
    return new Date(iso).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' });
  } catch {
    return '';
  }
}

function rewardText(r, item) {
  if (!r) return '';
  const parts = [];
  const leaves = tp(r.bonus_stamps, 'yaprak', 'leaf', 'leaves');
  if (r.bonus_stamps > 0) parts.push(r.min_coffees > 1 ? t('{n} {loc} +{bonus} {leaves} bizden', { n: r.min_coffees, loc: item.loc, items: item.plural, bonus: r.bonus_stamps, leaves }) : t('Her okutmada +{bonus} {leaves}', { bonus: r.bonus_stamps, leaves }));
  const freeItems = r.free_coffees === 1 ? item.name : item.plural;
  if (r.free_coffees > 0) parts.push(r.min_coffees > 1 ? t('{n} {name} alana {free} {name} bizden', { n: r.min_coffees, name: item.name, items: item.plural, free: r.free_coffees, freeItems }) : t('Okutana {free} ücretsiz {name}', { free: r.free_coffees, name: item.name, freeItems }));
  if (r.discount_percent > 0) parts.push(r.discount_label ? t('{label} %{p} indirim', { label: r.discount_label, p: r.discount_percent }) : t('%{p} indirim', { p: r.discount_percent }));
  return parts.join(' · ');
}

// Ekranda fırsat varken 30 sn'de bir yeniden çiz: biten fırsat kaybolsun.
function useNow(active) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

const WeatherDeal = memo(function WeatherDeal({ deal }) {
  const cond = deal?.weather?.condition;
  const Glyph = WEATHER_ICON[cond] || WEATHER_ICON.any;
  const until = deal.ends_at ? t("{time}'e kadar", { time: hhmm(deal.ends_at) }) : '';
  const weatherLine = [cond && WEATHER_LABEL[cond], typeof deal?.weather?.temp === 'number' ? `${Math.round(deal.weather.temp)}°C` : null].filter(Boolean).join(' · ');
  const item = useLoyaltyItem();
  const reward = rewardText(deal.reward, item);
  const title = fillItem(deal.title, item);
  const subtitle = fillItem(deal.subtitle, item);
  return (
    <PressableScale
      onPress={() => router.push('/scan')}
      scaleTo={0.985}
      accessibilityLabel={`${t('Şimdi aktif hava fırsatı.')} ${title}. ${reward}. ${until}`}
      accessibilityHint={t('QR okutma ekranını açar')}
      style={[styles.card, styles.deal, elevation.soft]}
    >
      <View style={styles.row}>
        <View style={[styles.bubble, { backgroundColor: colors.accentSoft }]}>
          <Glyph size={22} color={colors.accentText} strokeWidth={1.9} />
        </View>
        <View style={styles.flex}>
          <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={styles.over}>
            {`${t('ŞİMDİ AKTİF')}${weatherLine ? ` · ${upper(weatherLine)}` : ''}`}
          </Text>
          <Text maxFontSizeMultiplier={1.3} numberOfLines={2} style={styles.title}>{title}</Text>
        </View>
      </View>
      {subtitle ? <Text maxFontSizeMultiplier={1.3} style={styles.sub}>{subtitle}</Text> : null}
      <View style={styles.foot}>
        <Text maxFontSizeMultiplier={1.3} numberOfLines={2} style={styles.reward}>{reward || t('Kasada QR okut')}</Text>
        {until ? (
          <View style={styles.pill}>
            <Text maxFontSizeMultiplier={1.3} style={styles.pillText}>{until}</Text>
          </View>
        ) : null}
      </View>
    </PressableScale>
  );
});

function welcomeRewardText(w, item) {
  switch (w?.reward_type) {
    case 'stamps':
      return tp(w.reward_amount, 'Kartına {n} hediye yaprak eklendi', '{n} bonus leaf added to your card', '{n} bonus leaves added to your card');
    case 'free_coffee':
      return t('{n} ücretsiz {name} hesabında', { n: w.reward_amount, name: item.name, items: Number(w.reward_amount) === 1 ? item.name : item.plural });
    case 'discount':
      return t('Sana özel %{n} indirim kuponu tanımlandı', { n: w.reward_amount });
    default:
      return '';
  }
}

const WelcomeBack = memo(function WelcomeBack({ data }) {
  const item = useLoyaltyItem();
  const reward = welcomeRewardText(data, item);
  const until = data.expires_at
    ? t('{date} tarihine kadar geçerli', { date: new Date(data.expires_at).toLocaleDateString(LOCALE, { day: 'numeric', month: 'long' }) })
    : '';
  const href = data.reward_type === 'discount' ? '/rewards' : '/scan';
  return (
    <PressableScale
      onPress={() => router.push(href)}
      scaleTo={0.985}
      accessibilityLabel={`${t('Seni özledik!')} ${reward}. ${until}`}
      accessibilityHint={data.reward_type === 'discount' ? t('Kuponlarını açar') : t('QR okutma ekranını açar')}
      style={[styles.card, styles.welcome, elevation.soft]}
    >
      <View style={styles.row}>
        <View style={[styles.bubble, { backgroundColor: colors.accent }]}>
          <Icon name="heart" size={20} color={colors.forest} strokeWidth={2} />
        </View>
        <View style={styles.flex}>
          <Text maxFontSizeMultiplier={1.3} style={[styles.title, { color: colors.cream }]}>{t('Seni özledik!')}</Text>
          <Text maxFontSizeMultiplier={1.3} style={[styles.sub, { color: colors.textOnInverseSecondary, marginTop: 2 }]}>
            {reward || t('Bir {name} molası iyi gelir {emoji}', { name: item.name, emoji: item.emoji })}
          </Text>
          {until ? <Text maxFontSizeMultiplier={1.3} style={[styles.over, { color: colors.accentOnInverse, marginTop: space.xxs }]}>{until}</Text> : null}
        </View>
        <Icon name="chevron-right" size={20} color={colors.accentOnInverse} />
      </View>
    </PressableScale>
  );
});

/** Anasayfaya tek satırla eklenir: <SmartHomeSection style={…} /> — akışı kendisi çeker. */
const SmartHomeSection = memo(function SmartHomeSection({ style }) {
  const { feed } = useSmartHome();
  const deals = feed?.weather?.deals;
  const now = useNow(!!deals?.length);
  const liveDeals = useMemo(() => (deals || []).filter((d) => !d.ends_at || new Date(d.ends_at).getTime() > now), [deals, now]);
  const welcome = feed?.welcome_back || null;
  if (!liveDeals.length && !welcome) return null;
  return (
    <View style={[styles.wrap, style]}>
      {liveDeals.map((d) => (
        <WeatherDeal key={d.id} deal={d} />
      ))}
      {welcome ? <WelcomeBack data={welcome} /> : null}
    </View>
  );
});

export default SmartHomeSection;

const styles = StyleSheet.create({
  wrap: { gap: space.sm },
  card: { borderRadius: radius.xl, padding: space.lg },
  deal: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.accent },
  welcome: { backgroundColor: colors.surfaceInverse },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  flex: { flex: 1 },
  bubble: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  over: { fontFamily: fonts.bold, fontSize: 10.5, letterSpacing: 1.2, color: colors.accentText },
  title: { fontFamily: fonts.serif, fontSize: 19, lineHeight: 24, color: colors.textStrong, marginTop: 2 },
  sub: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: colors.textSecondary, marginTop: space.xs },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.xs, marginTop: space.sm },
  reward: { flex: 1, fontFamily: fonts.bold, fontSize: 14, lineHeight: 19, color: colors.primary },
  pill: { paddingHorizontal: space.sm, paddingVertical: space.xxs, borderRadius: radius.pill, backgroundColor: colors.primarySoft },
  pillText: { fontFamily: fonts.bold, fontSize: 12, color: colors.primary },
});
