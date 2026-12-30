import { useSyncExternalStore } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Tap } from './Tap';
import { clearNotice, getNotice, subscribeNotice } from '@/lib/notify';
import { radius, space, usePalette } from '@/lib/theme';

export function Notices() {
  const p = usePalette();
  const notice = useSyncExternalStore(subscribeNotice, getNotice, getNotice);
  if (!notice) return null;
  const color = notice.kind === 'error' ? p.danger : p.accentInk;
  const { action } = notice;
  if (action) {
    // At the bottom, within reach of the thumb, and clear of the header.
    return (
      <View
        accessibilityLiveRegion="polite"
        style={{ position: 'absolute', bottom: space.sm, left: space.lg, right: space.lg, zIndex: 10, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: color, borderRadius: radius.sm, backgroundColor: p.card, paddingLeft: space.md }}
      >
        <Text accessibilityRole="alert" style={{ flex: 1, color: p.text, fontWeight: '600' }}>
          {notice.message}
        </Text>
        <Tap
          onPress={() => {
            clearNotice();
            return action.run();
          }}
          style={{ minHeight: 48, minWidth: 64, paddingHorizontal: space.md, justifyContent: 'center', alignItems: 'center' }}
        >
          <Text style={{ color: p.accentInk, fontWeight: '700', textDecorationLine: 'underline' }}>{action.label}</Text>
        </Tap>
      </View>
    );
  }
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
