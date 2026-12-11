import { Tabs } from 'expo-router';
import TabBar from '../../components/TabBar';
import { useOnlinePresence } from '../../lib/chatPresence';
import { t } from '../../i18n';

export default function TabsLayout() {
  // Uygulama öndeyken müşteri "online:<id>" kanalında görünür (panel Öneri & Şikayet: Çevrimiçi).
  useOnlinePresence();
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" options={{ title: t('Ana Sayfa') }} />
      <Tabs.Screen name="games" options={{ title: t('Oyunlar') }} />
      {/* Ortadaki düğme: sekme değil, Kartım alt sayfasını açar (TabBar → CardSheet) */}
      <Tabs.Screen name="qr" options={{ title: t('QR Okut') }} />
      <Tabs.Screen name="rate" options={{ title: t('Değerlendir') }} />
      {/* Fal en sağda. Menü ana sayfadan (/menu), Profil ana sayfa başlığından (/profile) açılır */}
      <Tabs.Screen name="fal" options={{ title: t('Fal') }} />
    </Tabs>
  );
}
