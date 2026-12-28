import { describe, expect, it } from 'vitest';

import type { LoggedFood, MizanEvent, Recipe } from './events';
import { entryTotals } from './nutrition';
import { currentRecipes, recipeAsFood, recipeProblem, recipeWeight, servingGrams } from './recipes';

const food = (name: string, kcal: number, protein: number, nova: number | null): LoggedFood => ({
  code: null,
  name,
  brand: null,
  per100g: { kcal, protein, carbs: 0, fat: 0, fiber: null, sugars: null, satFat: null, salt: null },
  nova,
  score: null,
});
const recipe: Recipe = {
  recipeId: '11111111-1111-4111-8111-111111111111',
  name: 'Chicken rice',
  ingredients: [
    { food: food('Rice, raw', 350, 7, 1), grams: 200 },
    { food: food('Chicken breast, raw', 110, 23, 1), grams: 400 },
  ],
  cookedWeightG: 1000,
  servings: 4,
};

describe('recipes', () => {
  it('uses the cooked weight when given', () => {
    expect(recipeWeight(recipe)).toBe(1000);
    expect(recipeWeight({ ...recipe, cookedWeightG: null })).toBe(600);
    expect(servingGrams(recipe)).toBe(250);
  });

  it('turns ingredients into nutrients per 100 g of the dish', () => {
    const f = recipeAsFood(recipe);
    // (700 + 440) kcal / 1000 g
    expect(f.per100g.kcal).toBe(114);
    // (14 + 92) g protein / 1000 g
    expect(f.per100g.protein).toBe(10.6);
    expect(f.per100g.fiber).toBeNull();
    expect(f.nova).toBe(1);
    // A serving logs exactly a quarter of the pot.
    expect(entryTotals({ grams: 250, food: f }).kcal).toBe(285);
  });

  it('accepts realistic recipes', () => {
    const rice = [{ food: food('Rice, raw', 350, 7, 1), grams: 100 }];
    expect(recipeProblem(recipe)).toBeNull();
    expect(recipeProblem({ ...recipe, cookedWeightG: null })).toBeNull();
    expect(recipeProblem({ ...recipe, ingredients: rice, cookedWeightG: 300, servings: 1 })).toBeNull();
    // Broth: mostly water that isn't listed as an ingredient.
    expect(recipeProblem({ ...recipe, ingredients: rice, cookedWeightG: 900, servings: 2 })).toBeNull();
  });

  it('explains what is wrong before saving', () => {
    expect(recipeProblem({ ...recipe, cookedWeightG: 10 })).toContain('cooked weight');
    expect(recipeProblem({ ...recipe, cookedWeightG: 100 })).toContain('kcal per 100 g');
    expect(recipeProblem({ ...recipe, cookedWeightG: 20_000 })).toContain('cooked weight');
    expect(recipeProblem({ ...recipe, cookedWeightG: 0 })).toContain('cooked weight');
    expect(recipeProblem({ ...recipe, cookedWeightG: Number.NaN })).toContain('cooked weight');
    expect(recipeProblem({ ...recipe, ingredients: [{ food: food('Rice', 350, 7, 1), grams: 5000 }, { food: food('Oil', 900, 0, 1), grams: 1000 }], cookedWeightG: null, servings: 1 })).toContain('5,000 g');
    expect(recipeProblem({ ...recipe, ingredients: [] })).toContain('ingredient');
  });

  it('replays edits and deletes', () => {
    const ev = (type: 'recipe' | 'recipe_delete', payload: unknown, at: string) =>
      ({ id: `00000000-0000-4000-8000-${at.slice(-3)}000000000`, occurredAt: `2026-12-0${at}`, type, payload }) as unknown as MizanEvent;
    const events = [
      ev('recipe', recipe, '1T00:00:00Z'),
      ev('recipe', { ...recipe, name: 'Chicken rice v2' }, '2T00:00:00Z'),
    ];
    expect(currentRecipes(events).map((r) => r.name)).toEqual(['Chicken rice v2']);
    expect(currentRecipes([...events, ev('recipe_delete', { recipeId: recipe.recipeId }, '3T00:00:00Z')])).toEqual([]);
  });
});
