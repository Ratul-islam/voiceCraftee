import '@/global.css';

import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useThemeColor } from 'heroui-native';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';

import { LaunchScreen } from '@/components/ui/launch-screen';
import { useAuthStore } from '@/features/auth/store/auth.store';
import { withCrashReports } from '@/lib/crash-reports';
import { applyStoredTheme } from '@/lib/theme';
import { AppProviders } from '@/providers/app-providers';

SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ fade: true, duration: 250 });
applyStoredTheme();

// A screen that fails to draw shows this instead of closing the app
export { CrashScreen as ErrorBoundary } from '@/components/ui/crash-screen';

export default withCrashReports(RootLayout);

function RootLayout() {
  return (
    <AppProviders>
      <StatusBar style="auto" />
      <RootNavigator />
    </AppProviders>
  );
}

function RootNavigator() {
  const status = useAuthStore((s) => s.status);
  const hydrate = useAuthStore((s) => s.hydrate);
  const background = useThemeColor('background');

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  // The intro plays over the app on every start, and fades away once the session is back
  const [introDone, setIntroDone] = useState(false);
  const hideSplash = useCallback(() => void SplashScreen.hideAsync(), []);
  const endIntro = useCallback(() => setIntroDone(true), []);
  const intro = introDone ? null : <LaunchScreen ready={status !== 'loading'} onShown={hideSplash} onDone={endIntro} />;

  // The stored session is being restored
  if (status === 'loading') return <View style={{ flex: 1, backgroundColor: background }}>{intro}</View>;

  const isSignedIn = status === 'signedIn';

  return (
    <>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: background } }}>
        <Stack.Protected guard={isSignedIn}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        <Stack.Protected guard={!isSignedIn}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
        {/* Readable signed in or out (e.g. before creating an account) */}
        <Stack.Screen name="legal/[doc]" />
      </Stack>
      {intro}
    </>
  );
}
