import { Image } from 'expo-image';
import { View } from 'react-native';

import { FIGURES, figureOf } from '@/lib/figures';
import { usePalette } from '@/lib/theme';

const ROUND = { width: 52, height: 52, borderRadius: 26, borderWidth: 1, overflow: 'hidden', padding: 4 } as const;

/** The movement in small, in a white disc; an empty one keeps the names aligned when there is none. */
export function Thumb({ id }: { id: string }) {
  const p = usePalette();
  const figure = figureOf(id);
  return (
    <View style={[ROUND, { backgroundColor: figure ? p.paper : p.chip, borderColor: p.border }]}>
      {figure ? <Image source={FIGURES[figure].still} style={{ width: '100%', height: '100%' }} contentFit="contain" accessible={false} /> : null}
    </View>
  );
}
