import { Image } from 'expo-image';
import { View } from 'react-native';

import { FIGURES, figureOf } from '@/lib/figures';
import { useScheme } from '@/lib/theme';

const THUMB = { width: 64, height: 48 } as const;

/** The movement in small; an empty space keeps the names aligned when there is none. */
export function Thumb({ id }: { id: string }) {
  const scheme = useScheme();
  const figure = figureOf(id);
  return figure ? <Image source={FIGURES[figure].still[scheme]} style={THUMB} contentFit="contain" accessible={false} /> : <View style={THUMB} />;
}
