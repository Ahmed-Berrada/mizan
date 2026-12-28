import { Image } from 'expo-image';
import type { StyleProp, ImageStyle } from 'react-native';

import { FIGURES, type FigureName } from '@/lib/figures';
import { useReducedMotion } from '@/lib/motion';
import { useScheme } from '@/lib/theme';

/** The man, moving. Stands still when the phone asks for reduced motion. */
export function Figure({ name, label, style }: { name: FigureName; label: string; style?: StyleProp<ImageStyle> }) {
  const scheme = useScheme();
  const still = useReducedMotion();
  const f = FIGURES[name];
  return <Image source={(still ? f.still : f.moving)[scheme]} style={[{ aspectRatio: f.ratio }, style]} contentFit="contain" accessibilityLabel={label} />;
}
