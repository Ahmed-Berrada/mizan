import { addDays, buildDays, currentTargets, dayStatusFor, entryTotals, lastMeal, mealForTime, MEALS, type Entry } from '@mizan/core';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { BodyToday } from '@/components/BodyToday';
import { Tap } from '@/components/Tap';
import { Body, Button, Card, Row, Screen } from '@/components/ui';
import { confirm } from '@/lib/confirm';
import { useCopy } from '@/lib/copy';
import { dayName } from '@/lib/days';
import { MEAL_NAME } from '@/lib/food';
import { space, usePalette } from '@/lib/theme';
import { TRAINING_TYPES } from '@/lib/training';
import { LOG_TYPES, useEvents, useRecord } from '@/lib/useEvents';
import { useToday } from '@/lib/useToday';

/** The profile and weigh-ins give the expected intake before any target is set. */
const DAY_TYPES = [...LOG_TYPES, ...TRAINING_TYPES, 'profile', 'weight', 'health_day'] as const;

function dayTitle(date: string, today: string): string {
  if (date === today) return 'Today';
  if (date === addDays(today, -1)) return 'Yesterday';
  return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
}

export default function Today() {
  const p = usePalette();
  const today = useToday();
  // Only a day chosen on purpose is kept: otherwise the screen follows today.
  const [picked, setPicked] = useState<string | null>(null);
  const date = picked ?? today;
  const setDate = (next: string) => setPicked(next >= today ? null : next);
  const { data: events = [] } = useEvents([...DAY_TYPES]);
  const save = useRecord();
  const copy = useCopy();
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

  const add = (meal: (typeof MEALS)[number]) => router.push({ pathname: '/add', params: { meal, date } });
  const nextMeal = mealForTime(new Date());

  /** From a past day to today, then show today so the result and its Undo are in view. */
  const copyToToday = async (entries: Entry[]) => {
    if (await copy(entries, { date: today }, 'today')) setPicked(null);
  };

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row>
          <Tap accessibilityLabel="Previous day" onPress={() => setDate(addDays(date, -1))} hitSlop={14}>
            <Body style={{ color: p.accent, fontSize: 24 }}>‹</Body>
          </Tap>
          <Body style={{ fontWeight: '600' }}>{dayTitle(date, today)}</Body>
          <Tap accessibilityLabel="Next day" onPress={() => setDate(addDays(date, 1))} hitSlop={14} disabled={date >= today}>
            <Body style={{ color: date >= today ? p.border : p.accent, fontSize: 24 }}>›</Body>
          </Tap>
        </Row>
        <Tap onPress={() => router.push('/settings')} hitSlop={14}>
          <Body muted>Settings</Body>
        </Tap>
      </Row>

      <BodyToday events={events} date={date} totals={day.totals} targets={targets} />

      {targets ? null : <Button label="Set my goal" onPress={() => router.push('/profile')} />}
      {date === today ? (
        <Button label={`Add ${nextMeal === 'snack' ? 'a snack' : MEAL_NAME[nextMeal].toLowerCase()}`} kind={targets ? 'primary' : 'secondary'} onPress={() => add(nextMeal)} />
      ) : day.entries.length ? (
        <Button label="Copy this day to today" kind="secondary" onPress={() => copyToToday(day.entries)} />
      ) : null}

      <View>
        {MEALS.map((meal) => {
          const entries = day.entries.filter((e) => e.meal === meal);
          const kcal = Math.round(entries.reduce((s, e) => s + entryTotals(e).kcal, 0));
          const before = entries.length ? null : lastMeal(days, meal, date);
          const same = before ? `Same as ${dayName(before.date, today)}` : '';
          return (
            <View key={meal} style={{ borderTopWidth: 1, borderTopColor: p.border, paddingVertical: space.xs }}>
              <Tap accessibilityLabel={`Add food to ${MEAL_NAME[meal]}`} onPress={() => add(meal)}>
                <Row style={{ minHeight: 48 }}>
                  <Body style={{ flex: 1, fontWeight: '600', fontSize: 17 }}>{MEAL_NAME[meal]}</Body>
                  {kcal ? <Body style={{ fontWeight: '600' }}>{kcal} kcal</Body> : null}
                  <Body style={{ color: p.accent, fontSize: 26, lineHeight: 28 }}>+</Body>
                </Row>
              </Tap>
              {entries.map((e) => (
                <Tap key={e.entryId} onPress={() => router.push({ pathname: '/entry/[id]', params: { id: e.entryId } })}>
                  <Row style={{ minHeight: 44 }}>
                    <Body numberOfLines={1} style={{ flex: 1 }}>
                      {e.food.name}
                    </Body>
                    <Body muted>{e.grams} g</Body>
                    <Body muted>{Math.round(entryTotals(e).kcal)} kcal</Body>
                  </Row>
                </Tap>
              ))}
              {before ? (
                <Tap
                  accessibilityLabel={`${same}, ${before.kcal} kcal, add to ${MEAL_NAME[meal]}`}
                  onPress={() => copy(before.entries, { date, meal }, `${dayName(date, today)}, ${MEAL_NAME[meal]}`)}
                >
                  <Row style={{ minHeight: 44, gap: space.sm }}>
                    <Body style={{ color: p.accent, fontWeight: '600' }}>{same}</Body>
                    <Body muted>{before.kcal} kcal</Body>
                  </Row>
                </Tap>
              ) : null}
              {date !== today && entries.length ? (
                <Tap accessibilityLabel={`Copy ${MEAL_NAME[meal]} to today`} onPress={() => copyToToday(entries)}>
                  <Row style={{ minHeight: 44 }}>
                    <Body style={{ color: p.accent, fontWeight: '600' }}>Copy to today</Body>
                  </Row>
                </Tap>
              ) : null}
            </View>
          );
        })}
      </View>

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
