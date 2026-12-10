import { Tabs } from 'expo-router';
import TabBar from '../../components/TabBar';
import { useOnlinePresence } from '../../lib/chatPresence';

export default function TabsLayout() {
  // Uygulama öndeyken müşteri "online:<id>" kanalında görünür (panel Öneri & Şikayet: Çevrimiçi).
  useOnlinePresence();
  return (
    <Tabs tabBar={(props) => <TabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" options={{ title: 'Ana Sayfa' }} />
      <Tabs.Screen name="menu" options={{ title: 'Menü' }} />
      {/* Ortadaki düğme: sekme değil, Kartım alt sayfasını açar (TabBar → CardSheet) */}
      <Tabs.Screen name="qr" options={{ title: 'QR Okut' }} />
      <Tabs.Screen name="games" options={{ title: 'Oyunlar' }} />
      <Tabs.Screen name="profile" options={{ title: 'Profil' }} />
    </Tabs>
  );
}
