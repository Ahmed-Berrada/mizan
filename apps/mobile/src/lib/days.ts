import { addDays } from '@mizan/core';

/** A day as it reads in a sentence: "today", "yesterday", "Tuesday", "3 Mar". */
export function dayName(date: string, today: string): string {
  if (date === today) return 'today';
  if (date === addDays(today, -1)) return 'yesterday';
  const day = new Date(`${date}T12:00:00`);
  for (let i = 2; i < 7; i++) if (date === addDays(today, -i)) return day.toLocaleDateString('en-GB', { weekday: 'long' });
  return day.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
