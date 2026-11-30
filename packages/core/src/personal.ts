import type { LoggedFood, Meal, MizanEvent } from './events';
import { buildDays } from './nutrition';

/**
 * Convenience learned from my own log. It only changes defaults and ordering, never the
 * health ranking (see docs/DATA-QUALITY.md, bias from my own history).
 */

const key = (food: LoggedFood) => food.code ?? `custom:${food.name}`;

/** Median amount I log for each food, once I've logged it at least twice. */
export function learnedPortions(events: MizanEvent[]): Map<string, number> {
  const amounts = new Map<string, number[]>();
  for (const day of buildDays(events).values()) {
    for (const e of day.entries) {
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
    out.set(k, s.length % 2 ? (s[m] as number) : Math.round(((s[m - 1] as number) + (s[m] as number)) / 2));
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
      const s = scores.get(key(e.food)) ?? { food: e.food, weight: 0, count: 0, grams: [] };
      s.weight += decay;
      s.count += 1;
      s.grams.push(e.grams);
      s.food = e.food;
      scores.set(key(e.food), s);
    }
  }
  return [...scores.values()]
    .filter((s) => s.count >= 2)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, limit)
    .map((s) => ({ food: s.food, count: s.count, grams: [...s.grams].sort((a, b) => a - b)[Math.floor(s.grams.length / 2)] as number }));
}
