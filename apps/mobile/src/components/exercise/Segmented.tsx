import { Pressable, Text, View } from 'react-native';

import { radius, usePalette } from '@/lib/theme';

interface Props<T> {
  options: { value: T; label: string }[];
  /** null: none of them. */
  value: T | null;
  onChange: (value: T) => void;
  /** `tab` when it switches what is shown below. */
  role?: 'tab' | 'button';
}

/** One choice among a few, side by side in one frame. */
export function Segmented<T extends string>({ options, value, onChange, role = 'button' }: Props<T>) {
  const p = usePalette();
  return (
    <View accessibilityRole={role === 'tab' ? 'tablist' : undefined} style={{ flexDirection: 'row', borderWidth: 1, borderColor: p.border, borderRadius: radius.md, backgroundColor: p.chip, padding: 3, gap: 3 }}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole={role}
            accessibilityState={{ selected }}
            aria-selected={selected}
            onPress={() => onChange(o.value)}
            style={{ flex: 1, minHeight: 44, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: selected ? p.accent : 'transparent' }}
          >
            <Text numberOfLines={1} style={{ color: selected ? p.accentText : p.text, fontWeight: '600', fontSize: 14 }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
