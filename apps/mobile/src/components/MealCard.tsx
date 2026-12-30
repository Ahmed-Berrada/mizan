import { entryTotals, sumTotals, type Entry, type Meal, type PastMeal } from '@mizan/core';
import { router } from 'expo-router';
import { View } from 'react-native';

import { EntryKcal } from './EntryKcal';
import { MealActions } from './MealActions';
import { Tap } from './Tap';
import { Body, Card, Row } from './ui';
import { dayName } from '@/lib/days';
import { MEAL_NAME } from '@/lib/food';
import { num, t } from '@/lib/i18n';
import { foodName } from '@/lib/names';
import { space, usePalette } from '@/lib/theme';

interface Props {
  meal: Meal;
  date: string;
  today: string;
  entries: Entry[];
  /** The last time this meal was eaten, offered while it is still empty. */
  before: PastMeal | null;
  onSame: (before: PastMeal) => unknown;
  onCopyToToday: (entries: Entry[]) => unknown;
}

export function MealCard({ meal, date, today, entries, before, onSame, onCopyToToday }: Props) {
  const p = usePalette();
  const totals = sumTotals(entries.map(entryTotals));
  const same = before ? t('Same as {day}', { day: dayName(before.date, today) }) : '';
  const rule = { borderTopWidth: 1, borderTopColor: p.border } as const;
  return (
    <Card style={{ padding: 0, gap: 0 }}>
      <View style={{ paddingHorizontal: space.md, paddingVertical: space.sm }}>
        <Row>
          <Body style={{ flex: 1, fontWeight: '600', fontSize: 18 }}>{t(MEAL_NAME[meal])}</Body>
          {entries.length ? <Body style={{ fontWeight: '600' }}>{Math.round(totals.kcal)} kcal</Body> : null}
        </Row>
        {entries.length ? (
          <Body muted style={{ fontSize: 13 }}>
            {t('P {protein} g · C {carbs} g · F {fat} g', { protein: num(Math.round(totals.protein)), carbs: num(Math.round(totals.carbs)), fat: num(Math.round(totals.fat)) })}
          </Body>
        ) : null}
      </View>
      {entries.map((e) => (
        <Tap key={e.entryId} onPress={() => router.push({ pathname: '/entry/[id]', params: { id: e.entryId } })} style={{ ...rule, paddingHorizontal: space.md }}>
          <Row style={{ minHeight: 48 }}>
            <Body numberOfLines={1} style={{ flex: 1 }}>
              {foodName(e.food.name)}
            </Body>
            <Body muted style={{ fontSize: 14 }}>{num(e.grams)} g</Body>
            <EntryKcal entry={e} style={{ fontSize: 14, minWidth: 62, textAlign: 'right' }} />
          </Row>
        </Tap>
      ))}
      {before ? (
        <Tap
          accessibilityLabel={t('{same}, {kcal} kcal, add to {meal}', { same, kcal: before.kcal, meal: t(MEAL_NAME[meal]) })}
          onPress={() => onSame(before)}
          style={{ ...rule, paddingHorizontal: space.md }}
        >
          <Row style={{ minHeight: 44, gap: space.sm }}>
            <Body style={{ color: p.accentInk, fontWeight: '600' }}>{same}</Body>
            <Body muted>{before.kcal} kcal</Body>
          </Row>
        </Tap>
      ) : null}
      {date !== today && entries.length ? (
        <Tap accessibilityLabel={t('Copy {meal} to today', { meal: t(MEAL_NAME[meal]) })} onPress={() => onCopyToToday(entries)} style={{ ...rule, paddingHorizontal: space.md }}>
          <Row style={{ minHeight: 44 }}>
            <Body style={{ color: p.accentInk, fontWeight: '600' }}>{t('Copy to today')}</Body>
          </Row>
        </Tap>
      ) : null}
      <View style={rule}>
        <MealActions meal={meal} date={date} />
      </View>
    </Card>
  );
}
