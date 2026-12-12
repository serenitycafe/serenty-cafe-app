// Fal ekranlarının ortak parçaları (Koordinat app/fal/_components.js karşılığı, Serenity tasarım diliyle):
// tarot kartı (Rider–Waite–Smith görselleri), kart sırtı, dönen kart, ay evresi, Günün Kartı, niyet seçici,
// puan yıldızları, "falın hazırlanıyor" ekranı ve ana sayfa / oyunlar girişi (FalPromo).
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, Platform, Share, StyleSheet, Switch as RNSwitch, Text, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useKeepAwake } from 'expo-keep-awake';
import { VideoView, useVideoPlayer } from 'expo-video';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { colors, elevation, fonts, gradients, radius, space } from '../theme';
import { DEFAULT_PERSONA, FAL_COUNTDOWN_MS, FAL_THINK_MS, FAL_WAIT_MS, FOCUS_OPTIONS, useFalStatus } from '../lib/fal';
import { TAROT_RATIO, tarotImage } from '../lib/tarotDeck';
import { cardOfDay, moonPhase, useDailyRitual, useRitualStore, zodiacOf } from '../lib/dailyRitual';
import { toast } from '../lib/toast';
import { useApp } from '../state/AppState';
import { Button, Icon, Kicker, LaurelSprig, PressableScale, T, haptic } from './ui';
import { LOCALE, t, tp } from '../i18n';

const ND = Platform.OS !== 'web';

/* ------------------------------------------------------------------ kart */

/** Kart sırtı: mistik gradyan, altın çift çerçeve, ortada ay + yıldızlar. */
export function CardBack({ width = 96, style }) {
  const h = Math.round(width * TAROT_RATIO);
  const r = Math.max(8, width * 0.09);
  const emblem = Math.round(width * 0.44);
  return (
    <View style={[{ width, height: h, borderRadius: r, overflow: 'hidden' }, style]}>
      <LinearGradient colors={gradients.mystic} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={[styles.backFrame, { borderRadius: r - 3, margin: Math.max(4, width * 0.05) }]}>
        <View style={[styles.backFrameInner, { borderRadius: r - 5 }]}>
          <Svg width={emblem} height={emblem} viewBox="0 0 100 100">
            <Circle cx="50" cy="50" r="46" stroke={colors.accent} strokeOpacity={0.55} strokeWidth="1.5" fill="none" />
            <Circle cx="50" cy="50" r="38" stroke={colors.accent} strokeOpacity={0.25} strokeWidth="1" fill="none" />
            {/* hilal */}
            <Path d="M58 26a26 26 0 1 0 0 48a20 20 0 1 1 0-48z" fill={colors.accentOnInverse} fillOpacity={0.9} />
            {/* yıldızlar */}
            <Path d="M74 30l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill={colors.accentOnInverse} />
            <Path d="M70 62l1.4 3.4 3.4 1.4-3.4 1.4-1.4 3.4-1.4-3.4-3.4-1.4 3.4-1.4z" fill={colors.accentOnInverse} fillOpacity={0.7} />
          </Svg>
          <View style={[styles.backDot, { top: 6, left: 6 }]} />
          <View style={[styles.backDot, { top: 6, right: 6 }]} />
          <View style={[styles.backDot, { bottom: 6, left: 6 }]} />
          <View style={[styles.backDot, { bottom: 6, right: 6 }]} />
        </View>
      </View>
    </View>
  );
}

/** Kart yüzü: RWS görseli, krem paspartu + ince altın kenar. */
export function CardFace({ card, width = 96, style }) {
  const h = Math.round(width * TAROT_RATIO);
  const r = Math.max(8, width * 0.09);
  const src = card ? tarotImage(card.key) : null;
  return (
    <View style={[styles.face, { width, height: h, borderRadius: r, padding: Math.max(2, width * 0.025) }, style]}>
      {src ? (
        <Image source={src} resizeMode="cover" style={{ flex: 1, width: '100%', borderRadius: r - 3 }} accessibilityIgnoresInvertColors />
      ) : (
        <View style={styles.faceFallback}>
          <Icon name={card?.icon || 'sparkles'} size={Math.round(width * 0.3)} color={colors.accentText} />
          <Text maxFontSizeMultiplier={1.1} numberOfLines={2} style={[styles.faceName, { fontSize: Math.max(11, width * 0.12) }]}>{card?.name}</Text>
        </View>
      )}
    </View>
  );
}

/** Tarot kartı: yüzü kapalı (sırt) ya da açık (görsel). */
export function TarotCard({ card, faceUp, width = 96, selected, style }) {
  return (
    <View style={[selected && styles.selected, { borderRadius: Math.max(8, width * 0.09) }, style]}>
      {faceUp && card ? <CardFace card={card} width={width} /> : <CardBack width={width} />}
    </View>
  );
}

/** Dönen kart: flipped=false sırt, true yüz. 3B dönüş (Y ekseni). */
export function FlipCard({ card, width = 120, flipped, style }) {
  const v = useRef(new Animated.Value(flipped ? 1 : 0)).current;
  useEffect(() => {
    Animated.spring(v, { toValue: flipped ? 1 : 0, useNativeDriver: ND, friction: 7, tension: 40 }).start();
  }, [flipped, v]);
  const h = Math.round(width * TAROT_RATIO);
  const back = { transform: [{ perspective: 900 }, { rotateY: v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) }] };
  const front = { transform: [{ perspective: 900 }, { rotateY: v.interpolate({ inputRange: [0, 1], outputRange: ['180deg', '360deg'] }) }] };
  return (
    <View style={[{ width, height: h }, style]}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.hideBack, back, { opacity: v.interpolate({ inputRange: [0, 0.5, 0.51, 1], outputRange: [1, 1, 0, 0] }) }]}>
        <CardBack width={width} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, styles.hideBack, front, { opacity: v.interpolate({ inputRange: [0, 0.49, 0.5, 1], outputRange: [0, 0, 1, 1] }) }]}>
        <CardFace card={card} width={width} />
      </Animated.View>
    </View>
  );
}

/* ------------------------------------------------------------------ ay */

/** Ay evresi simgesi: aydınlık kısım altın, karanlık kısım koyu. */
export function MoonGlyph({ size = 48, fraction = 0.25 }) {
  const r = 46;
  const c = 50;
  const k = Math.cos(2 * Math.PI * fraction); // 1 yeni ay, -1 dolunay
  const rx = Math.abs(k) * r;
  const waxing = fraction < 0.5;
  const crescent = k > 0;
  // dış yay (aydınlık taraf) + terminatör (elips)
  const outer = waxing ? `M${c},${c - r} A${r},${r} 0 0 1 ${c},${c + r}` : `M${c},${c - r} A${r},${r} 0 0 0 ${c},${c + r}`;
  const sweep = waxing ? (crescent ? 0 : 1) : crescent ? 1 : 0;
  const lit = `${outer} A${rx},${r} 0 0 ${sweep} ${c},${c - r} Z`;
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" aria-hidden>
      <Circle cx={c} cy={c} r={r} fill="#0F1712" stroke={colors.accent} strokeOpacity={0.35} strokeWidth="1.5" />
      <Path d={lit} fill={colors.accentOnInverse} />
    </Svg>
  );
}

/** Ay bugün + burç: küçük editoryal kart. */
export function MoonCard({ birthDate, style }) {
  const m = moonPhase();
  const sign = zodiacOf(birthDate);
  return (
    <View style={[styles.moon, style]} accessible accessibilityLabel={`${t('Ay bugün {name}, yüzde {pct} aydınlık.', { name: m.name, pct: Math.round(m.illumination * 100) })} ${m.tip}${sign ? ` ${t('Burcun {sign}.', { sign })}` : ''}`}>
      <View style={styles.moonGlyph}>
        <MoonGlyph size={54} fraction={m.fraction} />
      </View>
      <View style={{ flex: 1 }}>
        <View style={styles.moonHead}>
          <Text maxFontSizeMultiplier={1.3} style={styles.moonEyebrow}>{t('AY BUGÜN')}</Text>
          {sign ? (
            <View style={styles.sign}>
              <Icon name="sparkle" size={11} color={colors.accentText} strokeWidth={2} />
              <Text maxFontSizeMultiplier={1.3} style={styles.signText}>{sign}</Text>
            </View>
          ) : null}
        </View>
        <Text maxFontSizeMultiplier={1.3} style={styles.moonName}>
          {m.name} <Text style={styles.moonPct}>· {t('%{pct}', { pct: Math.round(m.illumination * 100) })}</Text>
        </Text>
        <T v="footnote" style={{ marginTop: 2 }}>{m.tip}</T>
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ günün kartı */

function Line({ icon, label, text }) {
  return (
    <View style={styles.line}>
      <View style={styles.lineIcon}>
        <Icon name={icon} size={15} color={colors.accentText} />
      </View>
      <View style={{ flex: 1 }}>
        <Text maxFontSizeMultiplier={1.3} style={styles.lineLabel}>{label}</Text>
        <T v="callout" style={{ color: colors.text, marginTop: 1 }}>{text}</T>
      </View>
    </View>
  );
}

/** Günün Kartı: her gün ücretsiz, dokununca dönen kart + aşk / iş / tavsiye + olumlama + seri. */
export function DailyCard({ userId, style }) {
  const ritual = useDailyRitual();
  const reveal = useRitualStore((s) => s.reveal);
  const setReminder = useRitualStore((s) => s.setReminder);
  const card = cardOfDay(userId);
  const open = ritual.revealedToday;
  const [busy, setBusy] = useState(false);

  const onReveal = () => {
    if (open) return;
    haptic('success');
    reveal();
    AccessibilityInfo.announceForAccessibility?.(t('Günün kartın: {name}. {meaning}.', { name: card.name, meaning: card.meaning }));
  };
  const toggleReminder = async (on) => {
    setBusy(true);
    const ok = await setReminder(on);
    setBusy(false);
    if (!ok) toast.info(t('Bildirim izni gerekli'), t('Hatırlatma için ayarlardan Serenity bildirimlerine izin ver.'));
    else if (on) toast.success(t('Hatırlatma kuruldu'), t('Her sabah 09:30’da günün kartını hatırlatacağız.'));
  };
  const share = () => {
    Share.share({ message: `${t('Günün kartım: {name} ✦', { name: card.name })}\n“${card.affirmation}”\n\nSerenity Cafe` }).catch(() => {});
  };

  return (
    <View style={[styles.daily, style]}>
      <LinearGradient pointerEvents="none" colors={gradients.latte} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View pointerEvents="none" style={styles.dailyOrb} />
      <View style={styles.dailyHead}>
        <View style={{ flex: 1 }}>
          <Kicker>{t('Günün Kartı')}</Kicker>
          <T v="title" accessibilityRole="header">{open ? card.name : t('Bugün seni ne bekliyor?')}</T>
        </View>
        {ritual.streak > 0 ? (
          <View style={styles.streak} accessible accessibilityLabel={tp(ritual.streak, '{n} gün üst üste', '{n} day in a row', '{n} days in a row')}>
            <Icon name="flame" size={14} color={colors.caramel} fill={colors.caramel} />
            <Text maxFontSizeMultiplier={1.3} style={styles.streakText}>{tp(ritual.streak, '{n} gün', '{n} day', '{n} days')}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.dailyBody}>
        <PressableScale onPress={onReveal} disabled={open} scaleTo={0.96} hapticKind={null} accessibilityLabel={open ? t('{name} kartı', { name: card.name }) : t('Günün kartını aç')} accessibilityHint={open ? undefined : t('Kartı çevirir')}>
          <FlipCard card={card} width={118} flipped={open} />
        </PressableScale>
        <View style={{ flex: 1, justifyContent: 'center' }}>
          {open ? (
            <>
              <Text maxFontSizeMultiplier={1.3} style={styles.cardNo}>{card.no} · {t('BÜYÜK ARKANA')}</Text>
              <T v="callout" style={{ color: colors.textStrong, fontFamily: fonts.semibold, marginTop: 4 }}>{capFirst(card.meaning)}</T>
              <View style={styles.affirm}>
                <Text maxFontSizeMultiplier={1.4} style={styles.affirmText}>“{card.affirmation}”</Text>
              </View>
            </>
          ) : (
            <>
              <T v="callout" style={{ color: colors.text }}>{t('Niyetini tut, nefes al ve kartına dokun.')}</T>
              <T v="footnote" style={{ marginTop: space.xxs }}>{t('Her gün ücretsiz · fal hakkından düşmez')}</T>
              <Button title={t('Kartımı aç')} icon="sparkles" small onPress={onReveal} style={{ marginTop: space.md, alignSelf: 'flex-start' }} />
            </>
          )}
        </View>
      </View>

      {open ? (
        <View style={styles.lines}>
          <Line icon="heart" label={t('AŞK')} text={card.love} />
          <Line icon="target" label={t('İŞ & PARA')} text={card.work} />
          <Line icon="sparkles" label={t('GÜNÜN TAVSİYESİ')} text={card.advice} />
          <View style={styles.dailyActions}>
            <Button title={t('Paylaş')} icon="share-2" variant="secondary" small onPress={share} style={{ flex: 1 }} />
            <Button title={t('3 kart aç')} icon="layers" small onPress={() => router.push('/fal/tarot')} style={{ flex: 1 }} />
          </View>
        </View>
      ) : null}

      {Platform.OS !== 'web' ? (
        <View style={styles.reminder}>
          <Icon name="bell" size={16} color={colors.textSecondary} />
          <T v="footnote" style={{ flex: 1 }}>{t('Her sabah 09:30’da hatırlat')}</T>
          <RNSwitch
            value={!!ritual.reminder}
            disabled={busy}
            onValueChange={toggleReminder}
            trackColor={{ true: colors.primary, false: colors.hairlineStrong }}
            thumbColor={colors.white}
            accessibilityLabel={t('Günün kartı için her sabah hatırlat')}
          />
        </View>
      ) : null}
    </View>
  );
}

const capFirst = (s) => (s ? s.charAt(0).toLocaleUpperCase(LOCALE) + s.slice(1) : s);

/* ------------------------------------------------------------------ niyet */

/** "Bugün neyi merak ediyorsun?" — fal yorumunun odağı (fal-analyze focus). */
export function FocusPicker({ style, dark }) {
  const focus = useRitualStore((s) => s.focus);
  const setFocus = useRitualStore((s) => s.setFocus);
  const load = useRitualStore((s) => s.load);
  useEffect(() => {
    load();
  }, [load]);
  return (
    <View style={[styles.focusRow, style]} accessibilityRole="radiogroup">
      {FOCUS_OPTIONS.map((o) => {
        const on = focus === o.key;
        return (
          <PressableScale
            key={o.key}
            onPress={() => setFocus(o.key)}
            hapticKind="select"
            scaleTo={0.95}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={o.label}
            style={[styles.focus, dark && styles.focusDark, on && (dark ? styles.focusOnDark : styles.focusOn)]}
          >
            <Icon name={o.icon} size={15} color={on ? (dark ? colors.forest : colors.cream) : dark ? colors.accentOnInverse : colors.accentText} fill={on && o.icon === 'heart' ? (dark ? colors.forest : colors.cream) : 'none'} />
            <Text maxFontSizeMultiplier={1.3} style={[styles.focusText, dark && { color: colors.cream }, on && { color: dark ? colors.forest : colors.cream }]}>{o.label}</Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

/* ------------------------------------------------------------------ diğer */

/** 1–5 arası puan (yıldız). */
export function Stars({ value = 3, size = 14, color = colors.accent }) {
  const n = Math.max(0, Math.min(5, Math.round(Number(value) || 0)));
  return (
    <View style={{ flexDirection: 'row', gap: 2 }} accessibilityLabel={t('5 üzerinden {n}', { n })}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Icon key={i} name="star" size={size} color={i <= n ? color : colors.hairlineStrong} fill={i <= n ? color : 'none'} strokeWidth={1.6} />
      ))}
    </View>
  );
}

// Bekleme ekranı: önce sırayla 3 düşünme yazısı, ardından geri sayım. "Falın hazır!" yalnız yorum gelince.
const THINKING = {
  coffee: [t('Fincanına bakılıyor…'), t('Fincanındaki semboller yorumlanıyor…'), t('Fal yorumun hazırlanıyor…')],
  tarot: [t('Kartların açılıyor…'), t('Kartlarındaki semboller yorumlanıyor…'), t('Fal yorumun hazırlanıyor…')],
};
const FAL_VIDEO = require('../../assets/video/fal-thinking.mp4');
const FAL_POSTER = require('../../assets/video/fal-thinking-poster.jpg');
const INK = 'rgba(16,11,8,';

const mmss = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Belirip kayan tek satır; etkin satırda nefes alan nokta, bitende onay. */
function ThinkingLine({ text, state }) {
  const enter = useRef(new Animated.Value(0)).current;
  const breathe = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(enter, { toValue: 1, duration: 520, easing: Easing.out(Easing.cubic), useNativeDriver: ND }).start();
  }, [enter]);
  useEffect(() => {
    if (state !== 'active') return undefined;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: ND }),
        Animated.timing(breathe, { toValue: 0, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: ND }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [state, breathe]);
  const done = state === 'done';
  return (
    <Animated.View
      style={[styles.thLine, { opacity: enter, transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }]}
    >
      <View style={[styles.thMark, done && styles.thMarkDone]}>
        {done ? (
          <Icon name="check" size={12} color={colors.espresso} strokeWidth={3} />
        ) : (
          <Animated.View style={[styles.thDot, { opacity: breathe.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }), transform: [{ scale: breathe.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1.15] }) }] }]} />
        )}
      </View>
      <T v="body" style={[styles.thText, done && styles.thTextDone]}>{text}</T>
    </Animated.View>
  );
}

/**
 * Yorum beklenirken tam ekran: döngülü falcı videosu + alt panelde önce 3 düşünme yazısı, sonra 5:37'den
 * geri sayım. readyAt: toplam sürenin bittiği an (ms); ready: yorum geldi ve süre doldu → "Falın hazır!".
 * Süre duvar saatine göre hesaplanır (arka plana atılsa da doğru); bekleme boyunca ekran kapanmaz.
 */
export function FalAnalyzing({ type = 'coffee', persona, readyAt, ready = false }) {
  useKeepAwake();
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const [videoReady, setVideoReady] = useState(false);
  const player = useVideoPlayer(FAL_VIDEO, (p) => {
    p.loop = true;
    p.muted = true;
    p.audioMixingMode = 'mixWithOthers';
    try {
      p.play();
    } catch {
      // oynatılamazsa poster kalır
    }
  });
  useEffect(() => {
    const sub = player.addListener('statusChange', ({ status }) => status === 'readyToPlay' && setVideoReady(true));
    return () => sub.remove();
  }, [player]);

  const [startedAt] = useState(() => (readyAt ? readyAt - FAL_WAIT_MS : Date.now()));
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    AccessibilityInfo.announceForAccessibility?.(t('Falın hazırlanıyor. Yaklaşık {n} dakika sürecek.', { n: Math.round(FAL_WAIT_MS / 60000) }));
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (ready) AccessibilityInfo.announceForAccessibility?.(t('Falın hazır!'));
  }, [ready]);

  const lines = THINKING[type] || THINKING.coffee;
  const elapsed = now - startedAt;
  const counting = ready || elapsed >= FAL_THINK_MS;
  const active = Math.min(lines.length - 1, Math.floor(elapsed / (FAL_THINK_MS / lines.length)));
  const end = readyAt || startedAt + FAL_WAIT_MS;
  const left = Math.min(FAL_COUNTDOWN_MS, Math.max(0, end - now));
  const frac = ready ? 1 : 1 - left / FAL_COUNTDOWN_MS;

  // Düşünme → geri sayım geçişi
  const swap = useRef(new Animated.Value(counting ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(swap, { toValue: counting ? 1 : 0, duration: 650, easing: Easing.inOut(Easing.cubic), useNativeDriver: ND }).start();
  }, [counting, swap]);
  const pop = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (ready) Animated.spring(pop, { toValue: 1, friction: 6, tension: 90, useNativeDriver: ND }).start();
  }, [ready, pop]);

  const name = persona?.name || DEFAULT_PERSONA.name;
  // Yatay/geniş ekranda (iPad yatay) dikey video kırpılınca baykuş kesiliyor: video tam görünür (contain),
  // kenarlar aynı karenin bulanık hâliyle dolar.
  const wide = winW > winH * 0.9;
  return (
    <View style={styles.anRoot}>
      <Image source={FAL_POSTER} style={StyleSheet.absoluteFill} resizeMode="cover" blurRadius={wide ? 24 : 0} />
      {wide ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: `${INK}0.35)` }]} /> : null}
      <VideoView
        player={player}
        style={[StyleSheet.absoluteFill, { opacity: videoReady ? 1 : 0 }]}
        contentFit={wide ? 'contain' : 'cover'}
        nativeControls={false}
        allowsPictureInPicture={false}
        pointerEvents="none"
      />
      <LinearGradient pointerEvents="none" colors={[`${INK}0.55)`, `${INK}0)`]} style={[styles.anTopShade, { height: insets.top + 90 }]} />
      <LinearGradient
        pointerEvents="none"
        colors={[`${INK}0)`, `${INK}0.72)`, `${INK}0.94)`]}
        locations={[0, 0.38, 1]}
        style={styles.anBottomShade}
      />

      <View style={[styles.anTop, { paddingTop: insets.top + space.sm }]} pointerEvents="none">
        <View style={styles.anChip}>
          <Icon name="sparkles" size={13} color={colors.accentOnInverse} strokeWidth={2} />
          <Text style={styles.anChipText}>{t('{name} bakıyor', { name })}</Text>
        </View>
      </View>

      <View style={[styles.anPanel, { paddingBottom: insets.bottom + space.xl }]} accessibilityLiveRegion="polite">
        <View style={styles.anSwapBox}>
          <Animated.View
            pointerEvents="none"
            style={[styles.anLayer, { opacity: swap.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }), transform: [{ translateY: swap.interpolate({ inputRange: [0, 1], outputRange: [0, -14] }) }] }]}
          >
            {lines.slice(0, active + 1).map((line, i) => (
              <ThinkingLine key={line} text={line} state={i < active ? 'done' : 'active'} />
            ))}
          </Animated.View>

          <Animated.View
            pointerEvents="none"
            style={[styles.anLayer, styles.anCountLayer, { opacity: swap, transform: [{ translateY: swap.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] }]}
          >
            <Text style={styles.anKicker}>{ready ? t('Falın hazır!') : t('Falın hazırlanıyor')}</Text>
            {ready ? (
              <Animated.View style={[styles.anReady, { opacity: pop, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }]}>
                <Icon name="check" size={34} color={colors.espresso} strokeWidth={3} />
              </Animated.View>
            ) : (
              <Text style={styles.anDigits} accessibilityLabel={t('Kalan süre {t}', { t: mmss(left) })}>
                {mmss(left)}
              </Text>
            )}
            <View style={styles.anBar}>
              <View style={[styles.anBarFill, { width: `${Math.max(2, Math.round(frac * 100))}%` }]} />
            </View>
          </Animated.View>
        </View>
        <T v="footnote" style={styles.anFoot}>
          {ready ? t('Falın açılıyor…') : t('Ekrandan ayrılma; falın hazır olunca kendiliğinden açılacak.')}
        </T>
      </View>
    </View>
  );
}

/**
 * Ana sayfa / Oyunlar girişi: günün kartı kancası + bugünkü hak. Fal kapalıysa (panel) ya da oturum yoksa
 * hiçbir şey çizmez.
 */
export function FalPromo({ style }) {
  const { user } = useApp();
  const { data } = useFalStatus();
  const ritual = useDailyRitual();
  if (!user?.id || !data || data.enabled === false) return null;
  const persona = { ...DEFAULT_PERSONA, ...(data.persona || {}) };
  const free = Number(data.free_left) || 0;
  const credits = Number(data.credits) || 0;
  const rights = free > 0 ? tp(free, '{n} ücretsiz fal hakkın var', 'You have {n} free reading', 'You have {n} free readings') : credits > 0 ? tp(credits, '{n} fal kredin var', 'You have {n} fortune credit', 'You have {n} fortune credits') : t('Fal hakkın yarın yenilenir');
  const fresh = !ritual.revealedToday;
  const title = fresh ? t('Günün kartın seni bekliyor') : t('{name} falına baksın', { name: persona.name });
  const sub = fresh ? t('Ücretsiz aç · {rights}', { rights }) : `${ritual.streak > 0 ? `${tp(ritual.streak, '{n} gündür buradasın', '{n} day with us', '{n} days with us')} · ` : ''}${t('Kahve falı · Tarot')}`;
  return (
    <PressableScale onPress={() => router.push('/fal')} scaleTo={0.98} containerStyle={style} style={[styles.promo, elevation.soft]} accessibilityLabel={`${persona.title}. ${title}. ${sub}.`} accessibilityHint={t('Fal ekranını açar')}>
      <LinearGradient colors={gradients.mystic} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <Stars3 />
      <View style={{ transform: [{ rotate: '-8deg' }] }}>
        <CardBack width={44} />
      </View>
      <View style={{ flex: 1 }}>
        <T v="overline" numberOfLines={1} style={{ color: colors.accentOnInverse }}>{persona.title}</T>
        <T v="headline" style={{ color: colors.textOnInverse, marginVertical: 2 }}>{title}</T>
        <T v="footnote" numberOfLines={1} style={{ color: colors.textOnInverseSecondary }}>{sub}</T>
      </View>
      {fresh ? <View style={styles.promoDot} /> : null}
      <Icon name="chevron-right" size={20} color={colors.textOnInverseSecondary} />
    </PressableScale>
  );
}

/** Koyu yüzeylerde küçük yıldız serpintisi (statik, dekor). */
export function Stars3({ density = 'low' }) {
  const pts =
    density === 'high'
      ? [[8, 14, 2], [22, 70, 1.5], [36, 30, 1], [52, 12, 2], [64, 56, 1.5], [78, 24, 1], [88, 74, 2], [94, 40, 1], [14, 86, 1], [44, 80, 1.5], [70, 88, 1], [30, 52, 1]]
      : [[12, 20, 1.5], [40, 80, 1], [62, 16, 2], [84, 60, 1.5], [92, 22, 1]];
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} aria-hidden>
      {pts.map(([x, y, s], i) => (
        <View key={i} style={{ position: 'absolute', left: `${x}%`, top: `${y}%`, width: s * 2, height: s * 2, borderRadius: s, backgroundColor: colors.accentOnInverse, opacity: 0.35 + (i % 3) * 0.2 }} />
      ))}
    </View>
  );
}

export { LaurelSprig };

const styles = StyleSheet.create({
  anRoot: { ...StyleSheet.absoluteFill, backgroundColor: colors.espresso, overflow: 'hidden' },
  anTopShade: { position: 'absolute', top: 0, left: 0, right: 0 },
  anBottomShade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '58%' },
  anTop: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center' },
  anChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: 'rgba(16,11,8,0.45)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,203,81,0.45)' },
  anChipText: { color: colors.textOnInverse, fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase' },
  anPanel: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.xl, alignItems: 'center' },
  anSwapBox: { width: '100%', maxWidth: 360, height: 168, justifyContent: 'flex-end' },
  anLayer: { position: 'absolute', left: 0, right: 0, bottom: 0, gap: 14 },
  anCountLayer: { alignItems: 'center', gap: 0 },
  anKicker: { color: colors.accentOnInverse, fontFamily: fonts.semibold, fontSize: 13, letterSpacing: 2, textTransform: 'uppercase' },
  anDigits: { color: colors.textOnInverse, fontFamily: fonts.serif, fontSize: 76, lineHeight: 88, marginTop: 4, fontVariant: ['tabular-nums'], textShadowColor: 'rgba(255,203,81,0.35)', textShadowRadius: 18 },
  anReady: { width: 72, height: 72, borderRadius: 36, marginVertical: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentOnInverse },
  anBar: { width: 200, height: 3, borderRadius: 2, backgroundColor: 'rgba(247,243,234,0.16)', marginTop: space.sm, overflow: 'hidden' },
  anBarFill: { height: '100%', borderRadius: 2, backgroundColor: colors.accentOnInverse },
  anFoot: { color: colors.textOnInverseSecondary, textAlign: 'center', marginTop: space.lg, maxWidth: 290 },
  thLine: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 16, backgroundColor: 'rgba(16,11,8,0.5)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,203,81,0.28)' },
  thMark: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: colors.accentOnInverse },
  thMarkDone: { backgroundColor: colors.accentOnInverse },
  thDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accentOnInverse },
  thText: { flex: 1, color: colors.textOnInverse },
  thTextDone: { color: colors.textOnInverseSecondary },
  // kart
  backFrame: { flex: 1, borderWidth: 1, borderColor: 'rgba(227,203,154,0.55)', padding: 3 },
  backFrameInner: { flex: 1, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: 'rgba(227,203,154,0.28)', alignItems: 'center', justifyContent: 'center' },
  backDot: { position: 'absolute', width: 4, height: 4, borderRadius: 2, backgroundColor: 'rgba(227,203,154,0.6)' },
  face: { backgroundColor: '#F4EEDF', borderWidth: 1, borderColor: colors.gilt },
  faceFallback: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.xs },
  faceName: { fontFamily: fonts.serif, color: colors.textStrong, textAlign: 'center' },
  selected: { boxShadow: '0px 0px 0px 2px #C5A46D, 0px 10px 24px -8px rgba(197,164,109,0.6)' },
  hideBack: { backfaceVisibility: 'hidden' },

  // ay
  moon: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.hairline, padding: space.md, ...elevation.card },
  moonGlyph: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.forestDeep, alignItems: 'center', justifyContent: 'center' },
  moonHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.xs },
  moonEyebrow: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.2, color: colors.textSecondary },
  moonName: { fontFamily: fonts.serif, fontSize: 18, lineHeight: 24, color: colors.textStrong, marginTop: 2 },
  moonPct: { fontFamily: fonts.semibold, fontSize: 13, color: colors.accentText },
  sign: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: colors.tintGoldBg },
  signText: { fontFamily: fonts.bold, fontSize: 11, color: colors.accentText },

  // günün kartı
  daily: { borderRadius: radius.xl, padding: space.lg, borderWidth: 1, borderColor: colors.giltSoft, overflow: 'hidden' },
  dailyOrb: { position: 'absolute', width: 200, height: 200, borderRadius: 100, right: -80, top: -90, backgroundColor: 'rgba(197,164,109,0.14)' },
  dailyHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  streak: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.hairline },
  streakText: { fontFamily: fonts.bold, fontSize: 12, color: colors.mocha },
  dailyBody: { flexDirection: 'row', gap: space.lg, marginTop: space.md, alignItems: 'center' },
  cardNo: { fontFamily: fonts.bold, fontSize: 10, letterSpacing: 1.4, color: colors.accentText },
  affirm: { marginTop: space.sm, paddingLeft: space.sm, borderLeftWidth: 2, borderLeftColor: colors.accent },
  affirmText: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, color: colors.textStrong },
  lines: { marginTop: space.lg, gap: space.sm, paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: colors.giltSoft },
  line: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
  lineIcon: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  lineLabel: { fontFamily: fonts.bold, fontSize: 10, letterSpacing: 1.3, color: colors.accentText },
  dailyActions: { flexDirection: 'row', gap: space.sm, marginTop: space.xs },
  reminder: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: space.md, paddingTop: space.sm, borderTopWidth: StyleSheet.hairlineWidth * 2, borderTopColor: colors.giltSoft },

  // niyet
  focusRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  focus: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 38, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.hairline },
  focusOn: { backgroundColor: colors.forest, borderColor: colors.forest },
  focusDark: { backgroundColor: 'rgba(247,243,234,0.08)', borderColor: 'rgba(227,203,154,0.3)' },
  focusOnDark: { backgroundColor: colors.accentOnInverse, borderColor: colors.accentOnInverse },
  focusText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },

  // bekleme

  // giriş
  promo: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderRadius: radius.xl, padding: space.md, paddingLeft: space.lg, overflow: 'hidden' },
  promoDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
});
