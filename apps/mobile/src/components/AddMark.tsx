import { View } from 'react-native';

import { radius, usePalette } from '@/lib/theme';

/** The square of a "+", drawn: what holds it is pressed. `done` turns it into a tick, `strong` fills it. */
export function AddMark({ done, strong }: { done?: boolean; strong?: boolean }) {
  const p = usePalette();
  const filled = done || strong;
  const ink = filled ? p.accentText : p.text;
  return (
    <View style={{ width: 44, height: 44, borderWidth: 1, borderRadius: radius.sm, borderColor: filled ? p.accent : p.line, backgroundColor: filled ? p.accent : p.bg, alignItems: 'center', justifyContent: 'center' }}>
      {done ? (
        <View style={{ width: 8, height: 16, marginTop: -3, borderRightWidth: 2, borderBottomWidth: 2, borderColor: ink, transform: [{ rotate: '45deg' }] }} />
      ) : (
        <>
          <View style={{ position: 'absolute', width: 16, height: 1.5, backgroundColor: ink }} />
          <View style={{ position: 'absolute', width: 1.5, height: 16, backgroundColor: ink }} />
        </>
      )}
    </View>
  );
}
