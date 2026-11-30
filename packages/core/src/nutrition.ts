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
  loggedAt: string;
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
  const statuses = new Map<string, DayStatus>();
  for (const e of sorted) {
    if (e.type === 'food_entry') entries.set(e.payload.entryId, { ...e.payload, loggedAt: e.occurredAt });
    else if (e.type === 'food_entry_delete') entries.delete(e.payload.entryId);
    else if (e.type === 'day_status') statuses.set(e.payload.date, e.payload.status);
  }
  const days = new Map<string, Day>();
  for (const entry of entries.values()) {
    const day = days.get(entry.date) ?? { date: entry.date, entries: [], totals: ZERO, explicitStatus: null };
    day.entries.push(entry);
    days.set(entry.date, day);
  }
  for (const [date, status] of statuses) {
    if (!days.has(date)) days.set(date, { date, entries: [], totals: ZERO, explicitStatus: null });
  }
  for (const day of days.values()) {
    day.entries.sort((a, b) => a.loggedAt.localeCompare(b.loggedAt));
    day.totals = sumTotals(day.entries.map(entryTotals));
    day.explicitStatus = statuses.get(day.date) ?? null;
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

/**
 * Was the day fully logged? Explicit status wins. Otherwise a day is incomplete when it has
 * fewer than 2 entries, or less than half the expected intake (or under 800 kcal when no
 * estimate exists yet). Incomplete days are left out of the expenditure estimate.
 */
export function dayCompleteness(day: Day, expectedKcal: number | null): DayStatus {
  if (day.explicitStatus) return day.explicitStatus;
  if (day.entries.length < 2) return 'incomplete';
  const floor = expectedKcal ? expectedKcal * 0.5 : 800;
  return day.totals.kcal < floor ? 'incomplete' : 'complete';
}

/** Breakfast before 10:30, lunch until 15:00, snack until 18:00, dinner after. */
export function mealForTime(date: Date): Meal {
  const minutes = date.getHours() * 60 + date.getMinutes();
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
