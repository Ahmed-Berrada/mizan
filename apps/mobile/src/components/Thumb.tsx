import { Image } from 'expo-image';
import { View } from 'react-native';

import { FIGURES, figureOf } from '@/lib/figures';
import { usePalette, useScheme } from '@/lib/theme';

const THUMB = { width: 64, height: 48 } as const;

const ROUND = { width: 52, height: 52, borderRadius: 26, borderWidth: 1, overflow: 'hidden' } as const;

/** The movement in small; an empty space keeps the names aligned when there is none. `round`: in a white disc. */
export function Thumb({ id, round }: { id: string; round?: boolean }) {
  const scheme = useScheme();
  const p = usePalette();
  const figure = figureOf(id);
  if (round)
    return (
      <View style={[ROUND, { backgroundColor: figure ? p.paper : p.chip, borderColor: p.border }]}>
        {/* The drawing made for a light ground, whatever the theme. */}
        {figure ? <Image source={FIGURES[figure].still.light} style={{ width: '100%', height: '100%', transform: [{ scale: 1.35 }] }} contentFit="contain" accessible={false} /> : null}
      </View>
    );
  return figure ? <Image source={FIGURES[figure].still[scheme]} style={THUMB} contentFit="contain" accessible={false} /> : <View style={THUMB} />;
}
