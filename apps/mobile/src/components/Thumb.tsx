import { Image } from 'expo-image';
import { View } from 'react-native';

import { FIGURES, figureOf } from '@/lib/figures';
import { radius, usePalette } from '@/lib/theme';

const BOX = { width: 52, height: 52, borderRadius: radius.sm, overflow: 'hidden', padding: 2 } as const;

/** The movement in small; an empty square keeps the names aligned when there is none. */
export function Thumb({ id }: { id: string }) {
  const p = usePalette();
  const figure = figureOf(id);
  return (
    <View style={[BOX, { backgroundColor: figure ? 'transparent' : p.chip }]}>
      {figure ? <Image source={FIGURES[figure].still} style={{ width: '100%', height: '100%' }} contentFit="contain" accessible={false} /> : null}
    </View>
  );
}
