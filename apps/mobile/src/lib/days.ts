import { addDays } from '@mizan/core';

import { locale, t } from './i18n';

/** A day as it reads in a sentence: "today", "yesterday", "Tuesday", "3 Mar". */
export function dayName(date: string, today: string): string {
  if (date === today) return t('today');
  if (date === addDays(today, -1)) return t('yesterday');
  const day = new Date(`${date}T12:00:00`);
  for (let i = 2; i < 7; i++) if (date === addDays(today, -i)) return day.toLocaleDateString(locale(), { weekday: 'long' });
  return t('{date}', { date: day.toLocaleDateString(locale(), { day: 'numeric', month: 'short' }) });
}
