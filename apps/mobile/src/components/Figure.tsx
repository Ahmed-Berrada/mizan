import { Image } from 'expo-image';
import { useState } from 'react';
import type { StyleProp, ImageStyle } from 'react-native';

import { FIGURES, type FigureName } from '@/lib/figures';
import { useReducedMotion } from '@/lib/motion';
import { useScheme, type Scheme } from '@/lib/theme';

/** The man, moving. Stands still when the phone asks for reduced motion. */
export function Figure({ name, label, style, on }: { name: FigureName; label: string; style?: StyleProp<ImageStyle>; /** The drawing made for this ground, when it is not the theme's. */ on?: Scheme }) {
  const theme = useScheme();
  const scheme = on ?? theme;
  const still = useReducedMotion();
  const f = FIGURES[name];
  // Offline before the figures are stored: the still image may be there, else show nothing broken.
  const [failed, setFailed] = useState<{ name: FigureName; times: number } | null>(null);
  const times = failed?.name === name ? failed.times : 0;
  if (times > 1) return null;
  return <Image onError={() => setFailed({ name, times: times + 1 })} source={(still || times > 0 ? f.still : f.moving)[scheme]} style={[{ aspectRatio: f.ratio }, style]} contentFit="contain" accessibilityLabel={label} />;
}
