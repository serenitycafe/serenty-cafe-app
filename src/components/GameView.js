import { WebView } from 'react-native-webview';
import { colors } from '../theme';

// Native: oyun HTML'i WebView içinde çalışır; oyun ↔ uygulama iletişimi postMessage ile.
export default function GameView({ html, onMessage, onLoad, onLoadError }) {
  return (
    <WebView
      source={{ html, baseUrl: 'https://serenity.local/' }}
      originWhitelist={['*']}
      onMessage={(e) => {
        try {
          onMessage(JSON.parse(e.nativeEvent.data));
        } catch {
          // yoksay
        }
      }}
      // Uygulama Sağlığı: oyun yükleme süresi / hatası (lib/health/healthOps beginGameSession)
      onLoadEnd={onLoad ? () => onLoad() : undefined}
      onError={onLoadError ? (e) => onLoadError(e?.nativeEvent?.description || 'webview_error') : undefined}
      onHttpError={onLoadError ? (e) => onLoadError(`http_${e?.nativeEvent?.statusCode}`) : undefined}
      onContentProcessDidTerminate={onLoadError ? () => onLoadError('content_process_terminated') : undefined}
      onRenderProcessGone={onLoadError ? () => onLoadError('render_process_gone') : undefined}
      javaScriptEnabled
      domStorageEnabled
      allowsInlineMediaPlayback
      mediaPlaybackRequiresUserAction={false}
      scrollEnabled={false}
      bounces={false}
      overScrollMode="never"
      showsVerticalScrollIndicator={false}
      showsHorizontalScrollIndicator={false}
      setSupportMultipleWindows={false}
      allowsBackForwardNavigationGestures={false}
      textZoom={100}
      style={{ flex: 1, backgroundColor: colors.forest }}
      containerStyle={{ backgroundColor: colors.forest }}
    />
  );
}
