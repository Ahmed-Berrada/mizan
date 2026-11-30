import { Text, View } from 'react-native';

import { radius, usePalette } from '@/lib/theme';

export function MacroBar({ label, value, target, unit }: { label: string; value: number; target: number | null; unit: string }) {
  const p = usePalette();
  const ratio = target ? Math.min(value / target, 1.2) : 0;
  const over = target !== null && value > target * 1.05;
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={{ color: p.text, fontWeight: '600' }}>{label}</Text>
        <Text style={{ color: p.muted }}>
          {Math.round(value)}
          {target ? ` / ${target}` : ''} {unit}
        </Text>
      </View>
      <View style={{ height: 8, borderRadius: radius.sm, backgroundColor: p.border, overflow: 'hidden' }}>
        <View style={{ width: `${Math.min(ratio, 1) * 100}%`, height: '100%', backgroundColor: over ? '#F09A36' : p.accent }} />
      </View>
    </View>
  );
}
