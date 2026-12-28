import { describe, expect, it } from 'vitest';

import type { LoggedFood, MizanEvent } from './events';
import { currentFavourites, foodKey, learnedPortions, usualFoods } from './personal';

let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const food = (name: string, code: string | null = null): LoggedFood => ({
  code,
  name,
  brand: null,
  per100g: { kcal: 100, protein: 5, carbs: 10, fat: 3, fiber: null, sugars: null, satFat: null, salt: null },
  nova: null,
  score: null,
});
const log = (date: string, meal: 'breakfast' | 'lunch', grams: number, f: LoggedFood): MizanEvent => ({
  id: uuid(),
  occurredAt: `${date}T08:00:00Z`,
  type: 'food_entry',
  payload: { entryId: uuid(), date, meal, grams, food: f },
});

const skyr = food('Skyr', '3033490004743');
const oats: LoggedFood = { ...food('Oats'), brand: 'Recipe' };
const events = [
  log('2026-11-20', 'breakfast', 150, skyr),
  log('2026-11-22', 'breakfast', 170, skyr),
  log('2026-11-25', 'breakfast', 160, skyr),
  log('2026-11-21', 'breakfast', 50, oats),
  log('2026-11-28', 'breakfast', 60, oats),
  log('2026-11-28', 'lunch', 200, food('Once')),
];

describe('learnedPortions', () => {
  it('uses the median of at least two entries', () => {
    const portions = learnedPortions(events);
    expect(portions.get('3033490004743')).toBe(160);
    expect(portions.get('custom:Oats')).toBe(55);
    expect(portions.has('custom:Once')).toBe(false);
  });
});

describe('usualFoods', () => {
  it('ranks foods per meal by recency-weighted frequency', () => {
    const usual = usualFoods(events, 'breakfast', '2026-11-30');
    expect(usual.map((u) => [u.food.name, u.count, u.grams])).toEqual([
      ['Skyr', 3, 160],
      ['Oats', 2, 60],
    ]);
    expect(usualFoods(events, 'lunch', '2026-11-30')).toEqual([]);
  });
});

describe('quick adds', () => {
  // As the app stores them: a pseudo-portion of 100 g per 500 kcal started.
  const quick = (kcal: number, name = 'Quick add'): [number, LoggedFood] => {
    const grams = Math.max(100, Math.ceil(kcal / 500) * 100);
    const base = food(name);
    return [grams, { ...base, per100g: { ...base.per100g, kcal: Math.round((kcal * 1000) / grams) / 10 } }];
  };
  const kcalOf = (u: { food: LoggedFood; grams: number }) => Math.round((u.food.per100g.kcal * u.grams) / 100);

  it('never mixes quick adds of different sizes', () => {
    const list = [log('2026-11-27', 'lunch', ...quick(300)), log('2026-11-28', 'lunch', ...quick(1200)), log('2026-11-29', 'lunch', ...quick(650))];
    expect(usualFoods(list, 'lunch', '2026-11-30')).toEqual([]);
    // 400 and 800 kcal have the same energy per 100 g of pseudo-portion.
    expect(usualFoods([log('2026-11-27', 'lunch', ...quick(400)), log('2026-11-28', 'lunch', ...quick(800))], 'lunch', '2026-11-30')).toEqual([]);
    const usual = usualFoods([...list, log('2026-11-26', 'lunch', ...quick(1200))], 'lunch', '2026-11-30');
    expect(usual.map((u) => [u.count, kcalOf(u)])).toEqual([[2, 1200]]);
  });

  it('has a key per name and energy, and learns only real portions', () => {
    expect(foodKey(quick(300)[1])).not.toBe(foodKey(quick(450)[1]));
    expect(foodKey(quick(300)[1])).not.toBe(foodKey(quick(300, 'Pizza')[1]));
    expect(foodKey(oats)).toBe('custom:Oats');
    const portions = learnedPortions([log('2026-11-27', 'lunch', ...quick(400)), log('2026-11-28', 'lunch', ...quick(800))]);
    expect([100, 200]).toContain(portions.get(foodKey(quick(400)[1])));
  });
});

describe('currentFavourites', () => {
  it('keeps starred foods, latest first, and drops unstarred ones', () => {
    const fav = (f: LoggedFood, on: boolean, at: string): MizanEvent => ({
      id: uuid(),
      occurredAt: at,
      type: 'favourite',
      payload: { food: f, grams: 150, on },
    });
    const list = currentFavourites([
      fav(skyr, true, '2026-12-01T08:00:00Z'),
      fav(oats, true, '2026-12-02T08:00:00Z'),
      fav(skyr, false, '2026-12-03T08:00:00Z'),
      fav(food('Banana'), true, '2026-12-03T09:00:00Z'),
    ]);
    expect(list.map((f) => f.food.name)).toEqual(['Banana', 'Oats']);
  });
});
