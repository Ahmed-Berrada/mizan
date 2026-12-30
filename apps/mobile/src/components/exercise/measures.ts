import { REST_SECONDS } from '@mizan/core';
import type { CurveMeasure, CurvePeriod } from '@mizan/core';

import { locale, msg, t, tn } from '@/lib/i18n';

export const MEASURE_NAME: Record<CurveMeasure, string> = {
  weight: msg('Heaviest weight'),
  e1rm: msg('Estimated 1RM'),
  setVolume: msg('Best set volume'),
  volume: msg('Session volume'),
  maxReps: msg('Most reps in a set'),
  reps: msg('Total reps'),
};

export const PERIOD_NAME: Record<CurvePeriod, string> = { '1w': msg('1 wk'), '1m': msg('1 mo'), '3m': msg('3 mo'), '1y': msg('1 yr'), all: msg('All') };

export const amount = (value: number): string => value.toLocaleString(locale(), { maximumFractionDigits: 2 });

export const isReps = (measure: CurveMeasure): boolean => measure === 'maxReps' || measure === 'reps';

/** A value with its unit. */
export const measured = (measure: CurveMeasure, value: number): string =>
  isReps(measure) ? tn(value, '{n} rep', '{n} reps', { n: amount(value) }) : t('{kg} kg', { kg: amount(value) });

/** A day, with its year when it isn't this one. */
export function dayText(date: string): string {
  const day = new Date(`${date}T12:00:00`);
  return day.toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: day.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}

/** How long a session takes: 45 s of work a set, then its rest, rounded to 5 minutes. */
export function aboutMinutes(exercises: readonly { sets: number; restSeconds?: number }[]): number {
  const seconds = exercises.reduce((sum, x) => sum + x.sets * (45 + (x.restSeconds ?? REST_SECONDS)), 0);
  return Math.max(5, Math.round(seconds / 300) * 5);
}
