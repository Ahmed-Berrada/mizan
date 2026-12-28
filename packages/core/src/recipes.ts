import type { LoggedFood, MizanEvent, Recipe } from './events';
import { locale, t } from './i18n';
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

/**
 * Why a recipe can't be saved as it is, ready to display, or null when it's fine. Checks what
 * would make its food impossible to log: an unrealistic cooked weight or too large a serving.
 */
export function recipeProblem(recipe: Recipe): string | null {
  if (recipe.ingredients.length === 0) return t('Add at least one ingredient.');
  const raw = recipe.ingredients.reduce((s, i) => s + i.grams, 0);
  const weight = recipeWeight(recipe);
  if (!(weight > 0)) return t('Enter a cooked weight above 0 g, or leave it empty.');
  const grams = Math.round(raw).toLocaleString(locale());
  if (weight < raw * 0.1) return t('The cooked weight is too low for {grams} g of ingredients.', { grams });
  if (weight > raw * 10) return t('The cooked weight is too high for {grams} g of ingredients.', { grams });
  const { per100g } = recipeAsFood(recipe);
  if (per100g.kcal > 1000) return t('This makes {kcal} kcal per 100 g, more than pure fat: check the cooked weight.', { kcal: Math.round(per100g.kcal).toLocaleString(locale()) });
  if ((per100g.protein ?? 0) + (per100g.carbs ?? 0) + (per100g.fat ?? 0) > 105) {
    return t('The dish would weigh less than its protein, carbs and fat: check the cooked weight.');
  }
  const serving = servingGrams(recipe);
  if (serving > 5000) return t('One serving is {grams} g; the limit is {limit} g. Add servings.', { grams: serving.toLocaleString(locale()), limit: (5000).toLocaleString(locale()) });
  if (serving < 1) return t('One serving is under 1 g. Use fewer servings.');
  return null;
}
