import { WebView } from 'react-native-webview';
import { colors } from '../theme';

// Native: oyun HTML'i WebView içinde çalışır; oyun ↔ uygulama iletişimi postMessage ile.
export default function GameView({ html, onMessage }) {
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
