import { Switch } from 'react-native';

import { Body, Row } from './ui';
import { usePalette } from '@/lib/theme';

/** A choice that is on or off, with its name. */
export function Toggle({ label, value, onChange, disabled }: { label: string; value: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  const p = usePalette();
  // The web version paints the thumb green unless told otherwise.
  const web = { activeThumbColor: p.bg };
  return (
    <Row style={{ justifyContent: 'space-between', minHeight: 44 }}>
      <Body style={{ flex: 1 }}>{label}</Body>
      <Switch accessibilityLabel={label} value={value} disabled={disabled} onValueChange={onChange} trackColor={{ false: p.border, true: p.accent }} thumbColor={value ? p.bg : p.muted} {...web} />
    </Row>
  );
}
