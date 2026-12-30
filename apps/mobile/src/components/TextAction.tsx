import { Text } from 'react-native';

import { Tap } from './Tap';
import { usePalette } from '@/lib/theme';

/** A quiet action written as a word, with a finger-sized target. */
export function TextAction({ label, text = label, onPress, danger, disabled }: { label: string; text?: string; onPress: () => unknown; danger?: boolean; disabled?: boolean }) {
  const p = usePalette();
  return (
    <Tap accessibilityLabel={label} disabled={disabled} onPress={onPress} style={{ minHeight: 44, minWidth: 44, justifyContent: 'center', opacity: disabled ? 0.4 : 1 }}>
      <Text style={{ color: danger ? p.danger : p.accentInk, fontSize: 15, fontWeight: '600' }}>{text}</Text>
    </Tap>
  );
}
