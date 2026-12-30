import { Redirect, Tabs } from 'expo-router';
import { View } from 'react-native';

import { TabIcon } from '@/components/TabIcon';
import { ServerBanner } from '@/components/ServerBanner';
import { ScreenBanner, Spinner } from '@/components/ui';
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
        <Spinner />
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
          tabBarActiveTintColor: p.accentInk,
          tabBarInactiveTintColor: p.muted,
          tabBarShowLabel: false,
          tabBarStyle: { backgroundColor: p.bg, borderTopColor: p.border, height: 64 },
          tabBarIconStyle: { width: 56, height: 56 },
        }}
      >
        <Tabs.Screen name="index" options={{ title: t('Today{tab}', { tab: '' }), tabBarAccessibilityLabel: t('Today{tab}', { tab: '' }), tabBarIcon: ({ focused }) => <TabIcon name="journal" on={focused} /> }} />
        <Tabs.Screen name="train" options={{ title: t('Train'), tabBarAccessibilityLabel: t('Train'), tabBarIcon: ({ focused }) => <TabIcon name="train" on={focused} /> }} />
        <Tabs.Screen name="scan" options={{ title: t('Scan'), tabBarAccessibilityLabel: t('Scan'), tabBarIcon: ({ focused }) => <TabIcon name="scan" on={focused} /> }} />
        <Tabs.Screen name="progress" options={{ title: t('Progress'), tabBarAccessibilityLabel: t('Progress'), tabBarIcon: ({ focused }) => <TabIcon name="progress" on={focused} /> }} />
        <Tabs.Screen name="settings" options={{ title: t('Settings'), tabBarAccessibilityLabel: t('Settings'), tabBarIcon: ({ focused }) => <TabIcon name="settings" on={focused} /> }} />
      </Tabs>
    </ScreenBanner.Provider>
  );
}
