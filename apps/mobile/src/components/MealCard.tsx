import { entryTotals, sumTotals, type Entry, type Meal, type PastMeal } from '@mizan/core';
import { router } from 'expo-router';
import { View } from 'react-native';

import { AddMark } from './AddMark';
import { EntryKcal } from './EntryKcal';
import { Tap } from './Tap';
import { Body, Row } from './ui';
import { dayName } from '@/lib/days';
import { MEAL_NAME } from '@/lib/food';
import { msg, num, t } from '@/lib/i18n';
import { foodName } from '@/lib/names';
import { radius, space, usePalette } from '@/lib/theme';

const ADD_MEAL = { breakfast: msg('Add breakfast'), lunch: msg('Add lunch'), dinner: msg('Add dinner'), snack: msg('Add a snack') };

interface Props {
  meal: Meal;
  date: string;
  today: string;
  entries: Entry[];
  /** The last time this meal was eaten, offered while it is still empty. */
  before: PastMeal | null;
  /** The meal of this time of day: its "+" is filled. */
  next?: boolean;
  onSame: (before: PastMeal) => unknown;
  onCopyToToday: (entries: Entry[]) => unknown;
}

const underlined = { textDecorationLine: 'underline' } as const;

export function MealCard({ meal, date, today, entries, before, next, onSame, onCopyToToday }: Props) {
  const p = usePalette();
  const totals = sumTotals(entries.map(entryTotals));
  const name = t(MEAL_NAME[meal]);
  const same = before ? t('Same as {day}', { day: dayName(before.date, today) }) : '';
  const row = { borderTopWidth: 1, borderTopColor: p.border, paddingHorizontal: space.md } as const;
  return (
    <View style={{ borderWidth: 1, borderColor: p.line, borderRadius: radius.md, backgroundColor: p.card }}>
      <Tap
        accessibilityLabel={next ? t(ADD_MEAL[meal]) : t('Add food to {meal}', { meal: name })}
        onPress={() => router.push({ pathname: '/add', params: { meal, date } })}
        style={{ padding: space.md }}
      >
        <Row>
          <View style={{ flex: 1 }}>
            <Row style={{ alignItems: 'baseline', flexWrap: 'wrap', gap: space.sm }}>
              <Body style={{ fontWeight: '600', fontSize: 18 }}>{name}</Body>
              {entries.length ? <Body muted>{Math.round(totals.kcal)} kcal</Body> : null}
            </Row>
            <Body muted style={{ fontSize: 13 }}>
              {entries.length
                ? t('P {protein} g · C {carbs} g · F {fat} g', { protein: num(Math.round(totals.protein)), carbs: num(Math.round(totals.carbs)), fat: num(Math.round(totals.fat)) })
                : t('Nothing yet')}
            </Body>
          </View>
          <AddMark strong={next} />
        </Row>
      </Tap>
      {entries.map((e) => (
        <Tap key={e.entryId} onPress={() => router.push({ pathname: '/entry/[id]', params: { id: e.entryId } })} style={row}>
          <Row style={{ minHeight: 48 }}>
            <Body numberOfLines={1} style={{ flex: 1, ...underlined }}>
              {foodName(e.food.name)}
            </Body>
            <Body muted style={{ fontSize: 14 }}>{num(e.grams)} g</Body>
            <EntryKcal entry={e} style={{ fontSize: 14, minWidth: 62, textAlign: 'right' }} />
          </Row>
        </Tap>
      ))}
      {before ? (
        <Tap accessibilityLabel={t('{same}, {kcal} kcal, add to {meal}', { same, kcal: before.kcal, meal: name })} onPress={() => onSame(before)} style={row}>
          <Row style={{ minHeight: 44, gap: space.sm }}>
            <Body style={{ color: p.accentInk, fontWeight: '600', ...underlined }}>{same}</Body>
            <Body muted>{before.kcal} kcal</Body>
          </Row>
        </Tap>
      ) : null}
      {date !== today && entries.length ? (
        <Tap accessibilityLabel={t('Copy {meal} to today', { meal: name })} onPress={() => onCopyToToday(entries)} style={row}>
          <Row style={{ minHeight: 44 }}>
            <Body style={{ color: p.accentInk, fontWeight: '600', ...underlined }}>{t('Copy to today')}</Body>
          </Row>
        </Tap>
      ) : null}
    </View>
  );
}
