import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import type { LoggedFood, Meal, MizanEvent } from './events';
import { addDays, buildDays, copyEntries, lastMeal, localDate } from './nutrition';

const food: LoggedFood = {
  code: null,
  name: 'Oats',
  brand: null,
  per100g: { kcal: 400, protein: 10, carbs: 60, fat: 8, fiber: 9, sugars: 1, satFat: 1, salt: 0 },
  nova: 1,
  score: 80,
};
let n = 0;
const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const at = () => new Date(Date.UTC(2026, 0, 1) + n * 1000).toISOString();
const entry = (date: string, meal: Meal, grams: number, entryId = id()): MizanEvent => ({
  id: id(),
  occurredAt: at(),
  type: 'food_entry',
  payload: { entryId, date, meal, grams, food },
});
const added = (payload: ReturnType<typeof copyEntries>[number]): MizanEvent => ({ id: id(), occurredAt: at(), type: 'food_entry', payload });

describe('lastMeal', () => {
  const events = [
    entry('2026-03-02', 'breakfast', 50),
    entry('2026-03-04', 'breakfast', 60),
    entry('2026-03-04', 'breakfast', 40),
    entry('2026-03-05', 'lunch', 100),
    entry('2026-03-06', 'breakfast', 70),
  ];
  const days = buildDays(events);

  it('takes the latest earlier day that had this meal, with all its foods', () => {
    const found = lastMeal(days, 'breakfast', '2026-03-06');
    expect(found?.date).toBe('2026-03-04');
    expect(found?.entries.map((e) => e.grams)).toEqual([60, 40]);
    expect(found?.kcal).toBe(400);
  });

  it('never looks at the day itself or later ones', () => {
    expect(lastMeal(days, 'breakfast', '2026-03-02')).toBeNull();
    expect(lastMeal(days, 'dinner', '2026-03-09')).toBeNull();
  });

  it('forgets a day whose entries were deleted', () => {
    const extra = entry('2026-03-07', 'breakfast', 10);
    const gone: MizanEvent = { id: id(), occurredAt: at(), type: 'food_entry_delete', payload: { entryId: (extra.payload as { entryId: string }).entryId } };
    expect(lastMeal(buildDays([...events, extra, gone]), 'breakfast', '2026-03-09')?.date).toBe('2026-03-06');
  });
});

describe('copyEntries', () => {
  it('keeps meal, amount and nutrients under new ids, and adds to what is there', () => {
    const events = [entry('2026-03-02', 'breakfast', 50), entry('2026-03-02', 'dinner', 200), entry('2026-03-03', 'breakfast', 30)];
    const source = buildDays(events).get('2026-03-02')!.entries;
    const copies = copyEntries(source, { date: '2026-03-03' }, id);
    expect(copies.map((c) => [c.date, c.meal, c.grams])).toEqual([
      ['2026-03-03', 'breakfast', 50],
      ['2026-03-03', 'dinner', 200],
    ]);
    expect(new Set([...source, ...copies].map((c) => c.entryId)).size).toBe(4);
    expect(copies[0]!.food).toEqual(food);
    expect(copies[0]!.food.per100g).not.toBe(source[0]!.food.per100g);
    const after = buildDays([...events, ...copies.map(added)]);
    expect(after.get('2026-03-03')!.entries).toHaveLength(3);
    expect(after.get('2026-03-02')!.entries).toHaveLength(2);
  });

  it('can move the copy to another meal', () => {
    const [copy] = copyEntries([{ meal: 'lunch', grams: 80, food }], { date: '2026-03-03', meal: 'snack' }, id);
    expect(copy!.meal).toBe('snack');
  });

  it('editing or deleting one never changes the other', () => {
    const events = [entry('2026-03-02', 'lunch', 100)];
    const source = buildDays(events).get('2026-03-02')!.entries;
    const [copy] = copyEntries(source, { date: '2026-03-03' }, id);
    const edited = [...events, added(copy!), added({ ...copy!, grams: 500 })];
    expect(buildDays(edited).get('2026-03-02')!.totals.kcal).toBe(400);
    const deleted: MizanEvent = { id: id(), occurredAt: at(), type: 'food_entry_delete', payload: { entryId: source[0]!.entryId } };
    expect(buildDays([...edited, deleted]).get('2026-03-03')!.totals.kcal).toBe(2000);
  });
});

describe('calendar days around clock changes', () => {
  beforeAll(() => void vi.stubEnv('TZ', 'Europe/Paris'));
  afterAll(() => void vi.unstubAllEnvs());

  // 2026: clocks go forward on 29 March and back on 25 October.
  it.each([
    ['2026-03-28', '2026-03-29', '2026-03-30'],
    ['2026-10-24', '2026-10-25', '2026-10-26'],
    ['2026-12-31', '2027-01-01', '2027-01-02'],
  ])('%s, %s, %s follow each other', (a, b, c) => {
    expect([addDays(a, 1), addDays(b, 1), addDays(c, -2)]).toEqual([b, c, a]);
  });

  it('a late evening and the minute after midnight are different days', () => {
    expect(localDate(new Date('2026-03-28T22:59:00Z'))).toBe('2026-03-28');
    expect(localDate(new Date('2026-03-28T23:01:00Z'))).toBe('2026-03-29');
    expect(localDate(new Date('2026-10-24T22:01:00Z'))).toBe('2026-10-25');
  });

  it('finds yesterday’s meal across the change', () => {
    const days = buildDays([entry('2026-03-29', 'dinner', 100)]);
    expect(lastMeal(days, 'dinner', addDays('2026-03-29', 1))?.date).toBe('2026-03-29');
  });
});
