import { describe, expect, it } from 'vitest';

import type { LoggedFood, MizanEvent } from './events';
import { addDays, buildDays, currentTargets, dayCompleteness, entryTotals, mealForTime } from './nutrition';

const skyr: LoggedFood = {
  code: '3033490004743',
  name: 'Skyr',
  brand: 'Milbona',
  per100g: { kcal: 60, protein: 10, carbs: 4, fat: 0.2, fiber: 0, sugars: 4, satFat: 0.1, salt: 0.1 },
  nova: 1,
  score: 93,
};
const E1 = '11111111-1111-4111-8111-111111111111';
const E2 = '22222222-2222-4222-8222-222222222222';
let n = 0;
const ev = (type: string, payload: unknown, at: string): MizanEvent =>
  ({ id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`, occurredAt: at, type, payload }) as MizanEvent;

describe('entries and days', () => {
  it('scales nutrients by grams', () => {
    expect(entryTotals({ grams: 150, food: skyr })).toEqual({ kcal: 90, protein: 15, carbs: 6, fat: 0.3, fiber: 0 });
  });

  it('replays edits and deletes, latest wins', () => {
    const events = [
      ev('food_entry', { entryId: E1, date: '2026-11-30', meal: 'breakfast', grams: 100, food: skyr }, '2026-11-30T08:00:00Z'),
      ev('food_entry', { entryId: E2, date: '2026-11-30', meal: 'snack', grams: 100, food: skyr }, '2026-11-30T16:00:00Z'),
      ev('food_entry', { entryId: E1, date: '2026-11-30', meal: 'breakfast', grams: 200, food: skyr }, '2026-11-30T08:05:00Z'),
      ev('food_entry_delete', { entryId: E2 }, '2026-11-30T17:00:00Z'),
    ];
    const day = buildDays(events).get('2026-11-30');
    expect(day?.entries.map((e) => [e.entryId, e.grams])).toEqual([[E1, 200]]);
    expect(day?.totals.kcal).toBe(120);
  });

  it('uses the latest targets', () => {
    const events = [
      ev('targets', { kcal: 2400, protein: 160, carbs: 250, fat: 80 }, '2026-11-01T00:00:00Z'),
      ev('targets', { kcal: 2200, protein: 160, carbs: 220, fat: 75 }, '2026-11-08T00:00:00Z'),
    ];
    expect(currentTargets(events)).toMatchObject({ kcal: 2200 });
    expect(currentTargets([])).toBeNull();
  });
});

describe('dayCompleteness', () => {
  const day = (kcal: number, entries: number, explicit: 'complete' | 'incomplete' | null = null) => ({
    date: '2026-11-30',
    entries: Array.from({ length: entries }, () => ({}) as never),
    totals: { kcal, protein: 0, carbs: 0, fat: 0, fiber: 0 },
    explicitStatus: explicit,
  });

  it('treats sparse or very low days as incomplete', () => {
    expect(dayCompleteness(day(2300, 1), 2400)).toBe('incomplete');
    expect(dayCompleteness(day(900, 4), 2400)).toBe('incomplete');
    expect(dayCompleteness(day(2100, 4), 2400)).toBe('complete');
    expect(dayCompleteness(day(700, 3), null)).toBe('incomplete');
  });

  it('lets an explicit status win', () => {
    expect(dayCompleteness(day(900, 4, 'complete'), 2400)).toBe('complete');
    expect(dayCompleteness(day(2500, 6, 'incomplete'), 2400)).toBe('incomplete');
  });
});

describe('dates and meals', () => {
  it('picks the meal from the time of day', () => {
    const at = (h: number, m = 0) => new Date(2026, 10, 30, h, m);
    expect([at(8), at(12), at(16), at(20), at(10, 29)].map(mealForTime)).toEqual(['breakfast', 'lunch', 'snack', 'dinner', 'breakfast']);
    expect([at(0, 30), at(3, 59), at(4)].map(mealForTime)).toEqual(['snack', 'snack', 'breakfast']);
  });

  it('adds days across month ends', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
});
