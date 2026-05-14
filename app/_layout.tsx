import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import 'react-native-reanimated';

import { InternetStabilityProvider } from '@/contexts/InternetStabilityContext';

export default function RootLayout() {
  return (
    <InternetStabilityProvider>
      <Stack>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="webview" options={{ headerShown: false }} />
      </Stack>
      <StatusBar style="auto" />
    </InternetStabilityProvider>
  );
}
