import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, Easing, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import ScreenStatusBar from '../components/ScreenStatusBar';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, layout, radius, space } from '../theme';
import { claimQr, useApp, useWheel } from '../state/AppState';
import { getCatalog, prizeById } from '../state/catalog';
import { errorMessage } from '../lib/api';
import { fillItem, useLoyaltyItem } from '../lib/loyaltyItem';
import { Button, Icon, IconButton, Tag, haptic } from '../components/ui';
import Celebrate from '../components/Celebrate';
import { BIRTHDAY_ERRORS, claimBirthdayQr, useBirthdayReward } from '../lib/birthday';
import { fetchMicroPromo, microPromoLine } from '../lib/smartModules';
import { useLevelStore } from '../state/level';
import { t } from '../i18n';

const ND = Platform.OS !== 'web';
const FRAME = 250;
const TOKEN_RE = /^[A-Za-z0-9]{20,40}$/;

/** Kasa QR içeriğinden token: "SERENITY:QR:<token>" ya da çıplak token. */
function parseQr(data) {
  const s = String(data || '').trim();
  const m = /^SERENITY:QR:([A-Za-z0-9]{20,40})$/i.exec(s);
  if (m) return m[1];
  return TOKEN_RE.test(s) ? s : null;
}

const ERRORS = {
  invalid: { title: t('Bu bir Serenity kodu değil'), text: t('Kasadaki standda duran Serenity QR kodunu okut.') },
  used: { title: t('Bu kod kullanılmış'), text: t('Kasadan yeni bir kod göstermesini iste.') },
  already_yours: { title: t('Bu kodu zaten okuttun'), text: t('Yaprağın kartına işlendi. Yeni sipariş için kasadan yeni kod iste.') },
  expired: { title: t('Kodun süresi doldu'), text: t('Kasadaki kod birkaç dakikada bir yenilenir. Güncel kodu okut.') },
  no_reward: { title: t('Ücretsiz {urun.poss2} yok'), text: t('Kartın dolunca ücretsiz {urun.poss2} hesabına tanımlanır.') },
  coupon_not_found: { title: t('Kupon bulunamadı'), text: t('Bu kupon hesabında görünmüyor.') },
  coupon_used: { title: t('Kupon kullanılmış'), text: t('Bu kupon daha önce kullanılmış.') },
  coupon_expired: { title: t('Kuponun süresi dolmuş'), text: t('Yarın çarkı yeniden çevirip yeni kupon kazanabilirsin.') },
  daily_limit: { title: t('Günlük sınıra ulaştın'), text: t('Bugün daha fazla yaprak işlenemiyor. Yarın görüşmek üzere!') },
  rate_limited: { title: t('Çok fazla deneme'), text: t('Biraz bekleyip tekrar dene.') },
  invalid_mode: { title: t('İşlem yapılamadı'), text: t('Uygulamayı güncelleyip tekrar dene.') },
  ...BIRTHDAY_ERRORS,
};

const couponPrize = (c) => c?.prize || prizeById(c?.prizeId) || { title: t('İndirim kuponu'), value: '%', icon: 'ticket-percent' };

// Kasadaki dönen, tek kullanımlık QR kodu okutulur. Mod müşteride seçilir:
// stamp: yaprak · redeem: ücretsiz ödül ürünü kullan · coupon: çark kuponu kullan.
export default function Scan() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams();
  const focused = useIsFocused();
  const { freeCoffees } = useApp();
  const item = useLoyaltyItem();
  const { active } = useWheel();
  // Doğum günü pastası hakkı (bugün doğum günüyse ve şartları sağlıyorsa).
  const birthday = useBirthdayReward();
  const [permission, requestPermission] = useCameraPermissions();

  const initialCoupon = typeof params.coupon === 'string' ? params.coupon : typeof params.id === 'string' ? params.id : null;
  const [mode, setMode] = useState(() => (params.mode === 'redeem' ? 'redeem' : params.mode === 'coupon' ? 'coupon' : params.mode === 'birthday' ? 'birthday' : 'stamp'));
  const [couponId, setCouponId] = useState(initialCoupon);
  const coupon = active.find((c) => c.id === couponId) || null;

  // Geçersiz mod: ödül/kupon yoksa yaprağa düş.
  useEffect(() => {
    if (mode === 'redeem' && freeCoffees <= 0) setMode('stamp');
    if (mode === 'coupon' && !active.length) setMode('stamp');
    if (mode === 'birthday' && birthday.loaded && !birthday.has_reward) setMode('stamp');
    if (mode === 'coupon' && active.length && !active.some((c) => c.id === couponId)) setCouponId(active[0].id);
  }, [mode, freeCoffees, active, couponId, birthday.loaded, birthday.has_reward]);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const line = useRef(new Animated.Value(0)).current;
  const ok = useRef(new Animated.Value(0)).current;
  const lock = useRef(false);
  const [state, setState] = useState('scanning'); // scanning | sending | found | error
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const [torch, setTorch] = useState(false);
  const [manual, setManual] = useState('');

  const web = Platform.OS === 'web';
  const camAllowed = !web && permission?.granted;

  useEffect(() => {
    if (state !== 'scanning') return undefined;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(line, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: ND }),
        Animated.timing(line, { toValue: 0, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: ND }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [state, line]);

  // İzin ilk açılışta istenir (ekran zaten okutma için açıldı).
  useEffect(() => {
    if (!web && permission && !permission.granted && permission.canAskAgain) requestPermission();
  }, [web, permission, requestPermission]);

  const fail = (code, message) => {
    haptic('error');
    const raw = ERRORS[code] || { title: t('İşlem yapılamadı'), text: message || t('Tekrar dener misin?') };
    const e = { title: fillItem(raw.title, item), text: fillItem(raw.text, item) };
    setError(e);
    setState('error');
    AccessibilityInfo.announceForAccessibility?.(`${e.title}. ${e.text}`);
    if (code === 'no_reward' || code === 'coupon_used' || code === 'coupon_expired' || code === 'coupon_not_found') setMode('stamp');
    if (BIRTHDAY_ERRORS[code]) setMode('stamp');
  };

  const claim = async (token) => {
    if (lock.current) return;
    lock.current = true;
    setState('sending');
    haptic('select');
    try {
      const r = mode === 'birthday' ? await claimBirthdayQr(token) : await claimQr(token, mode, mode === 'coupon' ? couponId : null);
      if (!r?.ok) {
        fail(r?.code);
        return;
      }
      setState('found');
      haptic('success');
      Animated.spring(ok, { toValue: 1, useNativeDriver: ND, bounciness: 12 }).start();
      // Akıllı Modüller: okutma bir hava kampanyasına denk geldiyse ödül satırı sonuca eklenir.
      if (r.mode !== 'birthday' && r.mode !== 'redeem' && r.mode !== 'coupon') fetchMicroPromo(token).then((p) => p && setResult((x) => (x ? { ...x, stamps: x.kind === 'stamp' && p.stamps >= (x.stamps ?? 0) ? p.stamps : x.stamps, text: [x.text, microPromoLine(p)].filter(Boolean).join('\n') } : x)));
      if (r.mode === 'birthday') setResult({ kind: 'birthday' });
      else if (r.mode === 'redeem') setResult({ kind: 'redeem' });
      else if (r.mode === 'coupon') setResult({ kind: 'coupon', text: t('Kuponun kullanıldı: {title}. Afiyet olsun!', { title: r.prize?.title || couponPrize(coupon).title }) });
      else if (r.completed) setResult({ kind: 'full', text: r.rewards_earned > 1 ? t('{n} ücretsiz {name} hesabına tanımlandı.', { n: r.rewards_earned, name: item.name, plural: item.plural }) : undefined });
      else {
        const bonus = r.referral_bonus > 0 ? ` ${t('Davet hediyesi olarak +{n} yaprak da eklendi.', { n: r.referral_bonus })}` : '';
        const goal = r.goal || 8;
        setResult({
          kind: 'stamp',
          stamps: r.stamps,
          added: r.stamps_added + (r.referral_bonus || 0),
          text: `${t('Kartında {stamps}/{goal} yaprak var.', { stamps: r.stamps, goal })}${bonus}${levelNote()}`,
        });
      }
    } catch (e) {
      fail(null, errorMessage(e));
    }
  };

  // Seviye indirimi (Koordinat'taki QR sonucu gibi): 'Defne · %10 indirimin var'.
  const levelNote = () => {
    const l = useLevelStore.getState();
    if (!l.loaded || !(l.discount > 0)) return '';
    const name = getCatalog().tiers?.find((tier) => tier.id === l.tier)?.name;
    return ` ${name ? `${name} · ` : ''}${t('%{n} indirimin var.', { n: l.discount })}`;
  };

  const onScanned = ({ data }) => {
    if (lock.current || state !== 'scanning') return;
    const token = parseQr(data);
    if (!token) {
      lock.current = true;
      fail('invalid');
      return;
    }
    claim(token);
  };

  const retry = () => {
    setError(null);
    setState('scanning');
    ok.setValue(0);
    setTimeout(() => {
      lock.current = false;
    }, 600);
  };

  const submitManual = () => {
    const token = parseQr(manual);
    if (!token) {
      fail('invalid');
      lock.current = true;
      return;
    }
    claim(token);
  };

  const label = mode === 'birthday' ? t('Doğum günü ikramı') : mode === 'coupon' && coupon ? t('{value} kupon', { value: couponPrize(coupon).value }) : mode === 'redeem' ? t('Ücretsiz {name}', { name: item.name }) : t('Yaprak kazan');
  const title =
    state === 'found' ? t('QR kod okundu') : state === 'error' ? error?.title : mode === 'birthday' ? t("Pastan için QR'ı okut") : mode === 'coupon' ? t("Kuponun için QR'ı okut") : mode === 'redeem' ? t("Ücretsiz {poss2} için QR'ı okut", { poss2: item.poss2 }) : t("Kasadaki QR'ı okut");
  const sub =
    state === 'sending'
      ? t('İşleniyor…')
      : state === 'found'
        ? t('Tamamlandı')
        : state === 'error'
          ? error?.text
          : mode === 'birthday'
            ? t('İyi ki doğdun! Kasadaki QR okununca pastan ikram edilir')
          : mode === 'coupon' && coupon
            ? couponPrize(coupon).title
            : mode === 'redeem'
              ? t('Kasadaki QR okununca ücretsiz {poss2} hesabından düşülür', { poss2: item.poss2 })
              : t('Kodu çerçevenin içine hizala');

  const modes = [
    { id: 'stamp', label: t('Yaprak'), icon: 'leaf', show: true },
    { id: 'redeem', label: t('Ücretsiz {name} ({n})', { name: item.name, n: freeCoffees }), icon: 'coffee', show: freeCoffees > 0 },
    { id: 'coupon', label: t('Kupon ({n})', { n: active.length }), icon: 'ticket-percent', show: active.length > 0 },
    { id: 'birthday', label: t('Doğum günü ikramı'), icon: 'cake', show: !!birthday.has_reward },
  ].filter((m) => m.show);

  return (
    <View style={{ flex: 1, backgroundColor: colors.forestDeep }}>
      <ScreenStatusBar style="light" />
      {camAllowed && focused ? (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          enableTorch={torch}
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={state === 'scanning' ? onScanned : undefined}
        />
      ) : null}
      {camAllowed ? <View style={[StyleSheet.absoluteFill, styles.shade]} pointerEvents="none" /> : null}

      <View style={[styles.top, { paddingTop: insets.top + space.xxs }]}>
        <IconButton name="x" label={t('Kapat')} variant="inverse" onPress={close} />
        <Tag label={label} icon={mode === 'birthday' ? 'cake' : mode === 'coupon' ? 'ticket-percent' : mode === 'redeem' ? 'gift' : 'leaf'} tone="inverse" style={{ alignSelf: 'center' }} />
        {camAllowed ? (
          <IconButton name={torch ? 'flashlight' : 'flashlight-off'} label={torch ? t('Feneri kapat') : t('Feneri aç')} variant={torch ? 'primary' : 'inverse'} onPress={() => setTorch((on) => !on)} />
        ) : (
          <View style={{ width: 44 }} />
        )}
      </View>

      <View style={styles.center}>
        <Text maxFontSizeMultiplier={1.4} accessibilityRole="header" style={styles.title}>{title}</Text>
        <Text maxFontSizeMultiplier={1.5} accessibilityLiveRegion="polite" style={styles.sub}>{sub}</Text>

        {camAllowed || state !== 'scanning' ? (
          <View style={styles.frame}>
            {[
              { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: radius.lg },
              { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: radius.lg },
              { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: radius.lg },
              { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: radius.lg },
            ].map((c, i) => (
              <View key={i} style={[styles.corner, c, state === 'found' && { borderColor: colors.accent }, state === 'error' && { borderColor: colors.danger }]} />
            ))}
            {state === 'scanning' ? (
              <Animated.View style={[styles.line, { transform: [{ translateY: line.interpolate({ inputRange: [0, 1], outputRange: [16, FRAME - 20] }) }] }]} />
            ) : state === 'sending' ? (
              <ActivityIndicator size="large" color={colors.cream} />
            ) : state === 'found' ? (
              <Animated.View style={[styles.okBadge, { opacity: ok, transform: [{ scale: ok }] }]}>
                <Icon name="check" size={40} color={colors.forest} strokeWidth={2.25} />
              </Animated.View>
            ) : (
              <View style={[styles.okBadge, { backgroundColor: colors.dangerSoft }]}>
                <Icon name="x" size={40} color={colors.danger} strokeWidth={2.25} />
              </View>
            )}
          </View>
        ) : web || (permission && !permission.canAskAgain) ? (
          <View style={styles.manual}>
            {!web ? (
              <>
                <Text style={styles.hintText}>{t('Kamera izni kapalı. QR okutmak için ayarlardan izin ver.')}</Text>
                <Button title={t('Ayarları aç')} onPress={() => Linking.openSettings().catch(() => {})} style={{ marginTop: space.md }} />
              </>
            ) : (
              <>
                <Text style={styles.hintText}>{t("Web sürümünde kamera kullanılamıyor. Kasa ekranında QR'ın altında yazan kodu gir.")}</Text>
                <TextInput
                  value={manual}
                  onChangeText={setManual}
                  placeholder={t('Kasa kodu')}
                  placeholderTextColor={colors.textOnInverseSecondary}
                  autoCapitalize="none"
                  autoCorrect={false}
                  onSubmitEditing={submitManual}
                  accessibilityLabel={t('Kasa kodu')}
                  style={styles.input}
                />
                <Button title={t('Gönder')} onPress={submitManual} style={{ marginTop: space.md }} disabled={!manual.trim()} />
              </>
            )}
          </View>
        ) : (
          <View style={styles.manual}>
            <Text style={styles.hintText}>{t('QR okutmak için kamera iznine ihtiyacımız var. Görüntü kaydedilmez.')}</Text>
            <Button title={t('Kameraya izin ver')} onPress={requestPermission} style={{ marginTop: space.md }} />
          </View>
        )}
      </View>

      <View style={[styles.bottom, { paddingBottom: insets.bottom + space.md }]}>
        {state === 'error' ? (
          <Button title={t('Tekrar okut')} onPress={retry} style={{ marginBottom: space.sm }} />
        ) : null}
        {state === 'scanning' && modes.length > 1 ? (
          <View style={styles.modes} accessibilityRole="radiogroup">
            {modes.map((m) => {
              const on = mode === m.id;
              return (
                <Pressable
                  key={m.id}
                  onPress={() => {
                    haptic('select');
                    setMode(m.id);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  style={[styles.mode, on && styles.modeOn]}
                >
                  <Icon name={m.icon} size={15} color={on ? colors.forest : colors.cream} />
                  <Text maxFontSizeMultiplier={1.3} style={[styles.modeText, on && { color: colors.forest }]}>{m.label}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
        {state === 'scanning' && mode === 'coupon' && active.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.coupons}>
            {active.map((c) => {
              const p = couponPrize(c);
              const on = c.id === couponId;
              return (
                <Pressable key={c.id} onPress={() => setCouponId(c.id)} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={p.title} style={[styles.coupon, on && styles.modeOn]}>
                  <Text style={[styles.modeText, on && { color: colors.forest }]}>{p.value} · {p.label || p.title}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}
        <View style={styles.hint} accessible accessibilityLabel={t('QR kod kasanın yanındaki ekranda. Kamerayı koda doğru tut.')}>
          <Icon name="info" size={16} color={colors.textOnInverseSecondary} />
          <Text maxFontSizeMultiplier={1.5} style={styles.hintText}>{t('QR kod kasanın yanındaki ekranda. Kamerayı koda doğru tut.')}</Text>
        </View>
      </View>

      <Celebrate
        visible={!!result}
        kind={result?.kind}
        stamps={result?.stamps}
        added={result?.added}
        text={result?.text}
        onClose={() => {
          setResult(null);
          close();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  shade: { backgroundColor: 'rgba(15,38,23,0.45)' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.sm },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: layout.gutter },
  title: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 26, color: colors.cream, textAlign: 'center' },
  sub: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: colors.textOnInverseSecondary, marginTop: space.xxs, marginBottom: space.xxl, textAlign: 'center' },
  frame: { width: FRAME, height: FRAME, alignItems: 'center', justifyContent: 'center' },
  corner: { position: 'absolute', width: 44, height: 44, borderColor: colors.cream },
  line: { position: 'absolute', top: 0, left: space.md, right: space.md, height: 2, borderRadius: 1, backgroundColor: colors.accent },
  okBadge: { position: 'absolute', zIndex: 3, width: 80, height: 80, borderRadius: 40, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  manual: { width: '100%', maxWidth: 360, alignItems: 'stretch' },
  input: {
    marginTop: space.md,
    minHeight: 50,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.hairlineInverse,
    paddingHorizontal: space.md,
    color: colors.cream,
    fontFamily: fonts.semibold,
    fontSize: 16,
  },
  modes: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: space.xs, marginBottom: space.sm },
  mode: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.hairlineInverse },
  modeOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  modeText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.cream },
  coupons: { gap: space.xs, paddingBottom: space.sm, justifyContent: 'center', flexGrow: 1 },
  coupon: { minHeight: 36, paddingHorizontal: space.sm, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.hairlineInverse, justifyContent: 'center' },
  hint: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs, minHeight: 52 },
  hintText: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20, color: colors.textOnInverseSecondary, flexShrink: 1, textAlign: 'center' },
  bottom: { paddingHorizontal: layout.gutter, width: '100%', maxWidth: layout.maxWidth, alignSelf: 'center' },
});
