import { buildDays, type LoggedFood, type MizanEvent } from '@mizan/core';

export interface RecentFood {
  food: LoggedFood;
  grams: number;
}

/** Distinct foods still in the journal, most recently logged first, with the amount last used. */
export function recentFoods(events: MizanEvent[], limit = 15): RecentFood[] {
  const entries = [...buildDays(events).values()].flatMap((d) => d.entries).sort((a, b) => b.loggedAt.localeCompare(a.loggedAt));
  const seen = new Map<string, RecentFood>();
  for (const e of entries) {
    const key = e.food.code ?? `custom:${e.food.name}`;
    if (!seen.has(key)) seen.set(key, { food: e.food, grams: e.grams });
    if (seen.size >= limit) break;
  }
  return [...seen.values()];
}

/** Foods with a barcode as they were last logged: a corrected label replaces the one kept in a favourite. The amount stays the one I starred. */
export function asLastLogged<T extends RecentFood>(list: T[], logged: RecentFood[]): T[] {
  const last = new Map(logged.filter((r) => r.food.code).map((r) => [r.food.code, r]));
  return list.map((item) => {
    const found = item.food.code ? last.get(item.food.code) : undefined;
    return found ? { ...item, food: found.food } : item;
  });
}

/**
 * `list` without the foods already offered above it. A food with a barcode or a name is one food
 * whatever the amount; quick adds sharing a name are told apart by their calories.
 */
export function withoutShown<T extends RecentFood>(list: T[], shown: RecentFood[]): T[] {
  const same = ({ food, grams }: RecentFood) =>
    food.code ?? (food.brand === null ? `${food.name}:${Math.round((food.per100g.kcal * grams) / 100)}` : `recipe:${food.name}`);
  const seen = new Set(shown.map(same));
  return list.filter((item) => !seen.has(same(item)));
}
