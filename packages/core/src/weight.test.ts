import { describe, expect, it } from 'vitest';

import type { LoggedFood, MizanEvent } from './events';
import { addDays, buildDays, dayCompleteness, targetsAsOf } from './nutrition';
import { dayStatusFor, estimateExpenditure, goalRate, hampel, initialExpenditure, planFor, startingTargets, trendSeries, weeklyCheckIn, weeksToTarget, weighIns, type Profile } from './weight';

let n = 0;
const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const weight = (date: string, kg: number): MizanEvent => ({ id: id(), occurredAt: `${date}T07:00:00`, type: 'weight', payload: { kg } });
const food: LoggedFood = {
  code: null,
  name: 'Meal',
  brand: null,
  per100g: { kcal: 100, protein: 5, carbs: 10, fat: 4, fiber: 1, sugars: null, satFat: null, salt: null },
  nova: null,
  score: null,
};
/** Two meals adding up to `kcal` on `date`. */
const eat = (date: string, kcal: number): MizanEvent[] =>
  [0.4, 0.6].map((share, i) => ({
    id: id(),
    occurredAt: `${date}T${i ? '19' : '12'}:00:00`,
    type: 'food_entry',
    payload: { entryId: id(), date, meal: i ? 'dinner' : 'lunch', grams: kcal * share, food },
  }) as MizanEvent);

describe('weigh-ins', () => {
  const at = (hour: string, kg: number, source?: 'manual' | 'health_connect'): MizanEvent => ({
    id: id(),
    occurredAt: `2026-11-01T${hour}:00`,
    type: 'weight',
    payload: source ? { kg, source } : { kg },
  });

  it('lets the last manual weigh-in of the day win: it is a correction', () => {
    expect(weighIns([at('07:05', 78.4), at('07:00', 87.4)]).map((w) => w.kg)).toEqual([78.4]);
  });

  it('prefers a manual weigh-in to imported ones, whatever the order', () => {
    expect(weighIns([at('06:00', 80, 'health_connect'), at('07:00', 79.4, 'manual'), at('21:00', 81, 'health_connect')]).map((w) => w.kg)).toEqual([79.4]);
  });

  it('keeps the first of several imported weigh-ins', () => {
    expect(weighIns([at('21:00', 81, 'health_connect'), at('06:00', 80, 'health_connect')]).map((w) => w.kg)).toEqual([80]);
  });

  it('flags typos and water spikes with the Hampel filter', () => {
    const kgs = [80, 80.2, 79.9, 87.9, 80.1, 79.8, 80];
    const list = hampel(kgs.map((kg, i) => ({ date: `2026-11-0${i + 1}`, kg, outlier: false })));
    expect(list.map((w) => w.outlier)).toEqual([false, false, false, true, false, false, false]);
  });

  it('smooths the trend, ignores outliers and carries over missing days', () => {
    const list = [
      { date: '2026-11-01', kg: 80, outlier: false },
      { date: '2026-11-03', kg: 90, outlier: true },
      { date: '2026-11-04', kg: 81, outlier: false },
    ];
    const series = trendSeries(list);
    expect(series.map((p) => p.date)).toEqual(['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04']);
    // Three days elapsed: 1 − 0.9³ = 27 % of the way to 81.
    expect(series.map((p) => p.trend)).toEqual([80, 80, 80, 80.27]);
  });

  it('follows a steady loss as closely with weekly weigh-ins as with daily ones', () => {
    const run = (every: number) =>
      trendSeries(Array.from({ length: 57 }, (_, i) => i).filter((i) => i % every === 0).map((i) => ({ date: addDays('2026-10-01', i), kg: 85 - i * 0.07, outlier: false }))).at(-1)?.trend ?? 0;
    expect(Math.abs(run(7) - run(1))).toBeLessThan(0.35);
  });
});

describe('estimateExpenditure', () => {
  it('recovers true expenditure from a simulated month', () => {
    // True expenditure 2,600 kcal, eating 2,100 → losing 500/7700 kg per day.
    const start = '2026-10-01';
    const events: MizanEvent[] = [];
    for (let i = 0; i < 35; i++) {
      const date = addDays(start, i);
      const noise = ((i * 7) % 5) / 10 - 0.2; // deterministic ±0.2 kg water noise
      events.push(weight(date, 85 - (i * 500) / 7700 + noise));
      events.push(...eat(date, 2100));
    }
    const est = estimateExpenditure(events, addDays(start, 35), { prior: 2300 });
    expect(est.completeDays).toBe(28);
    expect(est.dataWeight).toBe(1);
    expect(est.kcal).toBeGreaterThan(2450);
    expect(est.kcal).toBeLessThan(2750);
  });

  it('leaves incomplete days out instead of reading them as low intake', () => {
    const start = '2026-10-01';
    const events: MizanEvent[] = [];
    for (let i = 0; i < 22; i++) {
      const date = addDays(start, i);
      events.push(weight(date, 80));
      // Every third day only a snack got logged.
      events.push(...(i % 3 === 0 ? eat(date, 300).slice(0, 1) : eat(date, 2400)));
    }
    const est = estimateExpenditure(events, addDays(start, 22), { prior: 2400 });
    // 8 days with only a snack, and the 6 days before the log started.
    expect(est.excludedDays).toBe(14);
    expect(est.averageIntake).toBe(2400);
    expect(est.kcal).toBe(2400);
  });

  // True expenditure 2,600 kcal. `every` = days between weigh-ins, `noise` = ± kg, uniform.
  const TRUE = 2600;
  const random = (seed: number) => () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  const simulate = (o: { days: number; intake: number | ((day: number) => number); weighed?: (day: number) => boolean; noise?: number; seed?: number; prior?: number | null }) => {
    const rng = random(o.seed ?? 1);
    const start = '2026-09-01';
    const events: MizanEvent[] = [];
    let kg = 85;
    for (let i = 0; i <= o.days; i++) {
      const date = addDays(start, i);
      if (o.weighed?.(i) ?? true) events.push(weight(date, kg + (rng() * 2 - 1) * (o.noise ?? 0)));
      if (i === o.days) break;
      const kcal = typeof o.intake === 'number' ? o.intake : o.intake(i);
      events.push(...eat(date, kcal));
      kg += (kcal - TRUE) / 7700;
    }
    return estimateExpenditure(events, addDays(start, o.days), { prior: o.prior ?? null });
  };
  const errorOf = (kcal: number | null) => Math.abs((kcal ?? 0) - TRUE) / TRUE;

  it.each([
    ['loss, daily, 22 days', { days: 22, intake: 2000 }],
    ['loss, weekly, 22 days', { days: 22, intake: 2000, weighed: (d: number) => d % 7 === 0 }],
    ['loss, weekly, 42 days', { days: 42, intake: 2000, weighed: (d: number) => d % 7 === 0 }],
    ['gain, daily', { days: 28, intake: 3000 }],
    ['gain, weekly', { days: 28, intake: 3000, weighed: (d: number) => d % 7 === 0 }],
    ['stable', { days: 28, intake: 2600 }],
    ['gaps in the weigh-ins', { days: 35, intake: 2000, weighed: (d: number) => d < 14 || d > 24 }],
    ['diet started halfway', { days: 28, intake: (d: number) => (d < 14 ? 2900 : 1900) }],
  ])('is within 5 %% without noise: %s', (_name, o) => {
    expect(errorOf(simulate(o).kcal)).toBeLessThan(0.05);
  });

  it('stays within 10 % with ±0.7 kg of daily noise over 28 days', () => {
    const errors = Array.from({ length: 50 }, (_, seed) => errorOf(simulate({ days: 28, intake: 2000, noise: 0.7, seed: seed + 1, prior: 2600 }).kcal));
    expect(Math.max(...errors)).toBeLessThan(0.1);
  });

  it('says honestly how much rests on data', () => {
    const daily = simulate({ days: 28, intake: 2000, prior: 2300 });
    const weekly = simulate({ days: 22, intake: 2000, prior: 2300, weighed: (d) => d % 7 === 0 });
    const early = simulate({ days: 10, intake: 2000, prior: 2300 });
    expect(daily.dataWeight).toBe(1);
    expect(weekly.dataWeight).toBeGreaterThan(0.4);
    expect(weekly.dataWeight).toBeLessThan(0.8);
    expect(early.dataWeight).toBeLessThan(0.4);
    // Two weigh-ins can't tell a trend from water.
    expect(simulate({ days: 22, intake: 2000, prior: 2300, weighed: (d) => d === 0 || d === 21 }).dataWeight).toBe(0);
  });

  it('only averages intake over the days the weigh-ins cover', () => {
    const est = simulate({ days: 28, intake: (d) => (d < 14 ? 3500 : 2000), weighed: (d) => d >= 14 });
    expect(errorOf(est.kcal)).toBeLessThan(0.05);
    expect(est.averageIntake).toBe(2000);
  });

  it('falls back to the starting guess without enough data', () => {
    const est = estimateExpenditure([weight('2026-11-01', 80)], '2026-11-05', { prior: 2500 });
    expect(est).toMatchObject({ kcal: 2500, dataWeight: 0 });
  });

  it('computes a Mifflin-St Jeor starting guess', () => {
    expect(initialExpenditure({ sex: 'male', birthYear: 1996, heightCm: 180, activity: 1.5 }, 80, 2026)).toBe(2670); // (800 + 1125 − 150 + 5) × 1.5
  });
});

describe('dayStatusFor', () => {
  const target = (date: string, kcal: number): MizanEvent => ({ id: id(), occurredAt: `${date}T08:00:00`, type: 'targets', payload: { kcal, protein: 100, carbs: 100, fat: 40 } });
  const profile: MizanEvent = { id: id(), occurredAt: '2026-10-01T08:00:00', type: 'profile', payload: { sex: 'male', birthYear: 1990, heightCm: 185, activity: 1.7 } };

  it('counts a well logged 1,200 kcal day when the target is low, in the journal and in the estimate', () => {
    const events: MizanEvent[] = [profile, target('2026-10-01', 1300)];
    for (let i = 0; i < 28; i++) events.push(weight(addDays('2026-10-01', i), 85), ...eat(addDays('2026-10-01', i), 1200));
    const status = dayStatusFor(events);
    expect(status('2026-10-10')).toBe('complete');
    expect(estimateExpenditure(events, '2026-10-29', { prior: 2900 })).toMatchObject({ completeDays: 28, excludedDays: 0, averageIntake: 1200 });
  });

  it('uses the target in force on that day', () => {
    const events = [target('2026-10-01', 1300), target('2026-10-20', 3000), ...eat('2026-10-10', 1200), ...eat('2026-10-21', 1200)];
    const status = dayStatusFor(events);
    expect([status('2026-10-10'), status('2026-10-21'), status('2026-10-22')]).toEqual(['complete', 'incomplete', 'incomplete']);
  });

  it('uses the starting guess without a target', () => {
    const events = [profile, weight('2026-10-01', 85), ...eat('2026-10-10', 1200)];
    expect(dayStatusFor(events)('2026-10-10')).toBe('incomplete');
    expect(dayStatusFor(eat('2026-10-10', 1200))('2026-10-10')).toBe('complete');
  });

  it('counts an empty day as zero only when it was a fast', () => {
    const mark = (fasted?: boolean): MizanEvent => ({ id: id(), occurredAt: '2026-10-10T22:00:00', type: 'day_status', payload: { date: '2026-10-10', status: 'complete', ...(fasted === undefined ? {} : { fasted }) } });
    expect(dayStatusFor([mark()])('2026-10-10')).toBe('incomplete');
    expect(dayStatusFor([mark(false)])('2026-10-10')).toBe('incomplete');
    expect(dayStatusFor([mark(true)])('2026-10-10')).toBe('complete');
    // Eating after declaring a fast cancels it: 50 kcal must not count as a full day.
    expect(dayStatusFor([mark(true), ...eat('2026-10-10', 50)])('2026-10-10')).toBe('incomplete');
    const day = buildDays([mark()]).get('2026-10-10');
    expect(day && dayCompleteness(day, null)).toBe('incomplete');
  });

  it('finds the targets in force on a date', () => {
    const events = [target('2026-10-20', 2200), target('2026-10-01', 2500)];
    expect(['2026-09-01', '2026-10-01', '2026-10-19', '2026-10-20'].map((d) => targetsAsOf(events, d)?.kcal)).toEqual([2500, 2500, 2500, 2200]);
    expect(targetsAsOf([], '2026-10-01')).toBeNull();
  });
});

describe('weeklyCheckIn', () => {
  it('sets targets from expenditure and goal, with protein from body weight', () => {
    const c = weeklyCheckIn({ expenditure: 2600, ratePerWeekKg: -0.5, trendKg: 80, current: { kcal: 2100, protein: 150, carbs: 200, fat: 70 } });
    expect(c.targets.kcal).toBe(2050);
    expect(c.targets.protein).toBe(144);
    expect(c.targets.protein * 4 + c.targets.carbs * 4 + c.targets.fat * 9).toBeCloseTo(2050, -1);
  });

  it('limits weekly changes and keeps a floor', () => {
    expect(weeklyCheckIn({ expenditure: 3200, ratePerWeekKg: 0, trendKg: 80, current: { kcal: 2400, protein: 0, carbs: 0, fat: 0 } }).targets.kcal).toBe(2700);
    expect(weeklyCheckIn({ expenditure: 1500, ratePerWeekKg: -1, trendKg: 60, current: null }).targets.kcal).toBe(1200);
  });

  const t = (kcal: number) => ({ kcal, protein: 150, carbs: 200, fat: 70 });
  const macroKcal = (x: { protein: number; carbs: number; fat: number }) => x.protein * 4 + x.carbs * 4 + x.fat * 9;

  it('moves at most 300 kcal a week, however often it is applied', () => {
    const input = { expenditure: 2600, ratePerWeekKg: -1, trendKg: 80, weekAgo: t(2400) };
    const first = weeklyCheckIn({ ...input, current: t(2400) });
    const second = weeklyCheckIn({ ...input, current: first.targets });
    expect([first.targets.kcal, second.targets.kcal]).toEqual([2100, 2100]);
    expect(second.change).toBe(0);
    expect(weeklyCheckIn({ ...input, weekAgo: t(2405), current: t(2405) }).targets.kcal).toBeGreaterThanOrEqual(2105);
  });

  it.each([[140, 1500], [140, 2000], [60, 1200], [90, 3500], [200, 1500]])('keeps macros and calories consistent (%i kg, %i kcal)', (trendKg, kcal) => {
    const { targets } = weeklyCheckIn({ expenditure: kcal, ratePerWeekKg: 0, trendKg, current: null });
    expect(targets.kcal).toBe(kcal);
    expect(Math.abs(macroKcal(targets) - kcal)).toBeLessThanOrEqual(5);
    expect(targets.carbs).toBeGreaterThan(0);
  });

  it('has a floor that depends on sex', () => {
    const low = (sex?: 'male' | 'female') => weeklyCheckIn({ expenditure: 1500, ratePerWeekKg: -1, trendKg: 60, current: null, sex });
    expect([low('male'), low('female'), low()].map((c) => c.targets.kcal)).toEqual([1500, 1200, 1200]);
    expect(low('male').notes.join()).toContain('1,500 kcal minimum');
  });

  it('warns when the estimate is far from the starting guess', () => {
    const notes = (expenditure: number) => weeklyCheckIn({ expenditure, ratePerWeekKg: 0, trendKg: 80, current: null, startingGuess: 2600 }).notes.join();
    expect(notes(1900)).toContain('food log is probably incomplete');
    expect(notes(3400)).toContain('starting guess');
    expect(notes(2100)).toBe('');
  });
});

describe('lean bulk', () => {
  const profile: Profile = { sex: 'male', birthYear: 1997, heightCm: 180, activity: 1.55 };
  const bulk = { ratePerWeekKg: 0.35, ratePercent: 0.5, targetKg: 80 };
  const at = '2027-01-10T08:00:00';
  const events = (goal: object, kg = 70): MizanEvent[] =>
    [
      { type: 'profile', payload: profile },
      { type: 'goal', payload: goal },
      { type: 'weight', payload: { kg } },
    ].map((e) => ({ ...e, id: id(), occurredAt: at }) as MizanEvent);

  it('eats expenditure + 0.5 % of body weight a week, with 1.8 g/kg protein and 1 g/kg fat', () => {
    const t = startingTargets(profile, bulk, 70, 2027);
    // 0.35 kg a week = 385 kcal a day above the expenditure.
    expect(t.kcal).toBe(Math.round((initialExpenditure(profile, 70, 2027) + 385) / 10) * 10);
    expect(t.protein).toBe(126);
    expect(t.fat).toBe(70);
    expect(Math.abs(t.protein * 4 + t.fat * 9 + t.carbs * 4 - t.kcal)).toBeLessThanOrEqual(2);
  });

  it('keeps fat between 20 and 35 % of calories', () => {
    expect(startingTargets(profile, bulk, 70, 2027, 4000).fat).toBe(Math.round((4390 * 0.2) / 9));
    expect(startingTargets(profile, { ...bulk, targetKg: 150 }, 120, 2027, 1500).fat).toBe(Math.round((2160 * 0.35) / 9));
  });

  it('follows my weight, then stops at the target', () => {
    expect(goalRate(bulk, 60)).toBe(0.3);
    expect(goalRate(bulk, 76)).toBe(0.38);
    expect(goalRate(bulk, 80)).toBe(0);
    expect(goalRate({ ratePerWeekKg: -0.5, targetKg: 65 }, 64.8)).toBe(0);
    expect(goalRate({ ratePerWeekKg: -0.5 }, 64.8)).toBe(-0.5);
  });

  it('says how many weeks are left', () => {
    expect(weeksToTarget(bulk, 70)).toBe(27);
    expect(weeksToTarget(bulk, 81)).toBe(0);
    expect(weeksToTarget({ ratePerWeekKg: -0.5, targetKg: 65 }, 70)).toBe(10);
    expect(weeksToTarget({ ratePerWeekKg: 0.25 }, 70)).toBeNull();
    expect(weeksToTarget({ ratePerWeekKg: 0, targetKg: 80 }, 70)).toBeNull();
  });

  it('gives the same first targets on every screen, and maintenance once there', () => {
    expect(planFor(events(bulk), '2027-01-10').checkIn?.targets).toEqual(startingTargets(profile, bulk, 70, 2027));
    const done = planFor(events(bulk, 80), '2027-01-10');
    expect(done.checkIn?.targets.kcal).toBe(Math.round(initialExpenditure(profile, 80, 2027) / 10) * 10);
  });

  it('does not pull a new goal back towards the old targets', () => {
    const old = { kcal: 2100, protein: 120, carbs: 200, fat: 60 };
    const fresh = startingTargets(profile, bulk, 70, 2027);
    const list = [
      { id: id(), occurredAt: '2026-12-01T08:00:00', type: 'targets', payload: old },
      ...events(bulk),
      { id: id(), occurredAt: '2027-01-10T08:01:00', type: 'targets', payload: fresh },
    ] as MizanEvent[];
    for (const day of ['2027-01-10', '2027-01-13', '2027-01-20']) expect(planFor(list, day).checkIn?.change).toBe(0);
  });

  it('still reads a goal saved before the bulk mode', () => {
    expect(planFor(events({ ratePerWeekKg: -0.25 }), '2027-01-10').goal).toEqual({ ratePerWeekKg: -0.25 });
  });

  it('needs a goal and a weigh-in before proposing anything', () => {
    expect(planFor([], '2027-01-10')).toMatchObject({ trendKg: null, prior: null, checkIn: null });
  });
});
