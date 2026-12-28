import type { ReactNode } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

import { useAction } from '@/lib/useAction';

type Props = Omit<PressableProps, 'onPress' | 'style' | 'children'> & {
  onPress: () => unknown;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
};

/** A pressable row, link or symbol: same guard and error handling as `Button`. */
export function Tap({ onPress, style, children, disabled, ...rest }: Props) {
  const { busy, run } = useAction();
  return (
    <Pressable
      accessibilityRole="button"
      {...rest}
      disabled={disabled || busy}
      onPress={() => void run(onPress)}
      style={({ pressed }) => [style, { opacity: busy ? 0.5 : pressed ? 0.7 : 1 }]}
    >
      {children}
    </Pressable>
  );
}
