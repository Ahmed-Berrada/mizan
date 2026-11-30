import { addDays, buildDays, currentTargets, dayCompleteness, entryTotals, localDate, MEALS, type Meal } from '@mizan/core';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { MacroBar } from '@/components/MacroBar';
import { Body, Button, Card, Row, Screen, Section, Title } from '@/components/ui';
import { LOG_TYPES, useEvents, useRecord } from '@/lib/useEvents';
import { space, usePalette } from '@/lib/theme';

export const MEAL_NAME: Record<Meal, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snacks' };

function dayTitle(date: string): string {
  const today = localDate(new Date());
  if (date === today) return 'Today';
  if (date === addDays(today, -1)) return 'Yesterday';
  return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
}

export default function Journal() {
  const p = usePalette();
  const [date, setDate] = useState(() => localDate(new Date()));
  const { data: events = [] } = useEvents(LOG_TYPES);
  const save = useRecord();
  const days = useMemo(() => buildDays(events), [events]);
  const targets = useMemo(() => currentTargets(events), [events]);
  const day = days.get(date) ?? { date, entries: [], totals: { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 }, explicitStatus: null };
  const status = dayCompleteness(day, targets?.kcal ?? null);

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <Pressable onPress={() => setDate(addDays(date, -1))} hitSlop={12}>
          <Body style={{ color: p.accent, fontSize: 22 }}>‹</Body>
        </Pressable>
        <Title>{dayTitle(date)}</Title>
        <Pressable onPress={() => setDate(addDays(date, 1))} hitSlop={12} disabled={date >= localDate(new Date())}>
          <Body style={{ color: date >= localDate(new Date()) ? p.border : p.accent, fontSize: 22 }}>›</Body>
        </Pressable>
      </Row>

      <Card>
        <MacroBar label="Calories" value={day.totals.kcal} target={targets?.kcal ?? null} unit="kcal" />
        <MacroBar label="Protein" value={day.totals.protein} target={targets?.protein ?? null} unit="g" />
        <MacroBar label="Carbs" value={day.totals.carbs} target={targets?.carbs ?? null} unit="g" />
        <MacroBar label="Fat" value={day.totals.fat} target={targets?.fat ?? null} unit="g" />
        {!targets ? <Button label="Set targets" kind="secondary" onPress={() => router.push('/targets')} /> : null}
      </Card>

      {MEALS.map((meal) => {
        const entries = day.entries.filter((e) => e.meal === meal);
        const kcal = Math.round(entries.reduce((s, e) => s + entryTotals(e).kcal, 0));
        return (
          <Section key={meal} title={`${MEAL_NAME[meal]}${kcal ? ` · ${kcal} kcal` : ''}`}>
            <Card>
              {entries.map((e) => (
                <Pressable key={e.entryId} onPress={() => router.push({ pathname: '/entry/[id]', params: { id: e.entryId } })}>
                  <Row style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
                    <View style={{ flex: 1 }}>
                      <Body numberOfLines={1}>{e.food.name}</Body>
                      <Body muted>
                        {e.grams} g{e.food.brand ? ` · ${e.food.brand}` : ''}
                      </Body>
                    </View>
                    <Body muted>{Math.round(entryTotals(e).kcal)} kcal</Body>
                  </Row>
                </Pressable>
              ))}
              <Pressable onPress={() => router.push({ pathname: '/add', params: { meal, date } })} style={{ paddingVertical: space.xs }}>
                <Body style={{ color: p.accent, fontWeight: '600' }}>+ Add food</Body>
              </Pressable>
            </Card>
          </Section>
        );
      })}

      <Card>
        <Body muted>
          {status === 'complete'
            ? 'This day counts in your expenditure estimate.'
            : 'This day looks incomplete, so it’s left out of your expenditure estimate.'}
        </Body>
        <Button
          kind="secondary"
          label={status === 'complete' ? 'Mark as incomplete' : 'I logged everything'}
          onPress={() => void save({ type: 'day_status', payload: { date, status: status === 'complete' ? 'incomplete' : 'complete' } })}
        />
      </Card>
    </Screen>
  );
}
