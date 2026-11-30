import type { Meal, Totals } from '@mizan/core';

export interface HealthWeight {
  /** Stable id from the health store, used to make imports idempotent. */
  id: string;
  at: Date;
  kg: number;
  /** Written by Mizan itself: skipped on import so weigh-ins aren't doubled. */
  fromMizan: boolean;
}

export const MIZAN_APP_ID = 'com.ahmedberrada.mizan';

export interface HealthDaily {
  date: string;
  steps: number | null;
  activeKcal: number | null;
  sleepMinutes: number | null;
}

/** One API over Apple Health (iOS) and Health Connect (Android). */
export interface HealthBridge {
  source: 'apple_health' | 'health_connect' | null;
  /** Human name for the UI. */
  name: string;
  available(): Promise<boolean>;
  /** Ask for read (weight, steps, active energy, sleep) and write (weight, nutrition) access. */
  requestAccess(): Promise<boolean>;
  readWeights(from: Date, to: Date): Promise<HealthWeight[]>;
  readDaily(dates: string[]): Promise<HealthDaily[]>;
  writeWeight(kg: number, at: Date): Promise<void>;
  writeMeal(totals: Totals, name: string, meal: Meal, at: Date): Promise<void>;
}

export const dayBounds = (date: string): { start: Date; end: Date } => {
  const start = new Date(`${date}T00:00:00`);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { start, end };
};

/** Sleep for a date = the night ending that morning: 18:00 the day before → 12:00 that day. */
export const nightBounds = (date: string): { start: Date; end: Date } => {
  const end = new Date(`${date}T12:00:00`);
  const start = new Date(end.getTime() - 18 * 3_600_000);
  return { start, end };
};
