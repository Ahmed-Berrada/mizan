import { describe, expect, it } from 'vitest';

import type { LoggedFood, MizanEvent } from './events';
import { sleepWeek } from './health';
import { addDays, currentTargets } from './nutrition';
import { strengthTrends } from './strength';
import { buildWorkouts } from './training';
import { bodyPhotos, TARGET_REASONS, waistSeries, weeklyReview, weightBand, type Proposal } from './weight';

/** One test per rule of the "Bulk" table of docs/RULES.md that is about the weekly check-in. */

const TODAY = '2027-03-29';
const ago = (n: number) => addDays(TODAY, -n);
let n = 0;
const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const event = (type: string, date: string, payload: object, time = '08:00:00') => ({ id: id(), occurredAt: `${date}T${time}`, type, payload }) as MizanEvent;

const food: LoggedFood = { code: null, name: 'Meal', brand: null, per100g: { kcal: 100, protein: 5, carbs: 10, fat: 4, fiber: 1, sugars: null, satFat: null, salt: null }, nova: null, score: null };
const eat = (date: string, kcal: number) => ['lunch', 'dinner'].map((meal) => event('food_entry', date, { entryId: id(), date, meal, grams: kcal / 2, food }));
const days = (count: number, kcal = 2900) => Array.from({ length: count }, (_, i) => eat(ago(i + 1), kcal)).flat();
/** Daily weigh-ins over `count` days, ending today at `kg`, moving by `perWeek`. */
const scale = (kg: number, perWeek: number, count = 35) => Array.from({ length: count }, (_, i) => event('weight', ago(i), { kg: Math.round((kg - (perWeek * i) / 7) * 100) / 100 }));

const targets = { kcal: 2900, protein: 126, carbs: 440, fat: 70 };
const profile = event('profile', ago(60), { sex: 'male', birthYear: 1997, heightCm: 180, activity: 1.55 });
const bulk = event('goal', ago(60), { ratePerWeekKg: 0.35, ratePercent: 0.5, targetKg: 80 });
const base = [profile, bulk, event('targets', ago(7), targets)];
const review = (...more: MizanEvent[][]) => weeklyReview([...base, ...more.flat()], TODAY);

describe('weekly check-in', () => {
  it('changes nothing without 4 logged days and 1 weigh-in in the last 7 days', () => {
    expect(review(days(3), scale(70, 0.35))).toEqual({ kind: 'missing', loggedDays: 3, neededDays: 4, weighedIn: true });
    expect(review(days(4), [event('weight', ago(7), { kg: 70 })])).toEqual({ kind: 'missing', loggedDays: 4, neededDays: 4, weighedIn: false });
    expect(review(days(4), [event('weight', ago(6), { kg: 70 })]).kind).toBe('week');
    // Half a day is not a logged day.
    expect(review(days(3), eat(ago(4), 600), scale(70, 0.35))).toMatchObject({ kind: 'missing', loggedDays: 3 });
  });

  it('comes back a week after the last change of targets', () => {
    const list = [profile, bulk, event('targets', ago(6), targets), ...days(7), ...scale(70, 0.35)];
    expect(weeklyReview(list, TODAY)).toEqual({ kind: 'wait', date: addDays(TODAY, 1) });
    expect(weeklyReview(list, addDays(TODAY, 1)).kind).toBe('week');
  });

  it('needs a goal, targets and a weight', () => {
    expect(weeklyReview([], TODAY)).toEqual({ kind: 'setup' });
    expect(weeklyReview([bulk, ...scale(70, 0.35)], TODAY)).toEqual({ kind: 'setup' });
  });

  it('never touches the targets by itself', () => {
    const list = [...base, ...days(7), ...scale(70, 0.8)];
    const before = JSON.stringify(list);
    expect(weeklyReview(list, TODAY).kind).toBe('too_fast');
    expect(JSON.stringify(list)).toBe(before);
    expect(currentTargets(list)).toMatchObject(targets);
  });
});

describe('no catch-up', () => {
  it('a missed day changes neither the target of the next one nor the check-in', () => {
    const full = [...base, ...days(28), ...scale(70, 0.35)];
    const missed = full.filter((e) => !(e.type === 'food_entry' && e.payload.date === ago(3)));
    expect(currentTargets(missed)?.kcal).toBe(targets.kcal);
    const [a, b] = [weeklyReview(full, TODAY) as Proposal, weeklyReview(missed, TODAY) as Proposal];
    expect(Math.abs(b.targets.kcal - a.targets.kcal)).toBeLessThanOrEqual(10);
  });

  it('a slow month does not raise the band: it starts again from the real weight', () => {
    const list = [...base, ...scale(70, 0)];
    const band = weightBand(list, TODAY);
    expect(band[0]).toMatchObject({ date: ago(28), low: 70, high: 70 });
    // 4 weeks at half and at 1.5 × 0.35 kg.
    expect(band.find((b) => b.date === TODAY)?.low).toBeCloseTo(70.7);
    expect(band.find((b) => b.date === TODAY)?.high).toBeCloseTo(72.1);
    expect(band.at(-1)?.date).toBe(addDays(TODAY, 14));
  });
});

describe('too fast', () => {
  it('proposes fewer calories after two weeks above 1.5 × the goal', () => {
    const r = review(days(7), scale(70, 0.8)) as Proposal;
    expect(r.kind).toBe('too_fast');
    expect(r.change).toBeLessThanOrEqual(-100);
    expect(r.change).toBeGreaterThanOrEqual(-300);
    expect(r.goal).toBeNull();
    expect(Math.abs(r.targets.protein * 4 + r.targets.fat * 9 + r.targets.carbs * 4 - r.targets.kcal)).toBeLessThanOrEqual(2);
  });

  it('says nothing for one fast week, or for a gain within 1.5 × the goal', () => {
    // On plan for a month, then 2 kg in a week: one check-in only.
    const spike = [...Array.from({ length: 7 }, (_, i) => event('weight', ago(i), { kg: 72 - i * 0.28 })), ...Array.from({ length: 28 }, (_, i) => event('weight', ago(i + 7), { kg: 70 - i * 0.05 }))];
    expect(review(days(7), spike).kind).toBe('week');
    expect(review(days(7), scale(70, 0.45)).kind).toBe('week');
  });

  it('waits two weeks before asking again, and does not judge a goal younger than that', () => {
    const cut = [profile, bulk, event('targets', ago(7), { ...targets, reason: TARGET_REASONS.too_fast })];
    expect(weeklyReview([...cut, ...days(7), ...scale(70, 0.8)], TODAY).kind).toBe('week');
    const young = [profile, event('goal', ago(10), bulk.payload), event('targets', ago(10), targets)];
    expect(weeklyReview([...young, ...days(7), ...scale(70, 0.8)], TODAY).kind).toBe('week');
  });
});

describe('stop', () => {
  it('proposes maintenance at the target weight', () => {
    const r = review(days(7), scale(80.2, 0.1)) as Proposal;
    expect(r).toMatchObject({ kind: 'maintain', stop: 'weight', goal: { ratePerWeekKg: 0 } });
  });

  it('proposes maintenance when the waist reaches half the height, not before', () => {
    expect(review(days(7), scale(74, 0.35), [event('waist', ago(2), { cm: 89.9 })]).kind).toBe('week');
    const r = review(days(7), scale(74, 0.35), [event('waist', ago(2), { cm: 90 })]) as Proposal;
    expect(r).toMatchObject({ kind: 'maintain', stop: 'waist' });
    expect(r.targets.kcal).toBeLessThan(targets.kcal + 1);
  });

  it('then proposes a small cut after two weeks, unless I chose to stay', () => {
    const held = (since: number, ...more: MizanEvent[]) =>
      weeklyReview([profile, bulk, event('goal', ago(since), { ratePerWeekKg: 0 }), event('targets', ago(since), targets), ...more, ...days(7), ...scale(80, 0)], TODAY);
    expect(held(13).kind).toBe('week');
    const r = held(14) as Proposal;
    expect(r).toMatchObject({ kind: 'cut', goal: { ratePerWeekKg: -0.25 } });
    const stay = held(21, event('targets', ago(7), { ...targets, reason: TARGET_REASONS.stay }));
    expect(stay.kind).toBe('week');
    // Maintenance chosen without a bulk before it: no cut to propose.
    expect(weeklyReview([profile, event('goal', ago(30), { ratePerWeekKg: 0 }), event('targets', ago(30), targets), ...days(7), ...scale(70, 0)], TODAY).kind).toBe('week');
  });
});

describe('body measures', () => {
  it('keeps the last waist of a day', () => {
    expect(waistSeries([event('waist', ago(1), { cm: 85 }, '09:00:00'), event('waist', ago(1), { cm: 84 }, '10:00:00'), event('waist', ago(8), { cm: 83 })])).toEqual([
      { date: ago(8), cm: 83 },
      { date: ago(1), cm: 84 },
    ]);
  });

  it('lists the photos that are left, oldest first', () => {
    const [a, b, c] = [id(), id(), id()];
    const photo = (photoId: string, date: string) => event('body_photo', date, { photoId, date });
    expect(bodyPhotos([photo(b, ago(1)), photo(a, ago(30)), photo(c, ago(10)), event('body_photo_delete', ago(0), { photoId: c })])).toEqual([
      { photoId: a, date: ago(30) },
      { photoId: b, date: ago(1) },
    ]);
  });

  it('holds the band at the target weight, and within 1 % at maintenance', () => {
    expect(weightBand([bulk, ...scale(79.5, 0)], TODAY).at(-1)).toMatchObject({ high: 80 });
    const flat = weightBand([event('goal', ago(30), { ratePerWeekKg: 0 }), ...scale(70, 0)], TODAY);
    expect(flat[0]).toMatchObject({ low: 69.3, high: 70.7 });
    expect(weightBand([], TODAY)).toEqual([]);
  });

  it('follows the main lifts', () => {
    const set = (date: string, exerciseId: string, weightKg: number) => event('workout_set', date, { workoutId: id(), setId: id(), exerciseId, weightKg, reps: 5, rir: 0, warmup: false });
    const bench = 'Barbell_Bench_Press_-_Medium_Grip';
    const list = [set(ago(20), bench, 60), set(ago(5), bench, 66), set(ago(20), 'Barbell_Curl', 30), set(ago(5), 'Barbell_Curl', 30), set(ago(5), 'Barbell_Squat', 90)];
    const [first, second, ...rest] = strengthTrends(buildWorkouts(list), TODAY);
    expect(first).toMatchObject({ exercise: { id: bench }, latest: 77, change: 7 });
    expect(second?.exercise.id).toBe('Barbell_Curl');
    expect(rest).toEqual([]);
  });
});

describe('sleep week', () => {
  const night = (date: string, minutes: number, start: string, end: string) => event('health_day', date, { date, source: 'apple_health', steps: null, activeKcal: null, sleepMinutes: minutes, sleepStart: start, sleepEnd: end });

  it('averages the last 7 nights and measures the spread around midnight', () => {
    const list = [
      night(ago(0), 400, `${ago(1)}T23:30:00+01:00`, `${ago(0)}T06:40:00+01:00`),
      night(ago(1), 440, `${ago(1)}T00:20:00+01:00`, `${ago(1)}T07:50:00+01:00`),
      night(ago(2), 420, `${ago(3)}T23:50:00+09:00`, `${ago(2)}T07:00:00+09:00`),
      night(ago(7), 100, `${ago(8)}T23:50:00+01:00`, `${ago(7)}T07:00:00+01:00`),
    ];
    const week = sleepWeek(list, TODAY);
    expect(week).toMatchObject({ count: 3, averageMinutes: 420, bedSpread: 50, wakeSpread: 70 });
    expect(week.nights).toHaveLength(7);
    expect(week.nights.at(-1)?.night).toMatchObject({ bed: 690, wake: 1120 });
  });

  it('does not judge regularity on two nights', () => {
    expect(sleepWeek([night(ago(0), 400, `${ago(1)}T23:30:00Z`, `${ago(0)}T06:40:00Z`)], TODAY)).toMatchObject({ bedSpread: null, wakeSpread: null });
    expect(sleepWeek([], TODAY)).toMatchObject({ averageMinutes: null, count: 0 });
  });
});
