import { describe, expect, it } from 'vitest';

import type { LoggedFood, MizanEvent } from './events';
import { addDays } from './nutrition';
import { estimateExpenditure, hampel, initialExpenditure, trendSeries, weeklyCheckIn, weighIns } from './weight';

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
  it('keeps the first weigh-in of each day', () => {
    const events = [
      { ...weight('2026-11-01', 80), occurredAt: '2026-11-01T21:00:00' },
      weight('2026-11-01', 79.4),
    ];
    expect(weighIns(events).map((w) => w.kg)).toEqual([79.4]);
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
    expect(series.map((p) => p.trend)).toEqual([80, 80, 80, 80.1]);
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
    expect(est.completeDays).toBe(21);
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
    expect(est.excludedDays).toBe(7);
    expect(est.averageIntake).toBe(2400);
    expect(est.kcal).toBe(2400);
  });

  it('falls back to the starting guess without enough data', () => {
    const est = estimateExpenditure([weight('2026-11-01', 80)], '2026-11-05', { prior: 2500 });
    expect(est).toMatchObject({ kcal: 2500, dataWeight: 0 });
  });

  it('computes a Mifflin-St Jeor starting guess', () => {
    expect(initialExpenditure({ sex: 'male', birthYear: 1996, heightCm: 180, activity: 1.5 }, 80, 2026)).toBe(2670); // (800 + 1125 − 150 + 5) × 1.5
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
});
