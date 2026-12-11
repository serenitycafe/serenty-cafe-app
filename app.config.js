/**
 * app.json'u temel alır; yalnızca derleme anında okunan değerleri ortam değişkenlerinden ekler.
 * - EAS_PROJECT_ID: Expo push token'ı için gerekir (app.json → extra.eas.projectId yoksa). Gizli değildir.
 *   `npx eas-cli@latest init` app.json'a projectId yazarsa bu değişken gerekmez.
 * - GOOGLE_IOS_URL_SCHEME: Google ile giriş (iOS) için ters çevrilmiş iOS istemci kimliği
 *   (com.googleusercontent.apps.XXXX). Tanımlı değilse Google yerel eklentisi eklenmez, iOS'ta Google düğmesi gizlenir.
 * Supabase adresi/anahtarı EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY ile pakete girer (.env.example).
 */
const fs = require('fs');
const path = require('path');

/**
 * Firebase Cloud Messaging (Android push — Expo Push Service FCM v1 ile teslim eder): google-services.json.
 * - EAS Build: dosyayı "file" türünde ortam değişkeni olarak yükleyin →
 *   `npx eas-cli@latest env:create --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --visibility secret`
 * - Yerel derleme: proje köküne google-services.json koymanız yeterli.
 * Dosya yoksa Android derlemesi yine çalışır, yalnızca push token'ı alınamaz (uygulama sessizce geçer).
 */
function googleServicesFile() {
  const fromEnv = process.env.GOOGLE_SERVICES_JSON;
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv;
  const local = path.join(process.cwd(), 'google-services.json');
  if (fs.existsSync(local)) return './google-services.json';
  if (process.env.EAS_BUILD_PLATFORM === 'android') {
    console.warn('[app.config] google-services.json bulunamadı: Android push bildirimleri (FCM) bu derlemede çalışmaz.');
  }
  return undefined;
}

module.exports = ({ config }) => {
  const easProjectId = config.extra?.eas?.projectId ?? process.env.EAS_PROJECT_ID;
  const gsf = googleServicesFile();
  const googleIosScheme = process.env.GOOGLE_IOS_URL_SCHEME;
  const plugins = [...(config.plugins ?? [])].filter((p) => (Array.isArray(p) ? p[0] : p) !== '@react-native-google-signin/google-signin');
  if (googleIosScheme && /^com\.googleusercontent\.apps\.[\w-]+$/.test(googleIosScheme)) {
    plugins.push(['@react-native-google-signin/google-signin', { iosUrlScheme: googleIosScheme }]);
  } else if (process.env.EAS_BUILD_PLATFORM === 'ios') {
    console.warn('[app.config] GOOGLE_IOS_URL_SCHEME tanımlı değil: iOS derlemesinde Google ile giriş kapalı.');
  }
  return {
    ...config,
    android: { ...config.android, ...(gsf ? { googleServicesFile: gsf } : null) },
    plugins,
    extra: { ...config.extra, ...(easProjectId ? { eas: { ...config.extra?.eas, projectId: easProjectId } } : null) },
  };
};
