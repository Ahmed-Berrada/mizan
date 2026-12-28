import type { MizanEvent } from '@mizan/core';

import { asLastLogged, recentFoods, withoutShown } from '../recent';

const food = (name: string) => ({
  code: null,
  name,
  brand: null,
  per100g: { kcal: 100, protein: null, carbs: null, fat: null, fiber: null, sugars: null, satFat: null, salt: null },
  nova: null,
  score: null,
});
const entry = (entryId: string, name: string, at: string) =>
  ({ id: at, occurredAt: at, type: 'food_entry', payload: { entryId, date: '2026-01-01', meal: 'lunch', grams: 100, food: food(name) } }) as MizanEvent;

it('drops foods whose entries were all deleted', () => {
  const events = [
    entry('a', 'Rice', '2026-01-01T10:00:00Z'),
    entry('b', 'Skyr', '2026-01-01T11:00:00Z'),
    { id: 'x', occurredAt: '2026-01-01T12:00:00Z', type: 'food_entry_delete', payload: { entryId: 'b' } } as MizanEvent,
  ];
  expect(recentFoods(events).map((r) => r.food.name)).toEqual(['Rice']);
});

it('offers each food once: what is shown above is left out below', () => {
  const food = (name: string, code: string | null = null, kcal = 100) => ({
    food: { code, name, brand: null, per100g: { kcal, protein: null, carbs: null, fat: null, fiber: null, sugars: null, satFat: null, salt: null }, nova: null, score: null },
    grams: 100,
  });
  const list = [food('Skyr', '12345678'), food('Quick add', null, 300), food('Quick add', null, 650), food('Banana')];
  const left = withoutShown(list, [{ ...food('Skyr renamed', '12345678'), grams: 40 }, food('Quick add', null, 650), food('Banana')]);
  expect(left.map((f) => f.food.per100g.kcal)).toEqual([300]);
});

test('a favourite keeps its amount and follows the label last logged', () => {
  const old = { food: { code: '12345678', name: 'Skyr', brand: null, per100g: { kcal: 60 } }, grams: 150 } as never;
  const now = { food: { code: '12345678', name: 'Skyr', brand: null, per100g: { kcal: 90 } }, grams: 200 } as never;
  const manual = { food: { code: null, name: 'Rice', brand: null, per100g: { kcal: 130 } }, grams: 80 } as never;
  expect(asLastLogged([old, manual], [now])).toEqual([{ ...(now as object), grams: 150 }, manual]);
});
