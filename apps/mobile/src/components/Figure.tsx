import { Image } from 'expo-image';
import { useState } from 'react';
import type { ImageStyle, StyleProp } from 'react-native';

import { FIGURES, type FigureName } from '@/lib/figures';

/** Milon in the middle of the exercise, as a still image. */
export function Figure({ name, label, style }: { name: FigureName; label: string; style?: StyleProp<ImageStyle> }) {
  // Offline before the images are stored: show nothing broken.
  const [failed, setFailed] = useState<FigureName | null>(null);
  if (failed === name) return null;
  return <Image onError={() => setFailed(name)} source={FIGURES[name].still} style={[{ aspectRatio: 1 }, style]} contentFit="contain" accessible={label !== ''} accessibilityLabel={label} />;
}
