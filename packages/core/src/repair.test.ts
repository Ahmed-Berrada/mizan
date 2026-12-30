import { describe, expect, it } from 'vitest';

import type { LoggedFood, MizanEvent, Recipe } from './events';
import { buildDays } from './nutrition';
import { currentFavourites, foodKey } from './personal';
import { currentRecipes, recipeAsFood } from './recipes';
import { dishesIn, emptyDish, isEmptyRecipe, repairZeros, zerosToCheck } from './repair';

let n = 0;
const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const event = (type: string, payload: object) => ({ id: id(), occurredAt: new Date(Date.UTC(2026, 0, 1) + n * 1000).toISOString(), type, payload }) as MizanEvent;
const food = (name: string, kcal: number, code: string | null = null, brand: string | null = 'Test Farm'): LoggedFood => ({
  code,
  name,
  brand,
  per100g: { kcal, protein: kcal ? 1 : 0, carbs: kcal ? kcal / 4 : 0, fat: 0, fiber: null, sugars: null, satFat: null, salt: null },
  nova: null,
  score: null,
});
const eat = (f: LoggedFood, grams = 100) => event('food_entry', { entryId: id(), date: '2026-01-01', meal: 'lunch', grams, food: f });
const recipe = (over: Partial<Recipe> = {}): Recipe => ({ recipeId: id(), name: 'Wok', servings: 1, cookedWeightG: null, ingredients: [{ food: food('Sauce', 0, '30000014'), grams: 50 }, { food: food('Riz', 150), grams: 150 }], ...over });

const fixed = food('Sauce', 139, '30000014');
const real = new Map([[foodKey(fixed), fixed]]);
/** The journal once the repairs are recorded. */
const after = (events: MizanEvent[], map = real) => [...events, ...repairZeros(events, map).map((r) => event(r.type, r.payload))];
const eaten = (events: MizanEvent[]) => [...buildDays(events).values()].flatMap((d) => d.entries).map((e) => [e.food.name, e.grams, e.food.per100g.kcal]);

describe('zerosToCheck', () => {
  it('finds each one once, wherever it is, and leaves water, tea and real values', () => {
    const events = [eat(food('Sauce', 0, '30000014')), eat(food('Sauce', 0, '30000014')), eat(food('Thé vert', 0)), eat(food('Eau minérale', 0)), eat(food('Coca zéro', 0.3)), eat(food('Riz', 150)), event('favourite', { food: food('Bouillie', 0), grams: 100, on: true }), event('recipe', recipe({ ingredients: [{ food: food('Farce', 0), grams: 10 }] }))];
    expect(zerosToCheck(events).map((f) => f.name)).toEqual(['Sauce', 'Bouillie', 'Farce']);
  });

  it('leaves the calories I typed myself, and the sum of a recipe', () => {
    const dish = { ...food('Detox du matin', 1.5), brand: 'Recipe' };
    expect(zerosToCheck([eat(food('Quick add', 4, null, null)), eat(food('Tomate', 4, null, null)), eat(dish)])).toEqual([]);
  });

  it('lists what is in a dish, not the dish', () => {
    const empty = recipe({ ingredients: [{ food: food('Farce', 0), grams: 10 }] });
    expect(zerosToCheck([event('recipe', empty), eat(recipeAsFood(empty))]).map((f) => f.name)).toEqual(['Farce']);
  });

  it('sees macros that contradict the zero, even of a tea', () => {
    expect(zerosToCheck([eat({ ...food('Thé glacé', 0), per100g: { ...food('', 0).per100g, carbs: 8 } })])).toHaveLength(0);
    expect(zerosToCheck([eat({ ...food('Cola zero', 0), per100g: { ...food('', 0).per100g, carbs: 10 } })])).toHaveLength(1);
  });
});

describe('repairZeros', () => {
  it('replaces the values, keeping the amount and everything else', () => {
    const events = [eat(food('Sauce', 0, '30000014'), 20), eat(food('Thé vert', 0)), eat(food('Riz', 150))];
    expect(eaten(after(events)).sort()).toEqual([['Riz', 100, 150], ['Sauce', 20, 139], ['Thé vert', 100, 0]]);
    expect(repairZeros(events, real)).toHaveLength(1);
  });

  it('touches nothing it has no value for, nor what is already right', () => {
    expect(repairZeros([eat(food('Bouillie', 0)), eat(food('Sauce', 120, '30000014'))], real)).toEqual([]);
  });

  it('repairs a recipe and the dishes logged from it, not those of an older version', () => {
    const now = recipe();
    const old = { ...recipeAsFood(now), per100g: { ...recipeAsFood(now).per100g, kcal: 90 } };
    const events = after([event('recipe', now), eat(recipeAsFood(now), 200), eat(old, 200)]);
    expect(currentRecipes(events)[0]?.ingredients.map((i) => i.food.per100g.kcal)).toEqual([139, 150]);
    expect(eaten(events).map((e) => e[2]).sort()).toEqual([147.3, 90].sort());
  });

  it('repairs a dish logged before the recipe changed, and says how many dishes it changes', () => {
    const before = recipe();
    const now = { ...before, ingredients: [...before.ingredients, { food: food('Oeuf', 140), grams: 50 }] };
    const events = [event('recipe', before), eat(recipeAsFood(before), 200), event('recipe', now), eat(recipeAsFood(now), 200)];
    expect(dishesIn(repairZeros(events, real))).toBe(2);
    expect(repairZeros(events, real).filter((r) => r.type === 'recipe')).toHaveLength(1);
    expect(eaten(after(events)).map((e) => e[2])).toEqual([147.3, 145.8]);
  });

  it('still offers and repairs a dish whose recipe was changed or deleted since', () => {
    const before = recipe();
    const without = { ...before, ingredients: before.ingredients.slice(1) };
    const eatenBefore = [event('recipe', before), eat(recipeAsFood(before), 200)];
    for (const since of [event('recipe', without), event('recipe_delete', { recipeId: before.recipeId })]) {
      const events = [...eatenBefore, since];
      expect(zerosToCheck(events).map((f) => f.name)).toEqual(['Sauce']);
      expect(eaten(after(events)).map((e) => e[2])).toEqual([147.3]);
      expect(zerosToCheck(after(events))).toEqual([]);
    }
  });

  it('leaves a dish that a recipe without any zero gives too', () => {
    const wrong = recipe({ cookedWeightG: 200 });
    const right = { ...wrong, ingredients: wrong.ingredients.slice(1) };
    const events = [event('recipe', wrong), event('recipe', right), eat(recipeAsFood(right), 200)];
    expect(zerosToCheck(events)).toEqual([]);
    expect(repairZeros(events, real)).toEqual([]);
  });

  it('leaves a dish that two versions with different zeros give', () => {
    const one = recipe();
    const two = { ...one, ingredients: [{ food: food('Autre sauce', 0, '30000021'), grams: 50 }, one.ingredients[1] as Recipe['ingredients'][number]] };
    const events = after([event('recipe', one), eat(recipeAsFood(one), 200), event('recipe', two)]);
    expect(eaten(events).map((e) => e[2])).toEqual([112.5]);
  });

  it('repairs favourites in their order, without a second star', () => {
    const quick = food('Bouillie', 0, null, null);
    const events = [event('favourite', { food: food('Sauce', 0, '30000014'), grams: 30, on: true }), event('favourite', { food: quick, grams: 100, on: true })];
    const map = new Map([...real, [foodKey(quick), { ...quick, per100g: food('', 80).per100g }]]);
    expect(currentFavourites(after(events, map)).map((f) => [f.food.name, f.food.per100g.kcal, f.grams])).toEqual([['Bouillie', 80, 100], ['Sauce', 139, 30]]);
  });
});

describe('emptyDish', () => {
  const unknown = recipe({ name: 'Mystère', ingredients: [{ food: food('Sauce', 0, '30000014'), grams: 50 }, { food: food('Garniture', 0), grams: 50 }] });
  const infusion = recipe({ name: 'Boisson du soir', ingredients: [{ food: food('Thé vert', 0), grams: 5 }, { food: food('Eau', 0), grams: 200 }] });

  it('tells a dish nobody knows the calories of from one that has none', () => {
    const events = [event('recipe', unknown), event('recipe', infusion)];
    expect([unknown, infusion].map(isEmptyRecipe)).toEqual([true, false]);
    expect(emptyDish(recipeAsFood(unknown), events)).toBe(true);
    expect(emptyDish(recipeAsFood(infusion), events)).toBe(false);
    // Changed or deleted since: the dish is still what it was.
    expect(emptyDish(recipeAsFood(unknown), [...events, event('recipe', { ...unknown, ingredients: [{ food: food('Riz', 150), grams: 100 }] }), event('recipe_delete', { recipeId: unknown.recipeId })])).toBe(true);
  });

  it('believes the 0 of a brand of water or a herbal tea, and next to nothing is known', () => {
    for (const i of [food('Volvic', 0, '30000021'), food('Verveine', 0), food('Bouillon de légumes', 4.78, '30000038')]) expect(isEmptyRecipe(recipe({ ingredients: [{ food: i, grams: 200 }] })), i.name).toBe(false);
  });

  it('does not take a sweet drink for the water of its brand', () => {
    for (const name of ['Volvic Juicy', 'Volvic Limotion', 'San Pellegrino Limonata', 'Perrier & Juice']) expect(isEmptyRecipe(recipe({ ingredients: [{ food: food(name, 0, '30000045'), grams: 200 }] })), name).toBe(true);
    for (const name of ['Perrier', 'Volvic 1,5 L', 'Badoit gazeuse']) expect(isEmptyRecipe(recipe({ ingredients: [{ food: food(name, 0, '30000045'), grams: 200 }] })), name).toBe(false);
  });

  it('leaves alone a dish with one known ingredient, or whose recipe nobody has', () => {
    const wok = recipe();
    expect(isEmptyRecipe(wok)).toBe(false);
    expect(emptyDish(recipeAsFood(wok), [event('recipe', wok)])).toBe(false);
    expect(emptyDish(recipeAsFood(unknown), [])).toBe(false);
    expect(isEmptyRecipe({ ingredients: [] })).toBe(false);
  });
});
