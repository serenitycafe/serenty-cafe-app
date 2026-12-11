import { forwardRef, memo, useImperativeHandle, useRef } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';
import { colors } from '../theme';

// İlk WebView örneği pahalıdır (Android'de Chromium, iOS'ta WebKit süreci ayağa kalkar).
// Oyunlar sekmesinde görünmez, boş bir WebView açık tutulur; oyuna girince motor zaten sıcaktır.
export const WebViewWarmup = memo(function WebViewWarmup() {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', width: 1, height: 1, opacity: 0, overflow: 'hidden' }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <WebView source={{ html: '<html><body></body></html>' }} style={{ width: 1, height: 1 }} javaScriptEnabled={false} />
    </View>
  );
});

// Native: oyun HTML'i WebView içinde çalışır; oyun ↔ uygulama iletişimi postMessage ile.
// ref.send({ type: 'bg' | 'fg' | 'pause' }) → oyun kabuğundaki window.__host
const GameView = forwardRef(function GameView({ html, onMessage, onLoad, onLoadError }, ref) {
  const web = useRef(null);
  useImperativeHandle(ref, () => ({
    send(msg) {
      web.current?.injectJavaScript(`window.__host&&window.__host(${JSON.stringify(msg)});true;`);
    },
  }));
  return (
    <WebView
      ref={web}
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
      // Canvas oyunları GPU katmanında çizilsin (Android); sayfa önbelleğe gerek yok
      androidLayerType="hardware"
      cacheEnabled={false}
      incognito={false}
      style={{ flex: 1, backgroundColor: colors.forest }}
      containerStyle={{ backgroundColor: colors.forest }}
    />
  );
});

export default GameView;
