import type { Per100g } from '@mizan/core';
import { View } from 'react-native';

import { Body, Row } from './ui';
import { msg, num, t } from '@/lib/i18n';

const ROWS: { key: keyof Per100g; label: string; unit: string; sub?: boolean }[] = [
  { key: 'kcal', label: msg('Energy'), unit: 'kcal' },
  { key: 'protein', label: msg('Protein'), unit: 'g' },
  { key: 'carbs', label: msg('Carbohydrates'), unit: 'g' },
  { key: 'sugars', label: msg('of which sugars'), sub: true, unit: 'g' },
  { key: 'fat', label: msg('Fat'), unit: 'g' },
  { key: 'satFat', label: msg('of which saturated'), sub: true, unit: 'g' },
  { key: 'fiber', label: msg('Fibre'), unit: 'g' },
  { key: 'salt', label: msg('Salt'), unit: 'g' },
];

export function NutrientTable({ per100g, kcal }: { per100g: Per100g; kcal: number | null }) {
  return (
    <View style={{ gap: 6 }}>
      {ROWS.map(({ key, label, unit, sub }) => {
        const value = key === 'kcal' ? kcal : per100g[key];
        return (
          <Row key={key} style={{ justifyContent: 'space-between' }}>
            <Body muted={sub}>{t(label)}</Body>
            <Body>{value === null ? t('no data') : `${num(Math.round(value * 10) / 10)} ${unit}`}</Body>
          </Row>
        );
      })}
    </View>
  );
}
