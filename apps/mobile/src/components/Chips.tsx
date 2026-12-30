import { Pressable, Text } from 'react-native';

import { Row } from './ui';
import { radius, usePalette } from '@/lib/theme';

interface Props<T> {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}

export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      aria-selected={selected}
      onPress={onPress}
      style={{ paddingHorizontal: 12, minHeight: 40, justifyContent: 'center', borderRadius: radius.sm, borderWidth: 1, borderColor: selected ? p.accent : p.line, backgroundColor: selected ? p.accent : p.bg }}
    >
      <Text style={{ color: selected ? p.accentText : p.text, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

/** One choice among a few. */
export function Chips<T extends string | number>({ options, value, onChange }: Props<T>) {
  return (
    <Row style={{ flexWrap: 'wrap', gap: 8 }}>
      {options.map((o) => (
        <Chip key={String(o.value)} label={o.label} selected={o.value === value} onPress={() => onChange(o.value)} />
      ))}
    </Row>
  );
}
