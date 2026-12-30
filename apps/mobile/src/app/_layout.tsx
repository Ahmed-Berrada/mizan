import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, type ReactNode } from 'react';
import { Platform, View } from 'react-native';

import { Asked } from '@/components/Asked';
import { Spinner } from '@/components/ui';
import { LockGate } from '@/components/LockGate';
import { ConnectionProvider, useConnection } from '@/lib/connection';
import '@/lib/platform-setup';
import { usePalette, useScheme } from '@/lib/theme';
import { language, t } from '@/lib/i18n';

/** Opening a screen directly must not render it before the pairing is read from the phone. */
function WhenReady({ children }: { children: ReactNode }) {
  const { ready } = useConnection();
  if (ready) return children;
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <Spinner />
    </View>
  );
}

export default function RootLayout() {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 5 * 60_000 } } }),
  );
  const p = usePalette();
  const scheme = useScheme();

  // On the web the page around the app and the browser bar follow the chosen colours too.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    document.documentElement.lang = language();
    document.body.style.background = p.bg;
    document.documentElement.style.colorScheme = scheme;
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', p.bg));
    document.documentElement.style.accentColor = p.accent;
  }, [p.bg, p.accent, scheme]);

  return (
    <QueryClientProvider client={queryClient}>
      <LockGate>
      <ConnectionProvider>
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        <WhenReady>
        <Asked />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: p.bg },
            headerTintColor: p.text,
            headerShadowVisible: false,
            contentStyle: { backgroundColor: p.bg },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="setup" options={{ title: t('Connect'), headerBackVisible: false }} />
          <Stack.Screen name="unlock" options={{ title: t('Unlock'), presentation: 'modal' }} />
          <Stack.Screen name="product/[code]" options={{ title: '' }} />
          <Stack.Screen name="care/index" options={{ title: t('My products') }} />
          <Stack.Screen name="care/[id]" options={{ title: '' }} />
          <Stack.Screen name="care/edit" options={{ title: t('Cosmetic'), presentation: 'modal' }} />
          <Stack.Screen name="search" options={{ title: t('Search') }} />
          <Stack.Screen name="history" options={{ title: t('Scan history'), headerBackTitle: t('Back') }} />
          <Stack.Screen name="add" options={{ title: t('Add food'), presentation: 'modal' }} />
          <Stack.Screen name="meal-scan" options={{ title: t('Scan'), presentation: 'modal' }} />
          <Stack.Screen name="voice" options={{ title: t('Dictate'), presentation: 'modal' }} />
          <Stack.Screen name="log/[code]" options={{ title: t('Log'), presentation: 'modal' }} />
          <Stack.Screen name="entry/[id]" options={{ title: t('Entry'), presentation: 'modal' }} />
          <Stack.Screen name="ask" options={{ title: '', presentation: 'modal' }} />
          <Stack.Screen name="targets" options={{ title: t('Targets'), presentation: 'modal' }} />
          <Stack.Screen name="profile" options={{ title: t('Profile and goal'), presentation: 'modal' }} />
          <Stack.Screen name="health" options={{ title: t('Health data') }} />
          <Stack.Screen name="apple-watch" options={{ title: t('Apple Watch') }} />
          <Stack.Screen name="photos" options={{ title: t('Photos') }} />
          <Stack.Screen name="workout/[id]" options={{ title: t('Workout') }} />
          <Stack.Screen name="routine/[id]" options={{ title: t('Routine'), presentation: 'modal' }} />
          <Stack.Screen name="recipe/[id]" options={{ title: t('Recipe'), presentation: 'modal' }} />
          <Stack.Screen name="exercise/[id]" options={{ title: '' }} />
        </Stack>
        </WhenReady>
      </ConnectionProvider>
      </LockGate>
    </QueryClientProvider>
  );
}
