import { addDays, buildDays, currentTargets, dayStatusFor, entryTotals, MEALS, type Meal } from '@mizan/core';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { MacroBar } from '@/components/MacroBar';
import { Tap } from '@/components/Tap';
import { Body, Button, Card, Row, Screen, Section, Title } from '@/components/ui';
import { LOG_TYPES, useEvents, useRecord } from '@/lib/useEvents';
import { confirm } from '@/lib/confirm';
import { space, usePalette } from '@/lib/theme';
import { useToday } from '@/lib/useToday';

export const MEAL_NAME: Record<Meal, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snacks' };

/** The profile and weigh-ins give the expected intake before any target is set. */
const JOURNAL_TYPES = [...LOG_TYPES, 'profile', 'weight'] as const;

function dayTitle(date: string, today: string): string {
  if (date === today) return 'Today';
  if (date === addDays(today, -1)) return 'Yesterday';
  return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
}

export default function Journal() {
  const p = usePalette();
  const today = useToday();
  // Only a day chosen on purpose is kept: otherwise the journal follows today.
  const [picked, setPicked] = useState<string | null>(null);
  const date = picked ?? today;
  const setDate = (next: string) => setPicked(next >= today ? null : next);
  const { data: events = [] } = useEvents([...JOURNAL_TYPES]);
  const save = useRecord();
  const days = useMemo(() => buildDays(events), [events]);
  const targets = useMemo(() => currentTargets(events), [events]);
  const day = days.get(date) ?? { date, entries: [], totals: { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 }, explicitStatus: null };
  // Same rule as the expenditure estimate, so both always agree on which days count.
  const statusOf = useMemo(() => dayStatusFor(events), [events]);
  const status = statusOf(date);

  const toggleStatus = async () => {
    const next = status === 'complete' ? 'incomplete' : 'complete';
    const fast = next === 'complete' && day.entries.length === 0;
    if (fast) {
      const ok = await confirm('Did you really eat nothing?', 'The day will count as 0 kcal in your expenditure estimate.', 'Yes, nothing');
      if (!ok) return;
    }
    // `fasted` tells core the empty day really is 0 kcal.
    await save({ type: 'day_status', payload: { date, status: next, ...(fast ? { fasted: true } : {}) } });
  };

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <Tap accessibilityLabel="Previous day" onPress={() => setDate(addDays(date, -1))} hitSlop={12}>
          <Body style={{ color: p.accent, fontSize: 22 }}>‹</Body>
        </Tap>
        <Title>{dayTitle(date, today)}</Title>
        <Tap accessibilityLabel="Next day" onPress={() => setDate(addDays(date, 1))} hitSlop={12} disabled={date >= today}>
          <Body style={{ color: date >= today ? p.border : p.accent, fontSize: 22 }}>›</Body>
        </Tap>
      </Row>

      <Card>
        <Tap accessibilityLabel="Edit targets" onPress={() => router.push('/targets')} style={{ gap: space.sm }}>
          <MacroBar label="Calories" value={day.totals.kcal} target={targets?.kcal ?? null} unit="kcal" />
          <MacroBar label="Protein" value={day.totals.protein} target={targets?.protein ?? null} unit="g" />
          <MacroBar label="Carbs" value={day.totals.carbs} target={targets?.carbs ?? null} unit="g" />
          <MacroBar label="Fat" value={day.totals.fat} target={targets?.fat ?? null} unit="g" />
        </Tap>
        <Button label={targets ? 'Edit targets' : 'Set targets'} kind="secondary" onPress={() => router.push('/targets')} />
      </Card>

      {MEALS.map((meal) => {
        const entries = day.entries.filter((e) => e.meal === meal);
        const kcal = Math.round(entries.reduce((s, e) => s + entryTotals(e).kcal, 0));
        return (
          <Section key={meal} title={`${MEAL_NAME[meal]}${kcal ? ` · ${kcal} kcal` : ''}`}>
            <Card>
              {entries.map((e) => (
                <Tap key={e.entryId} onPress={() => router.push({ pathname: '/entry/[id]', params: { id: e.entryId } })}>
                  <Row style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
                    <View style={{ flex: 1 }}>
                      <Body numberOfLines={1}>{e.food.name}</Body>
                      <Body muted>
                        {e.grams} g{e.food.brand ? ` · ${e.food.brand}` : ''}
                      </Body>
                    </View>
                    <Body muted>{Math.round(entryTotals(e).kcal)} kcal</Body>
                  </Row>
                </Tap>
              ))}
              <Tap accessibilityLabel={`Add food to ${MEAL_NAME[meal]}`} onPress={() => router.push({ pathname: '/add', params: { meal, date } })} style={{ paddingVertical: space.xs }}>
                <Body style={{ color: p.accent, fontWeight: '600' }}>+ Add food</Body>
              </Tap>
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
          label={status === 'complete' ? 'Mark as incomplete' : day.entries.length === 0 ? 'I ate nothing' : 'I logged everything'}
          onPress={toggleStatus}
        />
      </Card>
    </Screen>
  );
}
