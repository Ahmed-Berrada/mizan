import type { Recipe } from '@mizan/core';

import { recipeProblem } from '../recipeCheck';

const food = { code: null, name: 'Oil', brand: null, per100g: { kcal: 900, protein: 0, carbs: 0, fat: 100, fiber: null, sugars: null, satFat: null, salt: null }, nova: null, score: null };
const recipe = (cookedWeightG: number | null, servings = 1): Recipe => ({ recipeId: 'x', name: 'x', ingredients: [{ food, grams: 200 }], cookedWeightG, servings });

it('refuses recipes whose serving could never be logged', () => {
  expect(recipeProblem(recipe(null))).toBeNull();
  expect(recipeProblem(recipe(50))).toMatch(/too low/);
  expect(recipeProblem(recipe(20_000))).toMatch(/serving/);
});
