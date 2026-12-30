import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { useTween } from '@/lib/motion';

/** Comes in with a short fade and rise; at once with reduced motion. */
export function Appear({ children, rise = 8, ms = 220, delay = 0, style }: { children: ReactNode; rise?: number; ms?: number; /** To bring the parts of a screen in one after the other. */ delay?: number; style?: StyleProp<ViewStyle> }) {
  const shown = useTween(1, { from: 0, ms, delay });
  // Nothing left on the view once it is in place.
  return <View style={[style, shown < 1 ? { opacity: shown, transform: [{ translateY: (1 - shown) * rise }] } : null]}>{children}</View>;
}
