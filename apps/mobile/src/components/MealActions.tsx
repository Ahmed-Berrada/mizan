import type { Meal } from '@mizan/core';
import { router } from 'expo-router';

import { Icon, type FoodIcon } from './FoodIcons';
import { Tap } from './Tap';
import { Body, Row } from './ui';
import { MEAL_NAME } from '@/lib/food';
import { t } from '@/lib/i18n';
import { usePalette } from '@/lib/theme';

/** One way in, "Add"; the scanner and the microphone beside it for those who know what they want. */
export function MealActions({ meal, date }: { meal: Meal; date: string }) {
  const p = usePalette();
  const params = { meal, date };
  const name = t(MEAL_NAME[meal]);
  const icon = (which: FoodIcon, label: string, to: '/meal-scan' | '/voice') => (
    <Tap accessibilityLabel={label} onPress={() => router.push({ pathname: to, params })} style={{ width: 56, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderLeftWidth: 1, borderLeftColor: p.border }}>
      <Icon name={which} color={p.muted} size={20} />
    </Tap>
  );
  return (
    <Row style={{ gap: 0 }}>
      <Tap accessibilityLabel={t('Add food to {meal}', { meal: name })} onPress={() => router.push({ pathname: '/add', params })} style={{ flex: 1, minHeight: 48, paddingHorizontal: 12, justifyContent: 'center' }}>
        <Body style={{ color: p.accentInk, fontWeight: '600' }}>{t('+ Add')}</Body>
      </Tap>
      {icon('scan', t('Scan a barcode for {meal}', { meal: name }), '/meal-scan')}
      {icon('mic', t('Dictate {meal}', { meal: name }), '/voice')}
    </Row>
  );
}
