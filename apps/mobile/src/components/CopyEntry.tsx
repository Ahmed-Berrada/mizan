import { addDays, type Entry, type Meal } from '@mizan/core';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Tap } from './Tap';
import { Body, Button, Row } from './ui';
import { useCopy } from '@/lib/copy';
import { dayName } from '@/lib/days';
import { MEAL_NAME } from '@/lib/food';
import { radius, space, usePalette } from '@/lib/theme';
import { useToday } from '@/lib/useToday';

import { MealPicker } from '@/app/log/[code]';
import { t } from '@/lib/i18n';

/** Repeat an entry, as the form shows it: in one tap to today, or on a chosen day and meal. */
export function CopyEntry({ entry, grams, meal: chosen }: { entry: Entry; grams: number | null; meal: Meal }) {
  const p = usePalette();
  const copy = useCopy();
  const today = useToday();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(today);
  // Follows the form until a meal is picked here.
  const [picked, setPicked] = useState<Meal | null>(null);
  const meal = picked ?? chosen;

  const send = async (to: { date: string; meal: Meal }) => {
    if (grams === null) return;
    const where = t('{day}, {meal}', { day: dayName(to.date, today), meal: t(MEAL_NAME[to.meal]) });
    if (!(await copy([{ ...entry, grams }], to, where))) return;
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  const arrow = (label: string, sign: string, next: string, disabled: boolean) => (
    <Tap accessibilityLabel={label} onPress={() => setDate(next)} disabled={disabled} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: radius.sm, borderColor: disabled ? p.border : p.line }}>
      <Body style={{ color: disabled ? p.border : p.accentInk, fontSize: 24 }}>{sign}</Body>
    </Tap>
  );

  return (
    <View style={{ gap: space.md, borderTopWidth: 1, borderTopColor: p.border, paddingTop: space.lg }}>
      {entry.date !== today ? <Button kind="secondary" label={t('Copy to today')} disabled={grams === null} onPress={() => send({ date: today, meal: chosen })} /> : null}
      {open ? (
        <View style={{ gap: space.md }}>
          <Row style={{ justifyContent: 'center' }}>
            {arrow(t('Earlier day'), '‹', addDays(date, -1), false)}
            <View accessibilityLiveRegion="polite">
              <Body style={{ fontWeight: '600', minWidth: 110, textAlign: 'center' }}>{dayName(date, today).replace(/^./, (c) => c.toUpperCase())}</Body>
            </View>
            {arrow(t('Later day'), '›', addDays(date, 1), date >= today)}
          </Row>
          <Body muted>{t('Copy to meal')}</Body>
          <MealPicker value={meal} onChange={setPicked} />
          <Button label={t('Copy to {day}, {meal}', { day: dayName(date, today), meal: t(MEAL_NAME[meal]) })} disabled={grams === null} onPress={() => send({ date, meal })} />
        </View>
      ) : (
        <Button kind="secondary" label={t('Copy to another meal or day')} onPress={() => setOpen(true)} />
      )}
    </View>
  );
}
