import {
  HankenGrotesk_400Regular,
  HankenGrotesk_500Medium,
  HankenGrotesk_600SemiBold,
  HankenGrotesk_700Bold,
  useFonts,
} from '@expo-google-fonts/hanken-grotesk';
import { QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { queryClient } from '@/app-config/queryClient';
import { DialogoProvider } from '@/components/dialogo';
import { SessionProvider } from '@/features/auth/session';
import { TripDraftProvider } from '@/features/trips/tripDraft';
import '@/services/location/backgroundTask';
import { PushNotificaciones } from '@/services/notifications/PushNotificaciones';
import { RealtimeProvider } from '@/services/realtime/realtime';
import { colors } from '@/theme/tokens';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fuentesListas, errorFuentes] = useFonts({
    HankenGrotesk_400Regular,
    HankenGrotesk_500Medium,
    HankenGrotesk_600SemiBold,
    HankenGrotesk_700Bold,
  });

  useEffect(() => {
    // Si las fuentes fallan, se sigue con la fuente del sistema.
    if (fuentesListas || errorFuentes) void SplashScreen.hideAsync();
  }, [fuentesListas, errorFuentes]);

  if (!fuentesListas && !errorFuentes) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <DialogoProvider>
            <SessionProvider>
              <RealtimeProvider>
                <TripDraftProvider>
                  <StatusBar style="dark" />
                  <PushNotificaciones />
                  <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.surface } }} />
                </TripDraftProvider>
              </RealtimeProvider>
            </SessionProvider>
          </DialogoProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
