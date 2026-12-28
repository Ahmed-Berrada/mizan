import { recipeAsFood, servingGrams, type Recipe } from '@mizan/core';

/** Why a recipe could be saved but never logged: one serving must fit in a journal entry. */
export function recipeProblem(recipe: Recipe): string | null {
  const food = recipeAsFood(recipe);
  const portion = servingGrams(recipe);
  if (portion < 1 || portion > 5000) return 'One serving must weigh between 1 and 5000 g. Change the servings or the cooked weight.';
  const { kcal, ...nutrients } = food.per100g;
  if (kcal > 1000 || Object.values(nutrients).some((v) => (v ?? 0) > 1000)) {
    return 'The cooked weight is too low for these ingredients.';
  }
  return null;
}
