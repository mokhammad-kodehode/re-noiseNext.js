import { Lora_500Medium, useFonts } from '@expo-google-fonts/lora';
import {
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
} from '@expo-google-fonts/manrope';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { engine } from '@/audio';
import { persistSession, restoreSession } from '@/state/session';
import { colors } from '@/ui/theme';

SplashScreen.preventAutoHideAsync().catch(() => undefined);

/** Deep links (e.g. /mix?…) open on top of the mixer, so "back" always has somewhere to go. */
export const unstable_settings = { initialRouteName: 'index' };

const navigationTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: colors.bg,
    card: colors.sheet,
    primary: colors.accent,
  },
};

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Lora_500Medium,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
  });
  const [sessionReady, setSessionReady] = useState(false);

  useEffect(() => {
    let stopPersisting: (() => void) | undefined;
    restoreSession(engine).finally(() => {
      stopPersisting = persistSession(engine);
      setSessionReady(true);
    });
    return () => stopPersisting?.();
  }, []);

  const ready = (fontsLoaded || fontError !== null) && sessionReady;
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);

  if (!ready) return null;

  return (
    <GestureHandlerRootView style={styles.root}>
      <ThemeProvider value={navigationTheme}>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.bg },
          }}
        >
          <Stack.Screen name="index" />
          <Stack.Screen name="library" options={{ animation: 'slide_from_right' }} />
          <Stack.Screen
            name="now-playing"
            options={{
              presentation: 'formSheet',
              sheetAllowedDetents: [0.75, 1],
              sheetGrabberVisible: true,
              sheetCornerRadius: 32,
              contentStyle: { backgroundColor: colors.sheet },
            }}
          />
          <Stack.Screen
            name="timer"
            options={{
              presentation: 'formSheet',
              sheetAllowedDetents: 'fitToContents',
              sheetGrabberVisible: true,
              sheetCornerRadius: 32,
              contentStyle: { backgroundColor: colors.sheet },
            }}
          />
          <Stack.Screen name="mix" options={{ presentation: 'modal' }} />
          {/* Full screen: dragging sounds must not fight a sheet's swipe-to-close, and it opens
              above the now-playing sheet too. */}
          <Stack.Screen name="space" options={{ presentation: 'fullScreenModal' }} />
        </Stack>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
});
