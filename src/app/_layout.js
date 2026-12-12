import { useEffect } from 'react';
import { Linking, Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { router, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts, PlayfairDisplay_700Bold, PlayfairDisplay_800ExtraBold, PlayfairDisplay_500Medium_Italic } from '@expo-google-fonts/playfair-display';
import { Manrope_400Regular, Manrope_500Medium, Manrope_600SemiBold, Manrope_700Bold, Manrope_800ExtraBold } from '@expo-google-fonts/manrope';

import BlockingScreen from '../components/BlockingScreen';
import { installCrashReporting } from '../lib/health/telemetry';
import { enqueueMetric } from '../lib/health/crashLog';
import { useScreenTracking } from '../lib/health/useScreenTracking';
import Toast from '../components/Toast';
import ConfirmHost from '../components/ConfirmHost';
import SplashOverlay from '../components/SplashOverlay';
import { useOtaUpdates } from '../lib/ota';
import { configureNotifications } from '../lib/notify';
import { initSession, signOut, syncUser, useSession } from '../lib/session';
import { initInstallTracking } from '../lib/installs';
import { useAppStore } from '../state/AppState';
import { prefetchLegalDocs } from '../lib/legal';
import { useCatalogStore } from '../state/catalog';
import { compareVersions, profileNeedsCompletion } from '../lib/entry';
import { colors } from '../theme';
import { useSystemThemeWatch } from '../lib/themeWatch';
import { t } from '../i18n';
import BootSkeleton from '../components/BootSkeleton';

SplashScreen.preventAutoHideAsync().catch(() => {});
configureNotifications();
useAppStore.getState().load();
useCatalogStore.getState().hydrate();
initSession();
initInstallTracking();
// Uygulama Sağlığı: yakalanmamış hatalar, önceki oturumun beklenmedik kapanışı, bekleyen kayıtların gönderimi.
installCrashReporting();

// Render hatası → kurtarma ekranı + Uygulama Sağlığı kaydı (components/ErrorBoundary).
export { default as ErrorBoundary } from '../components/ErrorBoundary';

// Bildirim yanıtı API'si web'de yok.
const useLastNotificationResponse = Platform.OS === 'web' ? () => null : Notifications.useLastNotificationResponse;

const APP_VERSION = Constants.expoConfig?.version ?? '0.0.0';
const safeHref = (h) => (typeof h === 'string' && /^\/[A-Za-z0-9/_\-[\]]*$/.test(h) ? h : null);

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    PlayfairDisplay_700Bold,
    PlayfairDisplay_800ExtraBold,
    PlayfairDisplay_500Medium_Italic,
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
    Manrope_800ExtraBold,
  });
  const loaded = useAppStore((s) => s.loaded);
  const cachedUser = useAppStore((s) => s.userId);
  const profile = useAppStore((s) => s.profile);
  const status = useSession((s) => s.status);
  const sessionUser = useSession((s) => s.userId);
  const recovering = useSession((s) => s.recovering);
  const disabled = useSession((s) => s.disabled);
  const syncError = useSession((s) => s.syncError);
  const minVersion = useCatalogStore((s) => s.minVersion);
  const storeUrls = useCatalogStore((s) => s.storeUrls);
  const termsVersion = useCatalogStore((s) => s.termsVersion);
  useSystemThemeWatch(); // tema "Sistem": telefon teması değişince öne gelişte uygula
  useScreenTracking(); // Uygulama Sağlığı: ekran izi + örneklemli geçiş süresi

  const ready = (fontsLoaded || !!fontError) && loaded && status !== 'loading';
  const signedIn = status === 'signedIn' && !recovering;
  // Bu kullanıcının sunucu profili en az bir kez yüklendi mi?
  const profileKnown = signedIn && !!sessionUser && cachedUser === sessionUser && !!profile;
  // Ad eksik ya da sözleşme sürümü değişmişse profil tamamlama / yeniden onay.
  const needsProfile = profileKnown && profileNeedsCompletion(profile, termsVersion);

  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  useEffect(() => {
    useCatalogStore.getState().refresh({ force: true });
    // Yasal metinler Supabase'den önceden alınıp cihazda saklanır (çevrimdışı da açılır).
    prefetchLegalDocs();
  }, []);

  // EAS Update: sessiz güncelleme + panelden "Kritik OTA" (Ayarlar → Sürüm).
  useOtaUpdates(ready);

  // Bildirime dokunulunca (soğuk açılış dahil) data.href adresine git.
  const lastResponse = useLastNotificationResponse();
  useEffect(() => {
    const data = lastResponse?.notification?.request?.content?.data;
    const href = safeHref(data?.href) ?? safeHref(data?.url);
    if (ready && signedIn && !needsProfile && href) {
      // Uygulama Sağlığı > API > Bildirimler: "Kullanıcı açtı" adımı.
      enqueueMetric({ kind: 'push', name: 'open', data: { type: typeof data?.type === 'string' ? data.type.slice(0, 24) : undefined } });
      router.push(href);
      Notifications.clearLastNotificationResponseAsync?.().catch(() => {});
    }
  }, [lastResponse, ready, signedIn, needsProfile]);

  if (!ready) return null;

  const minV = Platform.OS === 'ios' ? minVersion?.ios : Platform.OS === 'android' ? minVersion?.android : null;
  if (minV && compareVersions(APP_VERSION, minV) < 0) {
    const url = Platform.OS === 'ios' ? storeUrls?.ios : storeUrls?.android;
    return (
      <SafeAreaProvider>
        <BlockingScreen
          icon="refresh-cw"
          title={t('Güncelleme gerekli')}
          message={t("Serenity Cafe'nin yeni bir sürümü var. Devam etmek için uygulamayı güncelle.")}
          actionTitle={url ? t('Güncelle') : undefined}
          onAction={url ? () => Linking.openURL(url).catch(() => {}) : undefined}
        />
      </SafeAreaProvider>
    );
  }
  if (disabled) {
    return (
      <SafeAreaProvider>
        <BlockingScreen
          icon="lock"
          title={t('Hesabın devre dışı')}
          message={t("Bu hesap kullanıma kapatılmış. Bir hata olduğunu düşünüyorsan kasada ya da Instagram'dan bize ulaşabilirsin.")}
          actionTitle={t('Tamam')}
          onAction={() => useSession.setState({ disabled: false })}
        />
      </SafeAreaProvider>
    );
  }
  if (signedIn && !profileKnown) {
    return (
      <SafeAreaProvider>
        {syncError ? (
          <BlockingScreen
            icon="wifi-off"
            title={t('Bağlanamadık')}
            message={t('Hesap bilgilerin yüklenemedi. İnternet bağlantını kontrol edip tekrar dene.')}
            actionTitle={t('Tekrar dene')}
            onAction={() => syncUser({ force: true })}
            secondaryTitle={t('Çıkış yap')}
            onSecondary={() => signOut()}
          />
        ) : (
          <BootSkeleton />
        )}
      </SafeAreaProvider>
    );
  }

  const appGuard = signedIn && !needsProfile;
  return (
    <SafeAreaProvider>
      <StatusBar style={colors.statusBar} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'slide_from_right' }}>
        {/* Açılış yönlendirmesi (lib/entry): korumalı ekran kapanınca da buraya düşülür */}
        <Stack.Screen name="index" options={{ animation: 'none' }} />
        <Stack.Protected guard={appGuard}>
          <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
          <Stack.Screen name="card" options={{ animation: 'slide_from_bottom' }} />
          <Stack.Screen name="gift" options={{ animation: 'slide_from_bottom' }} />
          <Stack.Screen name="wheel" options={{ animation: 'slide_from_bottom', contentStyle: { backgroundColor: colors.forest } }} />
          <Stack.Screen name="scan" options={{ animation: 'fade', contentStyle: { backgroundColor: colors.forestDeep } }} />
          <Stack.Screen name="game/[id]" options={{ animation: 'fade', gestureEnabled: false, contentStyle: { backgroundColor: colors.forest } }} />
          <Stack.Screen name="product/[id]" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
          <Stack.Screen name="profile" />
          <Stack.Screen name="presence" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
          <Stack.Screen name="menu" />
          <Stack.Screen name="achievements" />
          <Stack.Screen name="feedback" />
          <Stack.Screen name="history" />
          <Stack.Screen name="invite" />
          <Stack.Screen name="leaderboard" />
          <Stack.Screen name="notifications" />
          <Stack.Screen name="rewards" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="blocked" />
          <Stack.Screen name="student" />
          <Stack.Screen name="edit-profile" />
          <Stack.Screen name="blog/[id]" />
          <Stack.Screen name="campaign/[id]" />
          <Stack.Screen name="fal" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && needsProfile}>
          <Stack.Screen name="complete-profile" options={{ animation: 'fade', gestureEnabled: false }} />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
          <Stack.Screen name="login" options={{ animation: 'fade' }} />
          <Stack.Screen name="register" />
          <Stack.Screen name="forgot-password" />
        </Stack.Protected>
        <Stack.Screen name="legal/[slug]" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
      </Stack>
      <Toast />
      <ConfirmHost />
      {/* Panelden yönetilen açılış görseli (Ayarlar → Açılış & Karşılama) */}
      <SplashOverlay />
    </SafeAreaProvider>
  );
}
