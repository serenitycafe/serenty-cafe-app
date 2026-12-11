/**
 * Bildirim altyapısı: ön planda gösterim ayarı, Android kanalı ve bağlam içinde izin isteme.
 * İzin açılışta değil, kullanıcı bir değeri olduğunu gördüğünde istenir (ör. ilk yaprak, bildirim ayarı).
 */
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

let configured = false;

export function configureNotifications() {
  if (configured || Platform.OS === 'web') return;
  configured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
  if (Platform.OS === 'android') {
    // Kanal kimliği sunucuyla AYNI (supabase/functions/_shared/push.ts → ANDROID_CHANNEL).
    Notifications.setNotificationChannelAsync('default', {
      name: 'Serenity Cafe',
      importance: 6, // AndroidImportance.HIGH (heads-up)
      vibrationPattern: [0, 200, 120, 200],
      lightColor: '#2D5925',
      lockscreenVisibility: 1, // AndroidNotificationVisibility.PUBLIC
    }).catch(() => {});
  }
}

export async function ensureNotificationPermission() {
  if (Platform.OS === 'web') return false;
  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    if (!current.canAskAgain) return false;
    const next = await Notifications.requestPermissionsAsync();
    return next.granted;
  } catch {
    return false;
  }
}
