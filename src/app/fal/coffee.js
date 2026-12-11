// Kahve falı (Koordinat app/fal/[type]/welcome → capture → analyzing → result):
// hazırlık → fincan fotoğrafı (kamera) → "falıma bak" → yorum hazırlanırken bekleme → yorum ekranı.
// Fotoğraf yalnız ritüeldir: cihazdan çıkmaz, sunucuya ya da yapay zekâya GÖNDERİLMEZ.
import { useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import ScreenStatusBar from '../../components/ScreenStatusBar';
import { router, useIsFocused } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fonts, gradients, radius, space } from '../../theme';
import { DEFAULT_PERSONA, FAL_WAIT_MS, analyzeFal, loadFalPrefs, useFalStatus } from '../../lib/fal';
import { useRitualStore } from '../../lib/dailyRitual';
import { errorMessage } from '../../lib/api';
import { toast } from '../../lib/toast';
import { Button, Icon, IconButton, PressableScale, T, haptic } from '../../components/ui';
import { FalAnalyzing, FocusPicker, Stars3 } from '../../components/FalParts';
import { t } from '../../i18n';

const STEPS = [
  { icon: 'coffee', text: t('Türk kahveni iç; dibinde biraz telve kalsın.') },
  { icon: 'sparkles', text: t('Fincanı tabağa kapat, niyetini tut.') },
  { icon: 'hourglass', text: t('Birkaç dakika soğumasını bekle, sonra fincanı aç.') },
  { icon: 'camera', text: t('Fincanın içini aydınlık bir yerde çek.') },
];

export default function CoffeeFal() {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const { data: status } = useFalStatus();
  const persona = { ...DEFAULT_PERSONA, ...(status?.persona || {}) };
  const [permission, requestPermission] = useCameraPermissions();
  const [step, setStep] = useState('intro'); // intro | camera | preview | analyzing
  const [photo, setPhoto] = useState(null);
  const [readyAt, setReadyAt] = useState(0);
  const [ready, setReady] = useState(false);
  const [shooting, setShooting] = useState(false);
  const cam = useRef(null);
  const focus = useRitualStore((s) => s.focus);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/fal'));

  async function openCamera() {
    if (!permission?.granted) {
      const r = await requestPermission();
      if (!r?.granted) {
        toast.info(t('Kamera izni verilmedi'), t('Fotoğrafsız da devam edebilirsin.'));
        return;
      }
    }
    setStep('camera');
  }

  async function shoot() {
    if (!cam.current || shooting) return;
    setShooting(true);
    try {
      const pic = await cam.current.takePictureAsync({ quality: 0.4, shutterSound: false });
      haptic('success');
      setPhoto(pic?.uri || null);
      setStep('preview');
    } catch {
      toast.error(t('Fotoğraf çekilemedi'), t('Tekrar dene ya da fotoğrafsız devam et.'));
    } finally {
      setShooting(false);
    }
  }

  async function read() {
    const until = Date.now() + FAL_WAIT_MS;
    setReadyAt(until);
    setReady(false);
    setStep('analyzing');
    try {
      const prefs = await loadFalPrefs();
      const reading = await analyzeFal({ falType: 'coffee', prefs, focus, readyAt: until });
      haptic('success');
      setReady(true);
      await new Promise((r) => setTimeout(r, 1400));
      router.replace(`/fal/${reading.id}`);
    } catch (e) {
      toast.error(t('Falına bakılamadı'), errorMessage(e));
      setStep(photo ? 'preview' : 'intro');
    }
  }

  if (step === 'analyzing') {
    return (
      <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <ScreenStatusBar style="light" />
        <LinearGradient colors={gradients.espresso} style={StyleSheet.absoluteFill} />
        <Stars3 />
        <FalAnalyzing type="coffee" persona={persona} readyAt={readyAt} ready={ready} />
      </View>
    );
  }

  if (step === 'camera') {
    return (
      <View style={styles.root}>
        <ScreenStatusBar style="light" />
        {focused ? <CameraView ref={cam} style={StyleSheet.absoluteFill} facing="back" /> : null}
        <View style={[styles.camTop, { paddingTop: insets.top + space.xs }]}>
          <IconButton name="x" label={t('Kameradan çık')} variant="inverse" color={colors.cream} onPress={() => setStep('intro')} />
        </View>
        <View pointerEvents="none" style={styles.frameWrap}>
          <View style={styles.frame} />
          <T v="footnote" style={styles.frameHint}>{t('Fincanın içi çerçeveye sığsın')}</T>
        </View>
        <View style={[styles.camBottom, { paddingBottom: insets.bottom + space.lg }]}>
          <PressableScale onPress={shoot} disabled={shooting} accessibilityLabel={t('Fotoğraf çek')} style={styles.shutter}>
            <View style={styles.shutterInner} />
          </PressableScale>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom + space.md }]}>
      <ScreenStatusBar style="light" />
      <LinearGradient colors={gradients.espresso} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <Stars3 />
      <View style={styles.head}>
        <IconButton name="x" label={t('Kapat')} variant="inverse" color={colors.cream} onPress={close} />
        <T v="overline" style={{ color: colors.accentOnInverse }}>{t('Kahve falı')}</T>
        <View style={{ width: 44 }} />
      </View>

      {step === 'preview' && photo ? (
        <View style={styles.body}>
          <View style={styles.photoWrap}>
            <Image source={{ uri: photo }} style={styles.photo} resizeMode="cover" accessibilityLabel={t('Fincan fotoğrafın')} />
          </View>
          <T v="title" style={styles.title}>{t('Fincanın hazır')}</T>
          <T v="callout" style={styles.sub}>{t('{name} telveye bakmaya hazır. Fotoğrafın cihazından çıkmaz.', { name: persona.name })}</T>
          <View style={styles.actions}>
            <Button title={t('Falıma bak')} icon="sparkles" variant="accent" onPress={read} />
            <Button title={t('Yeniden çek')} icon="camera" variant="inverse" onPress={openCamera} />
          </View>
        </View>
      ) : (
        <View style={styles.body}>
          <T v="title" style={styles.title}>{t('{name} fincanını bekliyor', { name: persona.name })}</T>
          <T v="callout" style={styles.sub}>{persona.welcome}</T>
          <FocusPicker dark style={{ justifyContent: 'center', marginTop: space.lg }} />
          <View style={styles.steps}>
            {STEPS.map((s, i) => (
              <View key={s.text} style={styles.step}>
                <View style={styles.stepNo}>
                  <Icon name={s.icon} size={18} color={colors.accentOnInverse} strokeWidth={1.8} />
                </View>
                <T v="callout" style={{ flex: 1, color: colors.textOnInverse }}>{`${i + 1}. ${s.text}`}</T>
              </View>
            ))}
          </View>
          <View style={styles.actions}>
            <Button title={t('Fincanı çek')} icon="camera" variant="accent" onPress={openCamera} />
            <Button title={t('Fotoğrafsız devam et')} variant="inverse" onPress={read} />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.espresso },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.md, paddingTop: space.xs },
  body: { flex: 1, paddingHorizontal: space.lg, justifyContent: 'center', width: '100%', maxWidth: 560, alignSelf: 'center' },
  title: { color: colors.textOnInverse, textAlign: 'center' },
  sub: { color: colors.textOnInverseSecondary, textAlign: 'center', marginTop: space.xs },
  steps: { marginTop: space.xl, gap: space.sm, backgroundColor: 'rgba(247,243,234,0.06)', borderRadius: radius.lg, padding: space.md },
  step: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  stepNo: { width: 36, height: 36, borderRadius: radius.pill, borderWidth: 1, borderColor: 'rgba(227,203,154,0.4)', alignItems: 'center', justifyContent: 'center' },
  actions: { gap: space.sm, marginTop: space.xl },
  photoWrap: { alignSelf: 'center', width: 220, height: 220, borderRadius: 110, overflow: 'hidden', borderWidth: 2, borderColor: colors.accent, marginBottom: space.lg },
  photo: { width: '100%', height: '100%' },

  camTop: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: space.md },
  frameWrap: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  frame: { width: 260, height: 260, borderRadius: 130, borderWidth: 2, borderColor: 'rgba(227,203,154,0.9)' },
  frameHint: { color: colors.cream, marginTop: space.md, fontFamily: fonts.semibold, backgroundColor: 'rgba(15,38,23,0.6)', paddingHorizontal: space.sm, paddingVertical: 4, borderRadius: radius.pill, overflow: 'hidden' },
  camBottom: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
  shutter: { width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: colors.cream, alignItems: 'center', justifyContent: 'center' },
  shutterInner: { width: 58, height: 58, borderRadius: 29, backgroundColor: colors.cream },
});
