import type { NumberRules } from './number';

/** Field bounds, mirroring the event schemas in packages/core/src/events.ts. */
export const LIMITS = {
  weighIn: { min: 20, max: 400 },
  waist: { min: 40, max: 200 },
  grams: { positive: true, max: 5000 },
  targetKcal: { integer: true, min: 800, max: 6000 },
  targetProtein: { integer: true, min: 0, max: 500 },
  targetCarbs: { integer: true, min: 0, max: 1000 },
  targetFat: { integer: true, min: 0, max: 400 },
  quickKcal: { positive: true, max: 5000 },
  quickMacro: { min: 0, max: 500, optional: true },
  servings: { integer: true, min: 1, max: 50 },
  cookedWeight: { positive: true, max: 20_000, optional: true },
  routineSets: { integer: true, min: 1, max: 10 },
  routineReps: { integer: true, min: 1, max: 100 },
  restSeconds: { integer: true, min: 0, max: 900, optional: true },
  setKg: { min: 0, max: 1000 },
  setReps: { integer: true, min: 1, max: 200 },
  setRir: { integer: true, min: 0, max: 10, optional: true },
  heightCm: { min: 100, max: 250 },
  labelKcal: { min: 0, max: 1000, optional: true },
  labelGrams: { min: 0, max: 100, optional: true },
} satisfies Record<string, NumberRules>;

export const birthYearRules = (currentYear: number): NumberRules => ({ integer: true, min: 1900, max: currentYear - 10 });
