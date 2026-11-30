import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';

import { ConnectionProvider } from '@/lib/connection';
import { usePalette } from '@/lib/theme';

export default function RootLayout() {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 5 * 60_000 } } }),
  );
  const p = usePalette();

  return (
    <QueryClientProvider client={queryClient}>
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
        </Stack>
      </ConnectionProvider>
    </QueryClientProvider>
  );
}
