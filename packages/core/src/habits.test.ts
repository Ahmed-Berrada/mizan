import { describe, expect, it } from 'vitest';

import type { LoggedFood, MizanEvent } from './events';
import { computeHabits, fitScore } from './habits';
import { makeProduct } from './testing';

let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const food = (nova: number | null, score: number | null, protein: number): LoggedFood => ({
  code: null,
  name: 'x',
  brand: null,
  per100g: { kcal: 100, protein, carbs: 10, fat: 3, fiber: null, sugars: null, satFat: null, salt: null },
  nova,
  score,
});
const entry = (date: string, hour: number, meal: 'lunch' | 'dinner', grams: number, f: LoggedFood): MizanEvent => ({
  id: uuid(),
  occurredAt: new Date(`${date}T${String(hour).padStart(2, '0')}:00:00`).toISOString(),
  type: 'food_entry',
  payload: { entryId: uuid(), date, meal, grams, food: f },
});

describe('computeHabits', () => {
  // 2026-11-23 is a Monday; log Mon–Fri fully, nothing at the weekend.
  const events: MizanEvent[] = [];
  for (const d of ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27']) {
    events.push(entry(d, 12, 'lunch', 1000, food(1, 90, 3)), entry(d, 22, 'dinner', 1000, food(4, 30, 1)));
  }
  const h = computeHabits(events, '2026-11-30', 7);

  it('measures processing, scores and timing by calories', () => {
    expect(h.ultraProcessedShare).toBe(0.5);
    expect(h.averageScore).toBe(60);
    expect(h.lateShare).toBe(0.5);
    expect(h.averageProteinPerMeal).toBe(20);
    expect(h.proteinMealsShare).toBe(0.5);
  });

  it('exposes the weekday/weekend logging gap', () => {
    expect(h.completeness).toEqual({ weekdays: 1, weekends: 0 });
    expect(h.loggedDays).toBe(5);
  });
});

describe('late meals', () => {
  const lateShare = (events: MizanEvent[]) => computeHabits(events, '2026-11-30', 7).lateShare;
  const edited = (e: MizanEvent, at: string): MizanEvent => ({ ...e, id: uuid(), occurredAt: new Date(at).toISOString() }) as MizanEvent;

  it('uses the time a meal was first logged, not the time it was edited', () => {
    const lunch = entry('2026-11-25', 12, 'lunch', 500, food(1, 90, 3));
    expect(lateShare([lunch, edited(lunch, '2026-11-25T22:30:00')])).toBe(0);
    const dinner = entry('2026-11-25', 22, 'dinner', 500, food(1, 90, 3));
    expect(lateShare([dinner, edited(dinner, '2026-11-26T09:00:00')])).toBe(1);
  });

  it('counts food after midnight as late, until 4:00', () => {
    expect([0, 3, 4, 20, 21].map((h) => lateShare([entry('2026-11-25', h, 'dinner', 500, food(1, 90, 3))]))).toEqual([1, 1, 0, 0, 1]);
  });
});

describe('completeness', () => {
  it('follows the same rule as the journal', () => {
    const low = [entry('2026-11-25', 12, 'lunch', 600, food(1, 90, 3)), entry('2026-11-25', 19, 'dinner', 600, food(1, 90, 3))];
    const target: MizanEvent = { id: uuid(), occurredAt: '2026-11-01T08:00:00Z', type: 'targets', payload: { kcal: 1300, protein: 100, carbs: 100, fat: 40 } };
    expect(computeHabits([...low, target], '2026-11-30', 7, 2600).completeness.weekdays).toBe(0.2);
  });
});

describe('fitScore', () => {
  const targets = { kcal: 2200, protein: 160, carbs: 220, fat: 70 };
  const eaten = { kcal: 1400, protein: 80, carbs: 150, fat: 50, fiber: 10 };

  it('rewards protein-dense portions that fit', () => {
    const skyr = makeProduct({ per100g: { kcal: 60, protein: 10 } });
    expect(fitScore(skyr, 150, eaten, targets)).toMatchObject({ score: 100 });
  });

  it('uses the corrected energy', () => {
    // 250 kcal typed in kJ: 100 g is 250 kcal, not 1,046.
    const per100g = { kcal: 1046, protein: 20, carbs: 20, fat: 10, fiber: 0, sugars: 5, satFat: 2 };
    expect(fitScore(makeProduct({ per100g }), 100, eaten, targets)?.reasons.join(' ')).toContain('fits in the 800 kcal left');
  });

  it('penalises portions that overshoot', () => {
    const chips = makeProduct({ per100g: { kcal: 540, protein: 6 } });
    const fit = fitScore(chips, 200, eaten, targets);
    expect(fit?.score).toBeLessThan(30);
    expect(fit?.reasons.join(' ')).toContain('more than the 800 kcal left');
  });
});
