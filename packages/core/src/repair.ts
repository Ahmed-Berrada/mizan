import type { LoggedFood, MizanEvent, Recipe } from './events';
import { zeroToCheck } from './fill';
import { buildDays } from './nutrition';
import { currentFavourites, foodKey } from './personal';
import { currentRecipes, recipeAsFood } from './recipes';

/** Foods kept at 0 kcal by mistake, wherever they are: the journal, the favourites and the recipes. */

/** How many logged dishes a repair changes, beyond the foods it names. */
export const dishesIn = (repairs: Repair[]): number => repairs.filter((r) => r.type === 'food_entry' && isRecipe(r.payload.food)).length;

const isRecipe = (food: LoggedFood) => food.code === null && food.brand === 'Recipe';

/** A dish at exactly 0: `emptyDish` tells whether it really has none. */
export const isZeroDish = (food: LoggedFood): boolean => isRecipe(food) && food.per100g.kcal === 0;

/** Nobody knows the calories of any ingredient: the sum isn't 0, it is unknown. */
export const isEmptyRecipe = (recipe: Pick<Recipe, 'ingredients'>): boolean => recipe.ingredients.length > 0 && recipe.ingredients.every((i) => i.food.per100g.kcal === 0 && zeroToCheck(i.food));

/** The recipe a dish at 0 was logged from, as it was then, when it is such a one. */
export function emptyRecipeOf(food: LoggedFood, events: MizanEvent[]): Recipe | null {
  if (!isZeroDish(food)) return null;
  const versions = events.flatMap((e) => (e.type === 'recipe' && dishKey(recipeAsFood(e.payload)) === dishKey(food) ? [e.payload] : []));
  return versions.every(isEmptyRecipe) ? (versions.at(-1) ?? null) : null;
}

export const emptyDish = (food: LoggedFood, events: MizanEvent[]): boolean => emptyRecipeOf(food, events) !== null;

const dishKey = (food: LoggedFood) => `${food.name}:${food.per100g.kcal}`;

/**
 * Every version of my recipes holding a zero, by the dish it gives. When another version gives
 * the very same dish, nobody can tell which one was eaten: that dish is left alone.
 */
function wrongVersions(events: MizanEvent[]): Map<string, Recipe> {
  const wrong = new Map<string, Recipe>();
  const unsure = new Set<string>();
  const madeOf = (r: Recipe) => JSON.stringify([r.cookedWeightG, r.ingredients.map((i) => [foodKey(i.food), i.grams])]);
  for (const event of events) {
    if (event.type !== 'recipe') continue;
    const key = dishKey(recipeAsFood(event.payload));
    const known = wrong.get(key);
    if (!event.payload.ingredients.some((i) => zeroToCheck(i.food)) || (known && madeOf(known) !== madeOf(event.payload))) unsure.add(key);
    else wrong.set(key, event.payload);
  }
  for (const key of unsure) wrong.delete(key);
  return wrong;
}

/** Each food to look into, once. A recipe is only as wrong as its ingredients, so those are listed instead. */
export function zerosToCheck(events: MizanEvent[]): LoggedFood[] {
  const kept = [...[...buildDays(events).values()].flatMap((d) => d.entries).map((e) => e.food), ...currentFavourites(events).map((f) => f.food)];
  const versions = wrongVersions(events);
  const foods = [
    ...kept,
    // Dishes eaten from a recipe changed or deleted since.
    ...kept.filter(isRecipe).flatMap((dish) => versions.get(dishKey(dish))?.ingredients ?? []).map((i) => i.food),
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
  const fix = (recipe: Recipe): Recipe | null =>
    recipe.ingredients.some((i) => direct(i.food)) ? { ...recipe, ingredients: recipe.ingredients.map((i) => ({ ...i, food: direct(i.food) ?? i.food })) } : null;
  for (const recipe of currentRecipes(events)) {
    const fixed = fix(recipe);
    if (fixed) repairs.push({ type: 'recipe', payload: fixed });
  }
  for (const [key, version] of wrongVersions(events)) {
    const fixed = fix(version);
    if (fixed) dishes.set(key, recipeAsFood(fixed));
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
