import { Redirect, useLocalSearchParams } from 'expo-router';

// Uygulama kasiyere kod göstermez; tüm işlemler kasadaki QR'ı okutarak yapılır.
// Eski bağlantılar için ince yönlendirme: /card → /scan, /card?mode=redeem → /scan?mode=redeem
export default function CardRedirect() {
  const { mode } = useLocalSearchParams();
  return <Redirect href={mode === 'redeem' ? { pathname: '/scan', params: { mode: 'redeem' } } : '/scan'} />;
}
