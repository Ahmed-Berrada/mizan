import { Redirect, Tabs } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';

import { ServerBanner } from '@/components/ServerBanner';
import { ScreenBanner } from '@/components/ui';
import { useConnection } from '@/lib/connection';
import { useReducedMotion } from '@/lib/motion';
import { usePalette } from '@/lib/theme';
import { t } from '@/lib/i18n';

export default function TabsLayout() {
  const { ready, conn } = useConnection();
  const p = usePalette();
  const still = useReducedMotion();

  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: p.bg }}>
        <ActivityIndicator />
      </View>
    );
  }
  if (!conn) return <Redirect href="/setup" />;

  return (
    <ScreenBanner.Provider value={<ServerBanner />}>
      <Tabs
        screenOptions={{
          headerShown: false,
          animation: still ? 'none' : 'fade',
          tabBarActiveTintColor: p.accent,
          tabBarInactiveTintColor: p.muted,
          tabBarStyle: { backgroundColor: p.bg, borderTopColor: p.border },
          tabBarIconStyle: { display: 'none' },
          tabBarLabelStyle: { fontSize: 14, fontWeight: '600', marginBottom: 10 },
        }}
      >
        <Tabs.Screen name="index" options={{ title: t('Today{tab}', { tab: '' }) }} />
        <Tabs.Screen name="scan" options={{ title: t('Scan') }} />
        <Tabs.Screen name="train" options={{ title: t('Train') }} />
        <Tabs.Screen name="progress" options={{ title: t('Progress') }} />
      </Tabs>
    </ScreenBanner.Provider>
  );
}
