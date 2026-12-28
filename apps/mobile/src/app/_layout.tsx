import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';

import { LockGate } from '@/components/LockGate';
import { ConnectionProvider } from '@/lib/connection';
import '@/lib/platform-setup';
import { usePalette } from '@/lib/theme';

export default function RootLayout() {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 5 * 60_000 } } }),
  );
  const p = usePalette();

  return (
    <QueryClientProvider client={queryClient}>
      <LockGate>
      <ConnectionProvider>
        <StatusBar style="auto" />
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
          <Stack.Screen name="search" options={{ title: 'Search' }} />
          <Stack.Screen name="add" options={{ title: 'Add food', presentation: 'modal' }} />
          <Stack.Screen name="log/[code]" options={{ title: 'Log', presentation: 'modal' }} />
          <Stack.Screen name="entry/[id]" options={{ title: 'Entry', presentation: 'modal' }} />
          <Stack.Screen name="targets" options={{ title: 'Targets', presentation: 'modal' }} />
          <Stack.Screen name="profile" options={{ title: 'Profile and goal', presentation: 'modal' }} />
          <Stack.Screen name="health" options={{ title: 'Health data' }} />
          <Stack.Screen name="workout/[id]" options={{ title: 'Workout' }} />
          <Stack.Screen name="routine/[id]" options={{ title: 'Routine', presentation: 'modal' }} />
          <Stack.Screen name="recipe/[id]" options={{ title: 'Recipe', presentation: 'modal' }} />
          <Stack.Screen name="exercise/[id]" options={{ title: '' }} />
        </Stack>
      </ConnectionProvider>
      </LockGate>
    </QueryClientProvider>
  );
}
