import { commonByCode, commonFood, energyGap, fillFromMacros, isZeroDish, zeroToCheck, type LoggedFood, type Meal, type Product } from '@mizan/core';

import type { ProductResponse, SearchHit } from './api';
import { msg, num, t } from './i18n';

/** Snapshot of a product for the log; uses the quality-corrected energy when there is one. */
export const toLoggedFood = ({ product, health }: ProductResponse): LoggedFood | null => logged(product, health.quality.kcal, health.score);

/** The same from a search result. */
export const foodOfHit = ({ product, kcal, health }: SearchHit): LoggedFood | null => logged(product, kcal, health.score);

function logged(product: Product, given: number | null, score: number | null): LoggedFood | null {
  // The server fills empty labels in, but an answer kept on the phone may date from before.
  const gap = energyGap(product);
  const kcal = gap === 'none' ? given : gap === 'macros' ? fillFromMacros(product).per100g.kcal : null;
  if (kcal === null || kcal > 1000) return null;
  const n = product.per100g;
  return {
    code: product.code,
    name: product.name.slice(0, 200),
    brand: product.brand?.slice(0, 100) ?? null,
    per100g: { kcal, protein: n.protein, carbs: n.carbs, fat: n.fat, fiber: n.fiber, sugars: n.sugars, satFat: n.satFat, salt: n.salt },
    nova: product.nova,
    score,
  };
}

/** From the reference tables, not a brand. */
export const isReference = ({ brand }: Pick<Product, 'brand'>): boolean => brand === 'CIQUAL' || brand === 'USDA';

/** What the label calls a serving, unless it is the whole bottle. */
export const oneServing = (servingG: number | null): number | null => (servingG && servingG >= 1 && servingG <= 500 ? Math.round(servingG) : null);

/** Default amount: the product's serving if known and sensible, else 100 g. */
export function defaultGrams(servingG: number | null): number {
  return oneServing(servingG) ?? 100;
}

/** Typed by its calories alone: its weight is made up. */
export const isQuick = (food: LoggedFood): boolean => food.code === null && food.brand === null;

/** Kept at 0 kcal, perhaps from an empty label: to look into before showing it or using it again. */
export const isSuspect = zeroToCheck;

/** Its 0 kcal isn't shown as such before it is looked into (`useRealFood`). */
export const isUnsure = (food: LoggedFood): boolean => isSuspect(food) || isZeroDish(food);

export interface Portion {
  label: string;
  grams: number;
}

/** What a food weighs as eaten: its pieces when it has some, its serving, then round weights. */
export function portionsOf(food: LoggedFood, servingG: number | null = null): { start: number; portions: Portion[] } {
  const common = commonByCode(food.code) ?? commonFood(food.name);
  // One almond isn't a portion.
  const piece = common?.piece && common.piece >= 25 ? common.piece : null;
  const serving = oneServing(servingG);
  const portions: Portion[] = [];
  const add = (label: string, grams: number) => {
    if (!portions.some((p) => p.grams === grams)) portions.push({ label, grams });
  };
  if (piece) for (const n of [1, 2, 3]) add(`× ${num(n)}`, n * piece);
  if (common?.portion) add(t('1 portion'), common.portion);
  if (serving) add(t('1 portion'), serving);
  for (const grams of [50, 100, 150, 200, 300]) add(`${num(grams)} g`, grams);
  return { start: common?.portion ?? piece ?? defaultGrams(servingG), portions: portions.slice(0, 7) };
}

export const MEAL_NAME: Record<Meal, string> = { breakfast: msg('Breakfast'), lunch: msg('Lunch'), dinner: msg('Dinner'), snack: msg('Snacks') };
