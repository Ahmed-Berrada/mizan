import type { Per100g } from '@mizan/core';
import { View } from 'react-native';

import { Body, Row } from './ui';

const ROWS: { key: keyof Per100g; label: string; unit: string }[] = [
  { key: 'kcal', label: 'Energy', unit: 'kcal' },
  { key: 'protein', label: 'Protein', unit: 'g' },
  { key: 'carbs', label: 'Carbohydrates', unit: 'g' },
  { key: 'sugars', label: '  of which sugars', unit: 'g' },
  { key: 'fat', label: 'Fat', unit: 'g' },
  { key: 'satFat', label: '  of which saturated', unit: 'g' },
  { key: 'fiber', label: 'Fibre', unit: 'g' },
  { key: 'salt', label: 'Salt', unit: 'g' },
];

export function NutrientTable({ per100g, kcal }: { per100g: Per100g; kcal: number | null }) {
  return (
    <View style={{ gap: 6 }}>
      {ROWS.map(({ key, label, unit }) => {
        const value = key === 'kcal' ? kcal : per100g[key];
        return (
          <Row key={key} style={{ justifyContent: 'space-between' }}>
            <Body muted={label.startsWith('  ')}>{label.trim()}</Body>
            <Body>{value === null ? '—' : `${Math.round(value * 10) / 10} ${unit}`}</Body>
          </Row>
        );
      })}
    </View>
  );
}
