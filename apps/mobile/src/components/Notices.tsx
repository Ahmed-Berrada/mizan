import { useSyncExternalStore } from 'react';
import { Pressable, Text } from 'react-native';

import { clearNotice, getNotice, subscribeNotice } from '@/lib/notify';
import { radius, space, usePalette } from '@/lib/theme';

export function Notices() {
  const p = usePalette();
  const notice = useSyncExternalStore(subscribeNotice, getNotice, getNotice);
  if (!notice) return null;
  const color = notice.kind === 'error' ? p.danger : p.accent;
  return (
    <Pressable
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      onPress={clearNotice}
      style={{ position: 'absolute', top: space.sm, left: space.lg, right: space.lg, zIndex: 10, borderWidth: 1, borderColor: color, borderRadius: radius.sm, backgroundColor: p.card, padding: space.md }}
    >
      <Text style={{ color, fontWeight: '600', textAlign: 'center' }}>{notice.message}</Text>
    </Pressable>
  );
}
