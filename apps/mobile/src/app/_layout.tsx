import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';

import { LockGate } from '@/components/LockGate';
import { ConnectionProvider, useConnection } from '@/lib/connection';
import '@/lib/platform-setup';
import { usePalette, useScheme } from '@/lib/theme';

/** Opening a screen directly must not render it before the pairing is read from the phone. */
function WhenReady({ children }: { children: ReactNode }) {
  const { ready } = useConnection();
  if (ready) return children;
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <ActivityIndicator />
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
    document.body.style.background = p.bg;
    document.documentElement.style.colorScheme = scheme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', p.bg);
  }, [p.bg, scheme]);

  return (
    <QueryClientProvider client={queryClient}>
      <LockGate>
      <ConnectionProvider>
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        <WhenReady>
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: p.bg },
            headerTintColor: p.text,
            headerShadowVisible: false,
            contentStyle: { backgroundColor: p.bg },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="setup" options={{ title: 'Connect', headerBackVisible: false }} />
          <Stack.Screen name="unlock" options={{ title: 'Unlock', presentation: 'modal' }} />
          <Stack.Screen name="product/[code]" options={{ title: '' }} />
          <Stack.Screen name="care/index" options={{ title: 'My products' }} />
          <Stack.Screen name="care/[id]" options={{ title: '' }} />
          <Stack.Screen name="care/edit" options={{ title: 'Cosmetic', presentation: 'modal' }} />
          <Stack.Screen name="search" options={{ title: 'Search' }} />
          <Stack.Screen name="history" options={{ title: 'Scan history', headerBackTitle: 'Back' }} />
          <Stack.Screen name="add" options={{ title: 'Add food', presentation: 'modal' }} />
          <Stack.Screen name="log/[code]" options={{ title: 'Log', presentation: 'modal' }} />
          <Stack.Screen name="entry/[id]" options={{ title: 'Entry', presentation: 'modal' }} />
          <Stack.Screen name="targets" options={{ title: 'Targets', presentation: 'modal' }} />
          <Stack.Screen name="profile" options={{ title: 'Profile and goal', presentation: 'modal' }} />
          <Stack.Screen name="settings" options={{ title: 'Settings' }} />
          <Stack.Screen name="health" options={{ title: 'Health data' }} />
          <Stack.Screen name="apple-watch" options={{ title: 'Apple Watch' }} />
          <Stack.Screen name="photos" options={{ title: 'Photos' }} />
          <Stack.Screen name="workout/[id]" options={{ title: 'Workout' }} />
          <Stack.Screen name="routine/[id]" options={{ title: 'Routine', presentation: 'modal' }} />
          <Stack.Screen name="recipe/[id]" options={{ title: 'Recipe', presentation: 'modal' }} />
          <Stack.Screen name="exercise/[id]" options={{ title: '' }} />
        </Stack>
        </WhenReady>
      </ConnectionProvider>
      </LockGate>
    </QueryClientProvider>
  );
}
