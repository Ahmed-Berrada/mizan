import { sleepMinutes } from '@mizan/core';
import { getSdkStatus, initialize, insertRecords, readRecords, requestPermission, SdkAvailabilityStatus } from 'react-native-health-connect';

import { dayBounds, MIZAN_APP_ID, nightBounds, type HealthBridge } from './types';

// Health Connect MealType: 1 breakfast, 2 lunch, 3 dinner, 4 snack.
const MEAL_TYPE = { breakfast: 1, lunch: 2, dinner: 3, snack: 4 } as const;

const between = (start: Date, end: Date) => ({
  timeRangeFilter: { operator: 'between' as const, startTime: start.toISOString(), endTime: end.toISOString() },
});

let ready: Promise<boolean> | null = null;
const init = () => (ready ??= initialize());

export const health: HealthBridge = {
  source: 'health_connect',
  name: 'Health Connect',
  available: async () => (await getSdkStatus()) === SdkAvailabilityStatus.SDK_AVAILABLE && init(),
  requestAccess: async () => {
    if (!(await init())) return false;
    const granted = await requestPermission([
      { accessType: 'read', recordType: 'Weight' },
      { accessType: 'read', recordType: 'Steps' },
      { accessType: 'read', recordType: 'ActiveCaloriesBurned' },
      { accessType: 'read', recordType: 'SleepSession' },
      { accessType: 'write', recordType: 'Weight' },
      { accessType: 'write', recordType: 'Nutrition' },
    ]);
    return granted.length > 0;
  },
  readWeights: async (from, to) => {
    await init();
    const { records } = await readRecords('Weight', between(from, to));
    return records.map((r) => ({
      id: r.metadata?.id ?? r.time,
      at: new Date(r.time),
      kg: Math.round(r.weight.inKilograms * 10) / 10,
      fromMizan: r.metadata?.dataOrigin === MIZAN_APP_ID,
    }));
  },
  readDaily: async (dates) => {
    await init();
    const out = [];
    for (const date of dates) {
      const { start, end } = dayBounds(date);
      const night = nightBounds(date);
      const [steps, energy, sleep] = await Promise.all([
        readRecords('Steps', between(start, end)),
        readRecords('ActiveCaloriesBurned', between(start, end)),
        readRecords('SleepSession', between(night.start, night.end)),
      ]);
      const stepTotal = steps.records.reduce((a, r) => a + r.count, 0);
      const kcal = energy.records.reduce((a, r) => a + r.energy.inKilocalories, 0);
      out.push({
        date,
        steps: steps.records.length ? Math.round(stepTotal) : null,
        activeKcal: energy.records.length ? Math.round(kcal) : null,
        sleepMinutes: sleep.records.length
          ? sleepMinutes(sleep.records.map((r) => ({ start: new Date(r.startTime), end: new Date(r.endTime) })))
          : null,
      });
    }
    return out;
  },
  writeWeight: async (kg, at) => {
    await init();
    await insertRecords([{ recordType: 'Weight', time: at.toISOString(), weight: { value: kg, unit: 'kilograms' } }]);
  },
  writeMeal: async (totals, name, meal, at) => {
    await init();
    const end = new Date(at.getTime() + 60_000);
    await insertRecords([
      {
        recordType: 'Nutrition',
        startTime: at.toISOString(),
        endTime: end.toISOString(),
        name,
        mealType: MEAL_TYPE[meal],
        energy: { value: totals.kcal, unit: 'kilocalories' },
        protein: { value: totals.protein, unit: 'grams' },
        totalCarbohydrate: { value: totals.carbs, unit: 'grams' },
        totalFat: { value: totals.fat, unit: 'grams' },
      },
    ]);
  },
};
