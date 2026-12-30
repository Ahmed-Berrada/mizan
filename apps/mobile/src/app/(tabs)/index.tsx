import { addDays, buildDays, dayStatusFor, lastMeal, mealForTime, MEALS, targetsAsOf, type Entry, type PastMeal, type Meal } from '@mizan/core';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { BodyToday } from '@/components/BodyToday';
import { DaySummary } from '@/components/DaySummary';
import { MealCard } from '@/components/MealCard';
import { MissingValues } from '@/components/MissingValues';
import { Tap } from '@/components/Tap';
import { Body, Button, Card, Row, Screen, Title } from '@/components/ui';
import { WeekStrip } from '@/components/WeekStrip';
import { confirm } from '@/lib/confirm';
import { useCopy } from '@/lib/copy';
import { dayName } from '@/lib/days';
import { MEAL_NAME } from '@/lib/food';
import { space, usePalette } from '@/lib/theme';
import { TRAINING_TYPES } from '@/lib/training';
import { LOG_TYPES, useEvents, useRecord } from '@/lib/useEvents';
import { useToday } from '@/lib/useToday';
import { locale, msg, t } from '@/lib/i18n';

/** The profile and weigh-ins give the expected intake before any target is set; favourites and recipes may hold empty labels too. */
const DAY_TYPES = [...LOG_TYPES, ...TRAINING_TYPES, 'profile', 'weight', 'health_day', 'favourite', 'recipe', 'recipe_delete'] as const;

const ADD_MEAL = { breakfast: msg('Add breakfast'), lunch: msg('Add lunch'), dinner: msg('Add dinner'), snack: msg('Add a snack') };

function dayTitle(date: string, today: string): string {
  if (date === today) return t('Today');
  if (date === addDays(today, -1)) return t('Yesterday');
  const title = new Date(`${date}T12:00:00`).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });
  return title.charAt(0).toUpperCase() + title.slice(1);
}

export default function Today() {
  const p = usePalette();
  const today = useToday();
  // Only a day chosen on purpose is kept: otherwise the screen follows today.
  const [picked, setPicked] = useState<string | null>(null);
  const date = picked ?? today;
  const setDate = (next: string) => setPicked(next >= today ? null : next);
  const { data: events = [], isPending } = useEvents([...DAY_TYPES]);
  const save = useRecord();
  const copy = useCopy();
  const days = useMemo(() => buildDays(events), [events]);
  // The target of the day shown: a past day keeps the one it had.
  const targets = useMemo(() => targetsAsOf(events, date), [events, date]);
  const day = days.get(date) ?? { date, entries: [], totals: { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 }, explicitStatus: null };
  // Same rule as the expenditure estimate, so both always agree on which days count.
  const statusOf = useMemo(() => dayStatusFor(events), [events]);
  const status = statusOf(date);

  const toggleStatus = async () => {
    const next = status === 'complete' ? 'incomplete' : 'complete';
    const fast = next === 'complete' && day.entries.length === 0;
    if (fast) {
      const ok = await confirm(t('Did you really eat nothing?'), t('The day will count as 0 kcal in your expenditure estimate.'), t('Yes, nothing'));
      if (!ok) return;
    }
    // `fasted` tells core the empty day really is 0 kcal.
    await save({ type: 'day_status', payload: { date, status: next, ...(fast ? { fasted: true } : {}) } });
  };

  const nextMeal = mealForTime(new Date());

  /** From a past day to today, then show today so the result and its Undo are in view. */
  const copyToToday = async (entries: Entry[]) => {
    if (await copy(entries, { date: today }, t('today'))) setPicked(null);
  };
  const same = (meal: Meal) => (before: PastMeal) =>
    copy(before.entries, { date, meal }, t('{day}, {meal}', { day: dayName(date, today), meal: t(MEAL_NAME[meal]) }));

  return (
    <Screen>
      <View style={{ gap: space.md }}>
        <Row>
          <View style={{ flex: 1 }}>
            <Title>{dayTitle(date, today)}</Title>
          </View>
          {date === today ? null : (
            <Tap onPress={() => setPicked(null)} hitSlop={14}>
              <Body style={{ color: p.accentInk, fontWeight: '600' }}>{t('Today')}</Body>
            </Tap>
          )}
          <Tap onPress={() => router.push('/settings')} hitSlop={14}>
            <Body muted>{t('Settings')}</Body>
          </Tap>
        </Row>
        <WeekStrip events={events} days={days} date={date} today={today} onPick={setDate} />
      </View>

      <BodyToday events={events} date={date} totals={day.totals} targets={targets} loading={isPending} />
      <DaySummary totals={day.totals} targets={targets} />

      <MissingValues events={events} />
      {targets ? null : <Button label={t('Set my goal')} onPress={() => router.push('/profile')} />}
      {date === today ? (
        <Button label={t(ADD_MEAL[nextMeal])} kind={targets ? 'primary' : 'secondary'} onPress={() => router.push({ pathname: '/add', params: { meal: nextMeal, date } })} />
      ) : day.entries.length ? (
        <Button label={t('Copy this day to today')} kind="secondary" onPress={() => copyToToday(day.entries)} />
      ) : null}

      <View style={{ gap: space.md }}>
        {MEALS.map((meal) => {
          const entries = day.entries.filter((e) => e.meal === meal);
          return (
            <MealCard
              key={meal}
              meal={meal}
              date={date}
              today={today}
              entries={entries}
              before={entries.length ? null : lastMeal(days, meal, date)}
              onSame={same(meal)}
              onCopyToToday={copyToToday}
            />
          );
        })}
      </View>

      <Card>
        <Body muted>
          {status === 'complete'
            ? t('This day counts in your expenditure estimate.')
            : t('This day looks incomplete, so it’s left out of your expenditure estimate.')}
        </Body>
        <Button
          kind="secondary"
          label={status === 'complete' ? t('Mark as incomplete') : day.entries.length === 0 ? t('I ate nothing') : t('I logged everything')}
          onPress={toggleStatus}
        />
      </Card>
    </Screen>
  );
}
