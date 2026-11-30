import type { MizanEvent } from './events';
import { addDays, buildDays, dayCompleteness, entryTotals, type Targets, type Totals } from './nutrition';
import type { Product } from './product';

/** Eating habits from my own log over a window, with how much of the data each figure rests on. */
export interface Habits {
  days: number;
  loggedDays: number;
  /** Share of calories from ultra-processed (NOVA 4) foods, among foods with a known NOVA group. */
  ultraProcessedShare: number | null;
  novaCoverage: number;
  /** Calorie-weighted average health score of what I ate (foods with a score). */
  averageScore: number | null;
  scoreCoverage: number;
  averageProteinPerMeal: number | null;
  /** Share of meals with at least 25 g of protein. */
  proteinMealsShare: number | null;
  /** Share of calories logged after 21:00. */
  lateShare: number | null;
  /** Share of days logged completely, weekdays vs weekends: a gap means weekends skew estimates. */
  completeness: { weekdays: number | null; weekends: number | null };
}

const ratio = (num: number, den: number) => (den > 0 ? Math.round((num / den) * 100) / 100 : null);

export function computeHabits(events: MizanEvent[], today: string, days = 28, expectedKcal: number | null = null): Habits {
  const from = addDays(today, -days);
  const to = addDays(today, -1);
  const all = buildDays(events);
  let kcalNova = 0;
  let kcalNova4 = 0;
  let kcalScored = 0;
  let scoreSum = 0;
  let kcalTotal = 0;
  let kcalLate = 0;
  let loggedDays = 0;
  const meals: number[] = [];
  const complete = { weekdays: [0, 0], weekends: [0, 0] };

  for (let d = from; d <= to; d = addDays(d, 1)) {
    const weekend = [0, 6].includes(new Date(`${d}T12:00:00`).getDay());
    const bucket = weekend ? complete.weekends : complete.weekdays;
    bucket[1] = (bucket[1] ?? 0) + 1;
    const day = all.get(d);
    if (!day || day.entries.length === 0) continue;
    loggedDays += 1;
    if (dayCompleteness(day, expectedKcal) === 'complete') bucket[0] = (bucket[0] ?? 0) + 1;
    const perMeal = new Map<string, number>();
    for (const e of day.entries) {
      const t = entryTotals(e);
      kcalTotal += t.kcal;
      if (new Date(e.loggedAt).getHours() >= 21) kcalLate += t.kcal;
      if (e.food.nova !== null) {
        kcalNova += t.kcal;
        if (e.food.nova === 4) kcalNova4 += t.kcal;
      }
      if (e.food.score !== null) {
        kcalScored += t.kcal;
        scoreSum += e.food.score * t.kcal;
      }
      perMeal.set(e.meal, (perMeal.get(e.meal) ?? 0) + t.protein);
    }
    meals.push(...perMeal.values());
  }

  return {
    days,
    loggedDays,
    ultraProcessedShare: ratio(kcalNova4, kcalNova),
    novaCoverage: ratio(kcalNova, kcalTotal) ?? 0,
    averageScore: kcalScored > 0 ? Math.round(scoreSum / kcalScored) : null,
    scoreCoverage: ratio(kcalScored, kcalTotal) ?? 0,
    averageProteinPerMeal: meals.length ? Math.round(meals.reduce((a, b) => a + b, 0) / meals.length) : null,
    proteinMealsShare: ratio(meals.filter((p) => p >= 25).length, meals.length),
    lateShare: ratio(kcalLate, kcalTotal),
    completeness: {
      weekdays: ratio(complete.weekdays[0] ?? 0, complete.weekdays[1] ?? 0),
      weekends: ratio(complete.weekends[0] ?? 0, complete.weekends[1] ?? 0),
    },
  };
}

export interface FitScore {
  score: number;
  reasons: string[];
}

/**
 * How well a portion fits what's left of today's targets (personal, unlike the health score).
 * Rewards protein density when protein is behind, and penalises a portion that would overshoot
 * the remaining calories.
 */
export function fitScore(product: Pick<Product, 'per100g'>, grams: number, eaten: Totals, targets: Targets): FitScore | null {
  const n = product.per100g;
  if (n.kcal === null || n.kcal <= 0) return null;
  const portion = { kcal: (n.kcal * grams) / 100, protein: ((n.protein ?? 0) * grams) / 100 };
  const left = { kcal: targets.kcal - eaten.kcal, protein: targets.protein - eaten.protein };
  const reasons: string[] = [];
  let score = 60;

  const proteinPer100kcal = ((n.protein ?? 0) / n.kcal) * 100;
  const neededPer100kcal = left.kcal > 0 ? (Math.max(left.protein, 0) / left.kcal) * 100 : 0;
  if (left.protein > 10) {
    if (proteinPer100kcal >= Math.max(neededPer100kcal, 5)) {
      score += 25;
      reasons.push(`helps with protein (${Math.round(portion.protein)} g, ${Math.round(left.protein)} g still to go)`);
    } else if (proteinPer100kcal < 2) {
      score -= 15;
      reasons.push(`little protein while ${Math.round(left.protein)} g are still to go`);
    }
  }
  if (left.kcal <= 0) {
    score -= 40;
    reasons.push('calories for today are already used up');
  } else if (portion.kcal > left.kcal) {
    score -= 30;
    reasons.push(`${Math.round(portion.kcal)} kcal is more than the ${Math.round(left.kcal)} kcal left`);
  } else if (portion.kcal > left.kcal * 0.6) {
    score -= 10;
    reasons.push(`uses most of the ${Math.round(left.kcal)} kcal left`);
  } else {
    score += 15;
    reasons.push(`fits in the ${Math.round(left.kcal)} kcal left`);
  }
  return { score: Math.max(0, Math.min(100, score)), reasons };
}
