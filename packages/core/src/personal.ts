import type { LoggedFood, Meal, MizanEvent } from './events';
import { buildDays } from './nutrition';

/**
 * Convenience learned from my own log. It only changes defaults and ordering, never the
 * health ranking (see docs/DATA-QUALITY.md, bias from my own history).
 */

/** Typed by numbers only: no barcode, no brand (recipes have the brand "Recipe"). */
const isQuickAdd = (food: LoggedFood) => food.code === null && food.brand === null;

/** Identity of a food. Quick adds often share a name ("Quick add"), so their energy counts too. */
const key = (food: LoggedFood) => food.code ?? (isQuickAdd(food) ? `custom:${food.name}:${food.per100g.kcal}` : `custom:${food.name}`);

/** Quick adds are stored as pseudo-portions, so only the calories of the whole portion identify them. */
const portionKey = ({ food, grams }: { food: LoggedFood; grams: number }) =>
  isQuickAdd(food) ? `custom:${food.name}:${Math.round((food.per100g.kcal * grams) / 100)}kcal` : key(food);

/** Median amount I log for each food (by `foodKey`), once I've logged it at least twice. */
export function learnedPortions(events: MizanEvent[]): Map<string, number> {
  const amounts = new Map<string, number[]>();
  const quick = new Set<string>();
  for (const day of buildDays(events).values()) {
    for (const e of day.entries) {
      if (isQuickAdd(e.food)) quick.add(key(e.food));
      const list = amounts.get(key(e.food)) ?? [];
      list.push(e.grams);
      amounts.set(key(e.food), list);
    }
  }
  const out = new Map<string, number>();
  for (const [k, list] of amounts) {
    if (list.length < 2) continue;
    const s = [...list].sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    // Averaging two quick adds would invent a meal: keep a real one.
    out.set(k, s.length % 2 || quick.has(k) ? (s[m] as number) : Math.round(((s[m - 1] as number) + (s[m] as number)) / 2));
  }
  return out;
}

export interface UsualFood {
  food: LoggedFood;
  grams: number;
  count: number;
}

/**
 * Foods I most often log at a meal over the last `days` days, weighted towards recent ones
 * (each entry counts 0.5^(age / 14 days)).
 */
export function usualFoods(events: MizanEvent[], meal: Meal, today: string, days = 60, limit = 8): UsualFood[] {
  const cutoff = new Date(`${today}T12:00:00`).getTime() - days * 86_400_000;
  const scores = new Map<string, { food: LoggedFood; weight: number; count: number; grams: number[] }>();
  for (const day of buildDays(events).values()) {
    const t = new Date(`${day.date}T12:00:00`).getTime();
    if (t < cutoff) continue;
    const decay = 0.5 ** ((new Date(`${today}T12:00:00`).getTime() - t) / (14 * 86_400_000));
    for (const e of day.entries) {
      if (e.meal !== meal) continue;
      const s = scores.get(portionKey(e)) ?? { food: e.food, weight: 0, count: 0, grams: [] };
      s.weight += decay;
      s.count += 1;
      s.grams.push(e.grams);
      s.food = e.food;
      scores.set(portionKey(e), s);
    }
  }
  return [...scores.values()]
    .filter((s) => s.count >= 2)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, limit)
    .map((s) => ({ food: s.food, count: s.count, grams: [...s.grams].sort((a, b) => a - b)[Math.floor(s.grams.length / 2)] as number }));
}

export interface Favourite {
  food: LoggedFood;
  grams: number;
}

/** Starred foods, latest state per food, most recently starred first. */
export function currentFavourites(events: MizanEvent[]): Favourite[] {
  const state = new Map<string, { at: string; fav: Favourite | null }>();
  for (const e of [...events].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))) {
    if (e.type !== 'favourite') continue;
    const { food, grams, on } = e.payload;
    state.set(key(food), { at: e.occurredAt, fav: on ? { food, grams } : null });
  }
  return [...state.values()]
    .filter((s): s is { at: string; fav: Favourite } => s.fav !== null)
    .sort((a, b) => b.at.localeCompare(a.at))
    .map((s) => s.fav);
}

export const foodKey = key;
