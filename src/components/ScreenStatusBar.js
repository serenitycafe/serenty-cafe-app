import { StatusBar } from 'expo-status-bar';
import { useIsFocused } from 'expo-router';

/**
 * Ekrana özel durum çubuğu (saat, pil). Yalnız ekran ODAKTAYKEN uygulanır.
 * Düz <StatusBar> ekran yığında arkada kalsa da etkisini sürdürür: koyu zeminli bir ekranın (çark,
 * QR, fal…) üstüne açık zeminli bir sayfa açılınca saat beyaz-üstüne-beyaz kalırdı. Burada ekran
 * odağı kaybedince kayıt kalkar ve kök layout'un varsayılanı (koyu simgeler) geri gelir.
 */
export default function ScreenStatusBar(props) {
  const focused = useIsFocused();
  return focused ? <StatusBar {...props} /> : null;
}
