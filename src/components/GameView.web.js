import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { colors } from '../theme';

// Web: oyun HTML'i iframe (srcDoc) içinde çalışır; iletişim window.postMessage ile.
const GameView = forwardRef(function GameView({ html, onMessage, onLoad }, outer) {
  const ref = useRef(null);
  useImperativeHandle(outer, () => ({
    send(msg) {
      ref.current?.contentWindow?.postMessage(JSON.stringify(msg), '*');
    },
  }));
  const cb = useRef(onMessage);
  cb.current = onMessage;
  useEffect(() => {
    const h = (e) => {
      if (e.source !== ref.current?.contentWindow) return;
      if (e.data && e.data.__serenity) cb.current(e.data.data);
    };
    window.addEventListener('message', h);
    return () => window.removeEventListener('message', h);
  }, []);
  return (
    <iframe
      ref={ref}
      title="game"
      srcDoc={html}
      style={{ border: 0, width: '100%', height: '100%', display: 'block', background: colors.forest }}
      allow="autoplay"
      onLoad={onLoad ? () => onLoad() : undefined}
    />
  );
});

export default GameView;

// Web'de ısındırılacak bir motor yok.
export function WebViewWarmup() {
  return null;
}
