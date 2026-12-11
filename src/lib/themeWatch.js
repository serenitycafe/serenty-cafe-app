/**
 * Tema "Sistem" iken telefonun teması değişirse (ör. akşam otomatik koyu mod), uygulama ÖNE
 * GELDİĞİNDE yeni temayla yeniden yüklenir. Arka plandayken gelen geçici görünüm olaylarına
 * (iOS, arka plana geçerken iki tema için ekran görüntüsü alır) bakılmaz: yalnız 'active' anında
 * gerçek değer okunur.
 */
import { useEffect } from 'react';
import { Appearance, AppState } from 'react-native';
import * as SystemUI from 'expo-system-ui';
import { colors, SCHEME, THEME_PREF } from '../theme';
import { reloadApp } from './prefs';

// Kök görünüm zemini (klavye açılırken, geçişlerde görünen alan) temaya uysun
SystemUI.setBackgroundColorAsync(colors.bg).catch(() => {});

export function useSystemThemeWatch() {
  useEffect(() => {
    if (THEME_PREF !== 'system') return undefined;
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      const now = Appearance.getColorScheme() === 'light' ? 'light' : 'dark';
      if (now !== SCHEME) reloadApp();
    });
    return () => sub.remove();
  }, []);
}
