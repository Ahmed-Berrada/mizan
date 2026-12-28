import {
  addDays,
  bodyPhotos,
  buildWorkouts,
  computeHabits,
  currentTargets,
  healthSummary,
  planFor,
  SLEEP_REGULAR_MINUTES,
  SLEEP_TARGET_MINUTES,
  sleepWeek,
  strengthTrends,
  trendSeries,
  waistSeries,
  WAIST_HEIGHT_LIMIT,
  weeklyReview,
  weeklyVolume,
  weighIns,
  weightBand,
  type EventType,
  type Habits,
  type SleepWeek,
  type WaistPoint,
} from '@mizan/core';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Platform, View } from 'react-native';

import { Digits } from '@/components/Digits';
import { Fold } from '@/components/Fold';
import { NumberField } from '@/components/NumberField';
import { duration, SleepChart } from '@/components/SleepChart';
import { StrengthRows } from '@/components/StrengthRows';
import { Body, Button, Card, Row, Screen, Section, Title } from '@/components/ui';
import { WeeklyReview } from '@/components/WeeklyReview';
import { shortDate, WeightChart } from '@/components/WeightChart';
import { LIMITS } from '@/lib/limits';
import { notify } from '@/lib/notify';
import { checkNumber, type NumberRules } from '@/lib/number';
import { photosSupported } from '@/lib/photo';
import { space } from '@/lib/theme';
import { TRAINING_TYPES } from '@/lib/training';
import { LOG_TYPES, useEvents, useRecord } from '@/lib/useEvents';
import { useToday } from '@/lib/useToday';

const TYPES: EventType[] = [...LOG_TYPES, ...TRAINING_TYPES, 'weight', 'profile', 'goal', 'health_day', 'waist', 'body_photo', 'body_photo_delete'];
const WAIST_EVERY_DAYS = 7;
const PHOTO_EVERY_DAYS = 28;

const signed = (v: number, digits: number) => `${v >= 0 ? '+' : ''}${v.toFixed(digits)}`;

export default function Progress() {
  const { data: events = [] } = useEvents(TYPES);
  const save = useRecord();
  const today = useToday();

  const m = useMemo(() => {
    const list = weighIns(events);
    const series = trendSeries(list);
    const plan = planFor(events, today);
    const band = weightBand(events, today);
    const workouts = buildWorkouts(events);
    return {
      ...plan,
      band,
      now: band.find((b) => b.date === today) ?? null,
      judged: (band[0]?.date ?? today) <= addDays(today, -7),
      series: series.slice(-84),
      todayKg: list.find((w) => w.date === today)?.kg ?? null,
      weekAgo: series.findLast((p) => p.date <= addDays(today, -7))?.trend ?? null,
      targets: currentTargets(events),
      review: weeklyReview(events, today),
      waist: waistSeries(events),
      photo: bodyPhotos(events).at(-1) ?? null,
      lifts: strengthTrends(workouts, today),
      volume: Object.entries(weeklyVolume(workouts, addDays(today, -6), today)).sort((a, b) => b[1] - a[1]),
      sleep: sleepWeek(events, today),
      health: healthSummary(events, today, 14),
      habits: computeHabits(events, today, 28, plan.estimate.kcal),
    };
  }, [events, today]);

  // Something to decide comes right under the weight; otherwise it's one quiet line further down.
  const toDecide = !['setup', 'missing', 'wait'].includes(m.review.kind);
  const review = <WeeklyReview review={m.review} current={m.targets} save={save} />;
  const { estimate } = m;

  return (
    <Screen>
      <Title>Progress</Title>

      <View style={{ gap: space.md }}>
        {m.trendKg !== null ? (
          <>
            <Digits text={m.trendKg.toFixed(1)} height={76} label={`Weight trend ${m.trendKg.toFixed(1)} kilos`} />
            <Body>{m.weekAgo === null ? 'kg, smoothed' : `kg, smoothed · ${signed(m.trendKg - m.weekAgo, 2)} this week`}</Body>
            <WeightChart points={m.series} band={m.band} today={today} />
            {m.now && m.judged && m.goal ? (
              <Body>
                {m.trendKg > m.now.high ? 'Above the band: faster than your goal.' : m.trendKg < m.now.low ? 'Under the band: slower than your goal.' : 'In the band: right on your goal.'}
              </Body>
            ) : m.band.length > 0 ? (
              <Body muted>The band is where your goal leads.</Body>
            ) : null}
          </>
        ) : null}
        <Measure
          label="Today’s weight (kg)"
          action="Save weigh-in"
          rules={LIMITS.weighIn}
          primary={m.todayKg === null}
          onSave={(kg) => save({ type: 'weight', payload: { kg } })}
        />
        {m.todayKg !== null ? <Body muted>Today’s weigh-in: {m.todayKg} kg</Body> : null}
      </View>

      {toDecide ? review : null}

      <Waist points={m.waist} heightCm={m.profile?.heightCm ?? null} gaining={(m.goal?.ratePercent ?? m.goal?.ratePerWeekKg ?? 0) > 0} today={today} onSave={(cm) => save({ type: 'waist', payload: { cm } })} />

      {photosSupported ? (
        <Section title="Photos">
          <Card>
            {m.photo ? <Body muted>Last one: {shortDate(m.photo.date)}</Body> : <Body muted>One a month, same place and same light.</Body>}
            <Button
              label={m.photo ? (m.photo.date <= addDays(today, -PHOTO_EVERY_DAYS) ? 'Take this month’s photo' : 'Compare photos') : 'Take the first photo'}
              kind="secondary"
              onPress={() => router.push('/photos')}
            />
          </Card>
        </Section>
      ) : null}

      {m.lifts.length > 0 ? (
        <Section title="Strength">
          <Body muted>Estimated max for one rep, last 12 weeks</Body>
          <StrengthRows lifts={m.lifts} />
        </Section>
      ) : null}

      <Sleep week={m.sleep} />

      {toDecide ? null : review}

      <View>
        <Fold title="Calories you burn" value={estimate.kcal ? `${estimate.kcal.toLocaleString()} kcal/day` : null}>
          <Body muted>
            {!estimate.kcal
              ? 'Add your profile to get a first estimate.'
              : estimate.dataWeight === 0
                ? 'Starting guess from your profile. Your own data takes over after a couple of weeks.'
                : `${Math.round(estimate.dataWeight * 100)}% from your data.`}
          </Body>
          {estimate.dataWeight > 0 ? (
            <Body muted>
              Full days: {estimate.completeDays}. Incomplete days left out: {estimate.excludedDays}. Weigh-in errors ignored: {estimate.outliers}.
            </Body>
          ) : null}
        </Fold>
        {m.volume.length > 0 ? (
          <Fold title="Hard sets, last 7 days" value={String(m.volume.length === 1 ? '1 muscle' : `${m.volume.length} muscles`)}>
            {m.volume.map(([muscle, sets]) => (
              <Row key={muscle} style={{ justifyContent: 'space-between' }}>
                <Body>{muscle}</Body>
                <Body muted>{sets}</Body>
              </Row>
            ))}
          </Fold>
        ) : null}
        {m.health.averageSteps !== null || m.sleep.restingHr !== null ? (
          <Fold title="Steps and heart" value={m.health.averageSteps === null ? null : `${m.health.averageSteps.toLocaleString()} a day`}>
            {m.health.averageSteps !== null ? <Body muted>Average steps, last 14 days: {m.health.averageSteps.toLocaleString()}</Body> : null}
            {m.sleep.restingHr !== null ? <Body muted>Resting heart rate, last 7 days: {m.sleep.restingHr} bpm</Body> : null}
          </Fold>
        ) : null}
        {m.habits.loggedDays >= 3 ? <HabitsFold habits={m.habits} /> : null}
      </View>

      <View style={{ gap: space.md }}>
        <Button label={m.profile ? 'Edit profile and goal' : 'Set profile and goal'} kind="secondary" onPress={() => router.push('/profile')} />
        <Button label={m.targets ? 'Edit targets' : 'Set targets'} kind="secondary" onPress={() => router.push('/targets')} />
      </View>
    </Screen>
  );
}

interface MeasureProps {
  label: string;
  action: string;
  rules: NumberRules;
  primary?: boolean;
  onSave: (value: number) => Promise<unknown>;
}

/** A number and its button on one line. */
function Measure({ label, action, rules, primary = false, onSave }: MeasureProps) {
  const [text, setText] = useState('');
  // A new field after each save: an emptied one would complain that it's required.
  const [saved, setSaved] = useState(0);
  const value = checkNumber(text, rules).value;
  return (
    <Row style={{ alignItems: 'flex-start' }}>
      <View style={{ flex: 1 }}>
        <NumberField key={saved} label={label} rules={rules} value={text} onChangeText={setText} style={{ minHeight: 52 }} />
      </View>
      <View style={{ flex: 1, paddingTop: 20 }}>
        <Button
          label={action}
          kind={primary ? 'primary' : 'secondary'}
          disabled={value === null}
          onPress={async () => {
            if (value === null) return;
            await onSave(Math.round(value * 10) / 10);
            setText('');
            setSaved(saved + 1);
            notify('Saved');
          }}
        />
      </View>
    </Row>
  );
}

interface WaistProps {
  points: WaistPoint[];
  heightCm: number | null;
  gaining: boolean;
  today: string;
  onSave: (cm: number) => Promise<unknown>;
}

function Waist({ points, heightCm, gaining, today, onSave }: WaistProps) {
  const [again, setAgain] = useState(false);
  const last = points.at(-1);
  const before = points.findLast((x) => x.date <= addDays(today, -28)) ?? points[0];
  const due = !last || last.date <= addDays(today, -WAIST_EVERY_DAYS);
  const ratio = last && heightCm ? last.cm / heightCm : null;
  return (
    <Section title="Waist">
      <Card>
        {last ? (
          <Row style={{ alignItems: 'baseline', flexWrap: 'wrap' }}>
            <Body style={{ fontSize: 26, lineHeight: 32, fontWeight: '600' }}>{last.cm} cm</Body>
            {before && before.date < last.date ? (
              <Body muted>
                {signed(last.cm - before.cm, 1)} since {shortDate(before.date)}
              </Body>
            ) : null}
          </Row>
        ) : (
          <Body muted>Once a week, at the navel, breathing out.</Body>
        )}
        {gaining && ratio !== null && heightCm !== null ? (
          <Body muted>{ratio >= WAIST_HEIGHT_LIMIT ? 'Half your height or more: time to stop gaining.' : `The bulk stops at ${Math.round(heightCm * WAIST_HEIGHT_LIMIT * 10) / 10} cm, half your height.`}</Body>
        ) : null}
        {due || again ? (
          <Measure
            label="Waist (cm)"
            action="Save waist"
            rules={LIMITS.waist}
            onSave={async (cm) => {
              await onSave(cm);
              setAgain(false);
            }}
          />
        ) : (
          <Button label="Measure again" kind="secondary" onPress={() => setAgain(true)} />
        )}
      </Card>
    </Section>
  );
}

function Sleep({ week }: { week: SleepWeek }) {
  const spread = (name: string, minutes: number) =>
    minutes <= SLEEP_REGULAR_MINUTES ? `${name}: regular, within ${minutes} min` : `${name}: ${duration(minutes)} apart, aim for 1 h`;
  return (
    <Section title="Sleep, last 7 nights">
      <Card>
        {week.averageMinutes === null ? (
          <>
            <Body muted>No night yet.</Body>
            {Platform.OS === 'web' ? <Button label="Connect the Apple Watch" kind="secondary" onPress={() => router.push('/apple-watch')} /> : null}
          </>
        ) : (
          <>
            <Row style={{ alignItems: 'baseline', flexWrap: 'wrap' }}>
              <Body style={{ fontSize: 26, lineHeight: 32, fontWeight: '600' }}>{duration(week.averageMinutes)}</Body>
              <Body muted>{week.averageMinutes >= SLEEP_TARGET_MINUTES ? 'a night, above the 7 h goal' : 'a night, goal 7 h'}</Body>
            </Row>
            <SleepChart week={week} />
            {week.bedSpread !== null ? <Body muted>{spread('Falling asleep', week.bedSpread)}</Body> : null}
            {week.wakeSpread !== null ? <Body muted>{spread('Waking up', week.wakeSpread)}</Body> : null}
          </>
        )}
      </Card>
    </Section>
  );
}

const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`);

function HabitsFold({ habits: h }: { habits: Habits }) {
  const gap = h.completeness.weekdays !== null && h.completeness.weekends !== null && h.completeness.weekdays - h.completeness.weekends >= 0.3;
  return (
    <Fold title={`Habits, last ${h.days} days`}>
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
    </Fold>
  );
}
