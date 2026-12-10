// Her rota değişiminde Uygulama Sağlığı ekran izi + (örneklemli) geçiş süresi.
// Kök layout'ta BİR KEZ çağrılır; ekranların tek tek bildirmesi gerekmez.
import { usePathname } from 'expo-router';
import { useEffect, useRef } from 'react';
import { setScreen } from './crashLog';
import { recordRouteChange } from './healthPerf';

// "/" → home, "/game/kahve" → game/kahve (expo-router grup adları pathname'de yer almaz)
export function screenNameFor(pathname) {
  if (!pathname || pathname === '/') return 'home';
  return pathname.replace(/^\//, '');
}

export function useScreenTracking() {
  const pathname = usePathname();
  const last = useRef(null);
  useEffect(() => {
    const screen = screenNameFor(pathname);
    if (screen === last.current) return;
    const from = last.current;
    last.current = screen;
    setScreen(screen, from || undefined);
    recordRouteChange(screen);
  }, [pathname]);
}
