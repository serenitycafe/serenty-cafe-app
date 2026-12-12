// GEÇİCİ (iPad ekran denetimi) — silinecek
import { useEffect } from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { signInWithPassword } from '../services/auth';

export default function DevLogin() {
  useEffect(() => {
    signInWithPassword('playreview@serenitycafetr.com', 'Sc-K4fGSd0Gt9LgYZ!')
      .then(() => setTimeout(() => router.replace('/(tabs)'), 1500))
      .catch((e) => console.warn('devlogin', e?.message));
  }, []);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <Text>devlogin…</Text>
    </View>
  );
}
