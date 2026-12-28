import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { usePalette } from '@/lib/theme';

/** Our own digits, one stroke each, in a box 100 high: [width, path]. */
const GLYPHS: Record<string, readonly [number, string]> = {
  '0': [60, 'M4 30A26 28 0 0 1 56 30V70A26 28 0 0 1 4 70Z'],
  '1': [40, 'M6 22L30 3V98'],
  '2': [60, 'M5 30A25 27 0 0 1 55 30C55 48 38 60 5 97H57'],
  '3': [60, 'M7 3H53L29 40A26 29 0 1 1 4 73'],
  '4': [60, 'M43 98V3L4 73H59'],
  '5': [60, 'M52 3H12L8 47C13 39 21 36 30 36A26 31 0 1 1 4 71'],
  '6': [60, 'M46 3C28 22 13 41.7 7 54.5A26 29 0 1 0 53 54.5A26 29 0 0 0 7 54.5'],
  '7': [58, 'M3 3H55L21 98'],
  '8': [60, 'M30 3A22 23 0 0 1 30 49A22 23 0 0 1 30 3M30 49A26 24.5 0 0 1 30 98A26 24.5 0 0 1 30 49'],
  '9': [60, 'M14 98C32 79 47 59.3 53 46.5A26 29 0 1 0 7 46.5A26 29 0 0 0 53 46.5'],
  '.': [8, 'M4 93V98'],
  ',': [8, 'M5 93L3 104'],
  '+': [52, 'M26 30V78M2 54H50'],
};
const GAP = 15;

interface Props {
  text: string;
  height: number;
  /** Shrinks the number when it would be wider than this. */
  maxWidth?: number;
  weight?: number;
  color?: string;
  /** What a screen reader says. */
  label?: string;
}

/** A big number drawn with a thin line. Characters without a drawing are left out. */
export function Digits({ text, height: wanted, maxWidth = Infinity, weight = 4.4, color, label }: Props) {
  const p = usePalette();
  const glyphs = [...text].map((c) => GLYPHS[c]).filter((g) => g !== undefined);
  const width = glyphs.reduce((x, g) => x + g[0] + GAP, -GAP);
  if (width <= 0) return null;
  const height = Math.min(wanted, (maxWidth * 100) / (width + 10));
  const stroke = (weight * 100) / height;
  return (
    <View accessible accessibilityRole="text" accessibilityLabel={label ?? text} style={{ flexDirection: 'row', marginLeft: (-stroke * height) / 200 }}>
      {glyphs.map(([w, d], i) => (
        // One drawing per digit: moving shapes inside one drawing isn't supported the same way on the web.
        <Svg key={i} width={((w + GAP) * height) / 100} height={height * 1.12} viewBox={`${-stroke / 2} -6 ${w + GAP} 112`}>
          <Path d={d} fill="none" stroke={color ?? p.text} strokeWidth={stroke} strokeLinejoin="round" />
        </Svg>
      ))}
    </View>
  );
}
