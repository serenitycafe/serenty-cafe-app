import { Redirect } from 'expo-router';

// Yer tutucu sekme: TabBar ortadaki "QR Okut" düğmesinde bu rotaya hiç gitmez, CardSheet'i açar.
// Yalnızca doğrudan bağlantıyla (/qr) gelinirse okutma ekranına yönlendirir.
export default function QrTab() {
  return <Redirect href="/scan" />;
}
