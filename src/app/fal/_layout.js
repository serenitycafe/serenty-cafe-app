// Fal akışı: merkez (index) → kahve falı (coffee) / tarot (tarot) → yorum ([id]).
import { Stack } from 'expo-router';
import { colors } from '../../theme';

export default function FalLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: 'slide_from_right' }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="coffee" options={{ animation: 'slide_from_bottom', gestureEnabled: false, contentStyle: { backgroundColor: colors.forest } }} />
      <Stack.Screen name="tarot" options={{ animation: 'slide_from_bottom', gestureEnabled: false, contentStyle: { backgroundColor: colors.forest } }} />
      <Stack.Screen name="[id]" />
    </Stack>
  );
}
