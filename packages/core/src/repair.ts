import type { LoggedFood, MizanEvent } from './events';
import { zeroToCheck } from './fill';
import { buildDays } from './nutrition';
import { currentFavourites, foodKey } from './personal';
import { currentRecipes, recipeAsFood } from './recipes';

/** Foods kept at 0 kcal by mistake, wherever they are: the journal, the favourites and the recipes. */

/** How many logged dishes a repair changes, beyond the foods it names. */
export const dishesIn = (repairs: Repair[]): number => repairs.filter((r) => r.type === 'food_entry' && isRecipe(r.payload.food)).length;

const isRecipe = (food: LoggedFood) => food.code === null && food.brand === 'Recipe';

/** Each food to look into, once. A recipe is only as wrong as its ingredients, so those are listed instead. */
export function zerosToCheck(events: MizanEvent[]): LoggedFood[] {
  const foods = [
    ...[...buildDays(events).values()].flatMap((d) => d.entries).map((e) => e.food),
    ...currentFavourites(events).map((f) => f.food),
    ...currentRecipes(events).flatMap((r) => r.ingredients).map((i) => i.food),
  ].filter((f) => !isRecipe(f) && zeroToCheck(f));
  return [...new Map(foods.map((f) => [foodKey(f), f])).values()];
}

export type Repair = Extract<MizanEvent, { type: 'food_entry' | 'favourite' | 'recipe' }> extends infer E ? (E extends { type: infer T; payload: infer P } ? { type: T; payload: P } : never) : never;

/**
 * The edits that put real values (`real`, by `foodKey`) in place of those zeros, amounts and days
 * unchanged. A dish logged from a recipe follows the version of it that it was logged from.
 */
export function repairZeros(events: MizanEvent[], real: ReadonlyMap<string, LoggedFood>): Repair[] {
  const repairs: Repair[] = [];
  const direct = (food: LoggedFood) => (zeroToCheck(food) ? (real.get(foodKey(food)) ?? null) : null);

  const dishes = new Map<string, LoggedFood>();
  const dishKey = (food: LoggedFood) => `${food.name}:${food.per100g.kcal}`;
  const current = new Set(currentRecipes(events));
  for (const event of events) {
    if (event.type !== 'recipe' || !event.payload.ingredients.some((i) => direct(i.food))) continue;
    const recipe = event.payload;
    const fixed = { ...recipe, ingredients: recipe.ingredients.map((i) => ({ ...i, food: direct(i.food) ?? i.food })) };
    if (current.has(recipe)) repairs.push({ type: 'recipe', payload: fixed });
    dishes.set(dishKey(recipeAsFood(recipe)), recipeAsFood(fixed));
  }
  const repaired = (food: LoggedFood) => (isRecipe(food) ? (dishes.get(dishKey(food)) ?? null) : direct(food));

  // Oldest star first, so that they keep their order.
  for (const { food, grams } of [...currentFavourites(events)].reverse()) {
    const next = repaired(food);
    if (!next) continue;
    // A food without a barcode may be known by its calories: the old star goes.
    if (foodKey(next) !== foodKey(food)) repairs.push({ type: 'favourite', payload: { food, grams, on: false } });
    repairs.push({ type: 'favourite', payload: { food: next, grams, on: true } });
  }
  for (const { entryId, date, meal, grams, food } of [...buildDays(events).values()].flatMap((d) => d.entries)) {
    const next = repaired(food);
    if (next) repairs.push({ type: 'food_entry', payload: { entryId, date, meal, grams, food: next } });
  }
  return repairs;
}
