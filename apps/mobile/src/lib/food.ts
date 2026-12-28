import type { LoggedFood, Meal } from '@mizan/core';

import type { ProductResponse } from './api';
import { msg } from './i18n';

/** Snapshot of a product for the log; uses the quality-corrected energy when there is one. */
export function toLoggedFood({ product, health }: ProductResponse): LoggedFood | null {
  const kcal = health.quality.kcal;
  if (kcal === null || kcal > 1000) return null;
  const n = product.per100g;
  return {
    code: product.code,
    name: product.name,
    brand: product.brand,
    per100g: { kcal, protein: n.protein, carbs: n.carbs, fat: n.fat, fiber: n.fiber, sugars: n.sugars, satFat: n.satFat, salt: n.salt },
    nova: product.nova,
    score: health.score,
  };
}

/** Default amount: the product's serving if known and sensible, else 100 g. */
export function defaultGrams(servingG: number | null): number {
  return servingG && servingG > 0 && servingG <= 1000 ? Math.round(servingG) : 100;
}

export const MEAL_NAME: Record<Meal, string> = { breakfast: msg('Breakfast'), lunch: msg('Lunch'), dinner: msg('Dinner'), snack: msg('Snacks') };
