import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { usePalette } from '@/lib/theme';

/** Drawn with one line, in a box of 24. */
const DRAWN = {
  journal: 'M6 3.5h12v17H6zM9 8h6M9 12h6M9 16h3.5',
  train: 'M2.5 12h2M19.5 12h2M4.5 8.5v7M7.5 6v12M16.5 6v12M19.5 8.5v7M7.5 12h9',
  scan: 'M3 7V3.5h3.5M17.5 3.5H21V7M21 17v3.5h-3.5M6.5 20.5H3V17M7 8v8M10 8v8M12.5 8v8M14.5 8v8M17 8v8',
  progress: 'M3.5 3.5v17h17M7 15.5l4-4.5 3 2.5 5.5-7',
  settings: 'M3.5 7h9M17.5 7h3M12.5 4.5h5v5h-5zM3.5 17h3M11.5 17h9M6.5 14.5h5v5h-5z',
};

/** A symbol of the bottom bar. The scanner is the one filled in: it is the shortest way to log a food. */
export function TabIcon({ name, on }: { name: keyof typeof DRAWN; on: boolean }) {
  const p = usePalette();
  const scan = name === 'scan';
  return (
    <View style={{ width: 56, height: 56, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: scan ? 52 : 32, height: scan ? 48 : 32, borderRadius: 2, alignItems: 'center', justifyContent: 'center', backgroundColor: scan ? p.accent : 'transparent' }}>
        <Svg width={scan ? 30 : 26} height={scan ? 30 : 26} viewBox="0 0 24 24" fill="none">
          <Path d={DRAWN[name]} stroke={scan ? p.accentText : on ? p.text : p.muted} strokeWidth={on && !scan ? 2 : 1.5} />
        </Svg>
      </View>
      <View style={{ position: 'absolute', bottom: scan ? 0 : 5, width: 20, height: 2, backgroundColor: on ? p.text : 'transparent' }} />
    </View>
  );
}
