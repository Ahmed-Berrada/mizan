import {
  addDays,
  computeHabits,
  healthSummary,
  currentTargets,
  estimateExpenditure,
  initialExpenditure,
  latestGoal,
  latestProfile,
  localDate,
  trendSeries,
  weeklyCheckIn,
  weighIns,
  type Habits,
} from '@mizan/core';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';

import { WeightChart } from '@/components/WeightChart';
import { Body, Button, Card, Field, Screen, Section, Title } from '@/components/ui';
import { useEvents, useRecord } from '@/lib/useEvents';

const TYPES = ['weight', 'food_entry', 'food_entry_delete', 'day_status', 'targets', 'profile', 'goal', 'health_day'] as const;

export default function Progress() {
  const { data: events = [] } = useEvents([...TYPES]);
  const save = useRecord();
  const [kg, setKg] = useState('');
  const today = localDate(new Date());

  const model = useMemo(() => {
    const list = weighIns(events);
    const series = trendSeries(list);
    const trendKg = series.at(-1)?.trend ?? null;
    const profile = latestProfile(events);
    const goal = latestGoal(events);
    const targets = currentTargets(events);
    const prior = profile && trendKg ? initialExpenditure(profile, trendKg, new Date().getFullYear()) : (targets?.kcal ?? null);
    const estimate = estimateExpenditure(events, today, { prior });
    const checkIn =
      estimate.kcal && goal && trendKg ? weeklyCheckIn({ expenditure: estimate.kcal, ratePerWeekKg: goal.ratePerWeekKg, trendKg, current: targets }) : null;
    const weekAgo = series.find((p) => p.date === addDays(today, -7))?.trend ?? null;
    const habits = computeHabits(events, today, 28, estimate.kcal);
    const healthStats = healthSummary(events, today, 14);
    return { series: series.slice(-90), trendKg, weekAgo, profile, goal, targets, estimate, checkIn, habits, healthStats };
  }, [events, today]);

  const value = Number(kg.replace(',', '.'));
  const lastCheckIn = model.targets?.setAt
    ? (new Date(`${today}T12:00:00`).getTime() - new Date(model.targets.setAt).getTime()) / 86_400_000
    : Infinity;

  return (
    <Screen>
      <Title>Progress</Title>

      <Card>
        <Field label="Today’s weight (kg)" value={kg} onChangeText={setKg} keyboardType="decimal-pad" placeholder="Morning, after the bathroom" />
        <Button
          label="Save weigh-in"
          disabled={!(value >= 20 && value <= 400)}
          onPress={async () => {
            await save({ type: 'weight', payload: { kg: Math.round(value * 10) / 10 } });
            setKg('');
          }}
        />
      </Card>

      {model.series.length > 1 ? (
        <Section title="Weight trend">
          <Card>
            <WeightChart points={model.series} />
            <Body>
              Trend {model.trendKg} kg
              {model.weekAgo !== null && model.trendKg !== null
                ? ` · ${model.trendKg - model.weekAgo >= 0 ? '+' : ''}${(model.trendKg - model.weekAgo).toFixed(2)} kg this week`
                : ''}
            </Body>
            <Body muted>Dots are weigh-ins; hollow red ones look like errors or water spikes and are ignored.</Body>
          </Card>
        </Section>
      ) : null}

      <Section title="Expenditure">
        <Card>
          {model.estimate.kcal ? (
            <>
              <Title>{model.estimate.kcal.toLocaleString()} kcal/day</Title>
              <Body muted>
                {model.estimate.dataWeight === 0
                  ? 'Starting guess from your profile; your own data takes over after a couple of weeks.'
                  : `${Math.round(model.estimate.dataWeight * 100)}% from your data · ${model.estimate.completeDays} complete days, ${model.estimate.excludedDays} left out as incomplete${model.estimate.outliers ? `, ${model.estimate.outliers} weigh-in errors ignored` : ''}.`}
              </Body>
            </>
          ) : (
            <Body muted>Add your profile to get a first estimate.</Body>
          )}
          <Button label={model.profile ? 'Edit profile and goal' : 'Set profile and goal'} kind="secondary" onPress={() => router.push('/profile')} />
        </Card>
      </Section>

      {model.checkIn ? (
        <Section title="Weekly check-in">
          <Card>
            <Body>
              New target: {model.checkIn.targets.kcal} kcal · P {model.checkIn.targets.protein} g · C {model.checkIn.targets.carbs} g · F {model.checkIn.targets.fat} g
            </Body>
            {model.targets ? <Body muted>{model.checkIn.change >= 0 ? '+' : ''}{model.checkIn.change} kcal vs now</Body> : null}
            {model.checkIn.notes.map((n) => (
              <Body key={n} muted>
                {n}
              </Body>
            ))}
            <Button
              label={lastCheckIn < 6 ? 'Apply anyway (last change < 6 days ago)' : 'Apply new targets'}
              onPress={() => model.checkIn && save({ type: 'targets', payload: { ...model.checkIn.targets, reason: 'weekly check-in' } })}
            />
          </Card>
        </Section>
      ) : null}
      {model.healthStats.averageSleepHours !== null || model.healthStats.averageSteps !== null ? (
        <Section title="Sleep and activity, last 14 days">
          <Card>
            {model.healthStats.averageSleepHours !== null ? (
              <Body>
                Sleep {model.healthStats.averageSleepHours} h a night
                {model.healthStats.shortSleepNights ? ` · ${model.healthStats.shortSleepNights} nights under 6 h` : ''}
              </Body>
            ) : null}
            {model.healthStats.averageSteps !== null ? <Body>{model.healthStats.averageSteps.toLocaleString()} steps a day</Body> : null}
            {model.healthStats.shortSleepNights >= 4 ? (
              <Body muted>Short nights raise hunger and hurt recovery; they’re worth fixing before cutting calories further.</Body>
            ) : null}
          </Card>
        </Section>
      ) : null}

      {model.habits.loggedDays >= 3 ? <HabitsCard habits={model.habits} /> : null}
    </Screen>
  );
}

const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`);

function HabitsCard({ habits: h }: { habits: Habits }) {
  const gap = h.completeness.weekdays !== null && h.completeness.weekends !== null && h.completeness.weekdays - h.completeness.weekends >= 0.3;
  return (
    <Section title={`Habits, last ${h.days} days`}>
      <Card>
        <Body>Ultra-processed: {pct(h.ultraProcessedShare)} of calories</Body>
        <Body muted>Based on {pct(h.novaCoverage)} of calories with a known processing level.</Body>
        <Body>Average health score eaten: {h.averageScore ?? '—'}</Body>
        <Body muted>Based on {pct(h.scoreCoverage)} of calories with a score.</Body>
        <Body>
          Protein per meal: {h.averageProteinPerMeal ?? '—'} g · {pct(h.proteinMealsShare)} of meals with 25 g+
        </Body>
        <Body>After 21:00: {pct(h.lateShare)} of calories</Body>
        <Body>
          Fully logged days: {pct(h.completeness.weekdays)} on weekdays, {pct(h.completeness.weekends)} at weekends
        </Body>
        {gap ? <Body muted>Weekends are logged less, so they weigh less in your estimates. Logging them makes every number more honest.</Body> : null}
      </Card>
    </Section>
  );
}
