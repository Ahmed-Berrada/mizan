import type { MizanEvent } from '@mizan/core';

import { recentFoods } from '../recent';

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
