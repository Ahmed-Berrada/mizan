import type { Meal } from '@mizan/core';
import { router } from 'expo-router';

import { Icon, type FoodIcon } from './FoodIcons';
import { Tap } from './Tap';
import { Body, Row } from './ui';
import { MEAL_NAME } from '@/lib/food';
import { msg, t } from '@/lib/i18n';
import { usePalette } from '@/lib/theme';

const WAYS = [
  { icon: 'scan', to: '/meal-scan', label: msg('Scan'), spoken: msg('Scan a barcode for {meal}') },
  { icon: 'mic', to: '/voice', label: msg('Dictate'), spoken: msg('Dictate {meal}') },
  { icon: 'search', to: '/add', label: msg('Search'), spoken: msg('Add food to {meal}') },
] as const satisfies readonly { icon: FoodIcon; to: string; label: string; spoken: string }[];

/** Scan, dictate or search: straight into this meal of this day. */
export function MealActions({ meal, date, only }: { meal: Meal; date: string; only?: readonly FoodIcon[] }) {
  const p = usePalette();
  return (
    <Row style={{ gap: 0 }}>
      {WAYS.filter((w) => !only || only.includes(w.icon)).map((way, i) => (
        <Tap
          key={way.icon}
          accessibilityLabel={t(way.spoken, { meal: t(MEAL_NAME[meal]) })}
          onPress={() => router.push({ pathname: way.to, params: { meal, date } })}
          style={{ flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderLeftWidth: i ? 1 : 0, borderLeftColor: p.border }}
        >
          <Icon name={way.icon} color={p.accent} size={18} />
          <Body style={{ color: p.accent, fontWeight: '600', fontSize: 14 }}>{t(way.label)}</Body>
        </Tap>
      ))}
    </Row>
  );
}
