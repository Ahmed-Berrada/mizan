import { Tap } from './Tap';
import { Body } from './ui';
import { usePalette } from '@/lib/theme';

/** One step back or forward: a photo, a weigh-in. */
export function Arrow({ label, text, disabled, onPress }: { label: string; text: string; disabled: boolean; onPress: () => void }) {
  const p = usePalette();
  return (
    <Tap accessibilityLabel={label} disabled={disabled} onPress={onPress} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
      <Body style={{ color: disabled ? p.border : p.accentInk, fontSize: 26, lineHeight: 30 }}>{text}</Body>
    </Tap>
  );
}
