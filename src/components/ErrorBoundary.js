// =============================================================================
// ErrorBoundary — beklenmeyen render hatasında beyaz ekran yerine kurtarma ekranı
// =============================================================================
// expo-router rota hata sınırı: bir rota dosyası `export { default as ErrorBoundary }`
// ile bunu dışa aktarır; router { error, retry } verir. Hata Uygulama Sağlığı'na
// render_error (kritik) olarak gider (lib/health/telemetry reportError).
// Yalnız RENDER hatalarını yakalar; olay işleyicisi / async hatalar global
// handler'dan (installCrashReporting) gelir.
// -----------------------------------------------------------------------------
import { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import BlockingScreen from './BlockingScreen';
import { reportError } from '../lib/health/telemetry';
import { t } from '../i18n';

export default function ErrorBoundary({ error, retry }) {
  useEffect(() => {
    if (!error) return;
    // RN'de stack çoğu zaman paket satırı; componentStack hangi ekranda olduğunu söyler.
    reportError(error, { componentStack: error?.componentStack || '(expo-router ErrorBoundary)' });
  }, [error]);

  return (
    <SafeAreaProvider>
      <BlockingScreen
        icon="triangle-alert"
        title={t('Bir şeyler ters gitti')}
        message={t('Beklenmeyen bir hata oluştu. Endişelenme, kartın ve yaprakların güvende. Lütfen tekrar dene.')}
        actionTitle={t('Tekrar dene')}
        onAction={() => retry?.()}
      />
    </SafeAreaProvider>
  );
}
