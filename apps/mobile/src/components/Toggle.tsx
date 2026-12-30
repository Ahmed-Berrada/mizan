import { Switch, type SwitchProps } from 'react-native';

import { Body, Row } from './ui';
import { usePalette } from '@/lib/theme';

/** A switch in the colours of the app: left alone, the web one is teal. */
export function ThemedSwitch(props: SwitchProps) {
  const p = usePalette();
  // The web version paints the thumb green unless told otherwise.
  const web = { activeThumbColor: p.bg };
  return <Switch {...props} trackColor={{ false: p.border, true: p.accent }} thumbColor={props.value ? p.bg : p.muted} {...web} />;
}

/** A choice that is on or off, with its name. */
export function Toggle({ label, value, onChange, disabled }: { label: string; value: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  return (
    <Row style={{ justifyContent: 'space-between', minHeight: 44 }}>
      <Body style={{ flex: 1 }}>{label}</Body>
      <ThemedSwitch accessibilityLabel={label} value={value} disabled={disabled} onValueChange={onChange} />
    </Row>
  );
}
