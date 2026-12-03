import type { LoggedFood, MizanEvent, Recipe } from './events';
import { entryTotals } from './nutrition';

/** Recipes: totals from ingredients, per 100 g of the finished dish, and per serving. */

export function currentRecipes(events: MizanEvent[]): Recipe[] {
  const recipes = new Map<string, Recipe>();
  for (const e of [...events].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))) {
    if (e.type === 'recipe') recipes.set(e.payload.recipeId, e.payload);
    else if (e.type === 'recipe_delete') recipes.delete(e.payload.recipeId);
  }
  return [...recipes.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function recipeWeight(recipe: Recipe): number {
  return recipe.cookedWeightG ?? recipe.ingredients.reduce((s, i) => s + i.grams, 0);
}

export function servingGrams(recipe: Recipe): number {
  return Math.round(recipeWeight(recipe) / recipe.servings);
}

const sumOrNull = (values: (number | null)[], factors: number[]): number | null =>
  values.every((v) => v === null) ? null : Math.round(values.reduce<number>((s, v, i) => s + (v ?? 0) * (factors[i] ?? 0), 0) * 10) / 10;

/**
 * The recipe as a loggable food (nutrients per 100 g of the finished dish). Unknown nutrients
 * stay unknown only if no ingredient has them.
 */
export function recipeAsFood(recipe: Recipe): LoggedFood {
  const weight = recipeWeight(recipe);
  const factors = recipe.ingredients.map((i) => i.grams / weight);
  const n = (key: keyof LoggedFood['per100g']) => sumOrNull(recipe.ingredients.map((i) => i.food.per100g[key]), factors);
  const totalKcal = recipe.ingredients.reduce((s, i) => s + entryTotals(i).kcal, 0);
  const novas = recipe.ingredients.map((i) => i.food.nova).filter((v): v is number => v !== null);
  return {
    code: null,
    name: recipe.name,
    brand: 'Recipe',
    per100g: {
      kcal: Math.round((totalKcal / weight) * 1000) / 10,
      protein: n('protein'),
      carbs: n('carbs'),
      fat: n('fat'),
      fiber: n('fiber'),
      sugars: n('sugars'),
      satFat: n('satFat'),
      salt: n('salt'),
    },
    // A dish is as processed as its most processed ingredient.
    nova: novas.length === recipe.ingredients.length ? Math.max(...novas) : null,
    score: null,
  };
}
