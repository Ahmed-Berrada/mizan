import type { LoggedFood, Meal, MizanEvent } from './events';

/** Food log maths: entries → days → totals. Pure; works on the phone and on the server. */

export interface Totals {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
}

export interface Entry {
  entryId: string;
  date: string;
  meal: Meal;
  grams: number;
  food: LoggedFood;
  /** Latest edit. */
  loggedAt: string;
  /** First time this entry was logged: when I ate, as far as the log knows. */
  firstLoggedAt: string;
}

export interface Targets {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

export type DayStatus = 'complete' | 'incomplete';

export interface Day {
  date: string;
  entries: Entry[];
  totals: Totals;
  /** Explicit status from a day_status event, if any. */
  explicitStatus: DayStatus | null;
  /** The day was explicitly marked as a fast: an empty day then really means 0 kcal. */
  fasted?: boolean;
}

const ZERO: Totals = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
const round1 = (v: number) => Math.round(v * 10) / 10;

export function entryTotals(entry: Pick<Entry, 'grams' | 'food'>): Totals {
  const f = entry.grams / 100;
  const n = entry.food.per100g;
  return {
    kcal: round1(n.kcal * f),
    protein: round1((n.protein ?? 0) * f),
    carbs: round1((n.carbs ?? 0) * f),
    fat: round1((n.fat ?? 0) * f),
    fiber: round1((n.fiber ?? 0) * f),
  };
}

export function sumTotals(list: Totals[]): Totals {
  const t = list.reduce(
    (acc, x) => ({
      kcal: acc.kcal + x.kcal,
      protein: acc.protein + x.protein,
      carbs: acc.carbs + x.carbs,
      fat: acc.fat + x.fat,
      fiber: acc.fiber + x.fiber,
    }),
    ZERO,
  );
  return { kcal: Math.round(t.kcal), protein: round1(t.protein), carbs: round1(t.carbs), fat: round1(t.fat), fiber: round1(t.fiber) };
}

/** Replay events into days. Edits (same entryId) keep the latest; deletes remove. */
export function buildDays(events: MizanEvent[]): Map<string, Day> {
  const sorted = [...events].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  const entries = new Map<string, Entry>();
  const statuses = new Map<string, { status: DayStatus; fasted: boolean }>();
  for (const e of sorted) {
    if (e.type === 'food_entry') {
      const firstLoggedAt = entries.get(e.payload.entryId)?.firstLoggedAt ?? e.occurredAt;
      entries.set(e.payload.entryId, { ...e.payload, loggedAt: e.occurredAt, firstLoggedAt });
    } else if (e.type === 'food_entry_delete') entries.delete(e.payload.entryId);
    else if (e.type === 'day_status') statuses.set(e.payload.date, { status: e.payload.status, fasted: e.payload.fasted ?? false });
  }
  const days = new Map<string, Day>();
  for (const entry of entries.values()) {
    const day = days.get(entry.date) ?? { date: entry.date, entries: [], totals: ZERO, explicitStatus: null };
    day.entries.push(entry);
    days.set(entry.date, day);
  }
  for (const date of statuses.keys()) {
    if (!days.has(date)) days.set(date, { date, entries: [], totals: ZERO, explicitStatus: null });
  }
  for (const day of days.values()) {
    day.entries.sort((a, b) => a.loggedAt.localeCompare(b.loggedAt));
    day.totals = sumTotals(day.entries.map(entryTotals));
    const marked = statuses.get(day.date);
    day.explicitStatus = marked?.status ?? null;
    day.fasted = marked?.fasted ?? false;
  }
  return days;
}

/** Latest targets set, or null. */
export function currentTargets(events: MizanEvent[]): (Targets & { setAt: string }) | null {
  let latest: (Targets & { setAt: string }) | null = null;
  for (const e of events) {
    if (e.type !== 'targets') continue;
    if (!latest || e.occurredAt > latest.setAt) {
      const { kcal, protein, carbs, fat } = e.payload;
      latest = { kcal, protein, carbs, fat, setAt: e.occurredAt };
    }
  }
  return latest;
}

/** Targets in force at the end of a local day; before the first ones were set, the first ones. */
export function targetsAsOf(events: MizanEvent[], date: string): Targets | null {
  const list = events
    .flatMap((e) => (e.type === 'targets' ? [{ at: Date.parse(e.occurredAt), payload: e.payload }] : []))
    .sort((a, b) => a.at - b.at);
  const found = list.findLast((t) => localDate(new Date(t.at)) <= date) ?? list[0];
  if (!found) return null;
  const { kcal, protein, carbs, fat } = found.payload;
  return { kcal, protein, carbs, fat };
}

/**
 * Was the day fully logged? Explicit status wins, except that an empty day marked complete
 * stays incomplete unless it was a fast. Otherwise a day is incomplete when it has fewer than
 * 2 entries, or less than half the expected intake (or under 800 kcal when nothing is expected
 * yet). Screens should use `dayStatusFor`, which picks the expected intake the same way everywhere.
 */
export function dayCompleteness(day: Day, expectedKcal: number | null): DayStatus {
  if (day.explicitStatus === 'complete' && day.entries.length === 0) return day.fasted ? 'complete' : 'incomplete';
  // Food logged after declaring a fast: the declaration no longer holds, judge the entries.
  const brokenFast = day.explicitStatus === 'complete' && day.fasted && day.entries.length > 0;
  if (day.explicitStatus && !brokenFast) return day.explicitStatus;
  if (day.entries.length < 2) return 'incomplete';
  const floor = expectedKcal ? expectedKcal * 0.5 : 800;
  return day.totals.kcal < floor ? 'incomplete' : 'complete';
}

/** Snack before 4:00 (a late night), breakfast before 10:30, lunch until 15:00, snack until 18:00, dinner after. */
export function mealForTime(date: Date): Meal {
  const minutes = date.getHours() * 60 + date.getMinutes();
  if (minutes < 4 * 60) return 'snack';
  if (minutes < 10 * 60 + 30) return 'breakfast';
  if (minutes < 15 * 60) return 'lunch';
  if (minutes < 18 * 60) return 'snack';
  return 'dinner';
}

/** Local calendar date (YYYY-MM-DD) of a moment, in the device's time zone. */
export function localDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + n);
  return localDate(d);
}

export interface PastMeal {
  date: string;
  entries: Entry[];
  kcal: number;
}

/** What I ate at this meal the last day it was logged before `before`, or null. */
export function lastMeal(days: Map<string, Day>, meal: Meal, before: string): PastMeal | null {
  let found: Day | null = null;
  for (const day of days.values()) {
    if (day.date < before && (!found || day.date > found.date) && day.entries.some((e) => e.meal === meal)) found = day;
  }
  if (!found) return null;
  const entries = found.entries.filter((e) => e.meal === meal);
  return { date: found.date, entries, kcal: sumTotals(entries.map(entryTotals)).kcal };
}

/**
 * New journal entries repeating some existing ones on another day, in the same meal unless one is
 * given. Each has its own entryId, so editing or deleting a copy never touches the original; the
 * nutrient snapshot is carried over as it was logged.
 */
export function copyEntries(
  entries: Pick<Entry, 'meal' | 'grams' | 'food'>[],
  to: { date: string; meal?: Meal },
  newId: () => string,
): { entryId: string; date: string; meal: Meal; grams: number; food: LoggedFood }[] {
  return entries.map((e) => ({ entryId: newId(), date: to.date, meal: to.meal ?? e.meal, grams: e.grams, food: { ...e.food, per100g: { ...e.food.per100g } } }));
}
