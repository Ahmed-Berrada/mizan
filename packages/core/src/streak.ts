import { addDays } from './nutrition';

/** Days are local calendar dates (YYYY-MM-DD) throughout, so time zones never move one. */

const weekday = (date: string) => (new Date(`${date}T12:00:00`).getDay() + 6) % 7;

/** The seven days of the Monday to Sunday week holding `date`. */
export function weekOf(date: string): string[] {
  const monday = addDays(date, -weekday(date));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

export interface Streak {
  current: number;
  best: number;
}

/**
 * Days in a row with food logged. One missed day in each Monday to Sunday week neither breaks the
 * run nor adds to it; a second one breaks it. Today, not yet logged, is not a miss.
 */
export function streakOf(logged: Iterable<string>, today: string): Streak {
  const days = new Set([...logged].filter((d) => d <= today));
  let current = 0;
  let best = 0;
  let missedThisWeek = false;
  for (let d = [...days].sort()[0] ?? today; d <= today; d = addDays(d, 1)) {
    if (weekday(d) === 0) missedThisWeek = false;
    if (days.has(d)) best = Math.max(best, ++current);
    // A miss only counts against a run that exists.
    else if (d !== today && current) {
      if (missedThisWeek) current = 0;
      missedThisWeek = true;
    }
  }
  return { current, best };
}
