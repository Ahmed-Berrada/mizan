import { msg } from '../i18n';
import { sleepMinutes } from '@mizan/core';
import {
  isHealthDataAvailable,
  queryCategorySamples,
  queryQuantitySamples,
  requestAuthorization,
  saveQuantitySample,
} from '@kingstinct/react-native-healthkit';

import { dayBounds, MIZAN_APP_ID, nightBounds, type HealthBridge } from './types';

// HKCategoryValueSleepAnalysis: 0 inBed, 1 asleepUnspecified, 2 awake, 3 core, 4 deep, 5 REM.
const ASLEEP = new Set([1, 3, 4, 5]);

const sum = (xs: readonly { quantity: number }[]) => (xs.length ? xs.reduce((a, s) => a + s.quantity, 0) : null);

export const health: HealthBridge = {
  source: 'apple_health',
  name: msg('Apple Health'),
  available: async () => isHealthDataAvailable(),
  requestAccess: async () => {
    await requestAuthorization({
      toRead: [
        'HKQuantityTypeIdentifierBodyMass',
        'HKQuantityTypeIdentifierStepCount',
        'HKQuantityTypeIdentifierActiveEnergyBurned',
        'HKCategoryTypeIdentifierSleepAnalysis',
      ],
      toShare: [
        'HKQuantityTypeIdentifierBodyMass',
        'HKQuantityTypeIdentifierDietaryEnergyConsumed',
        'HKQuantityTypeIdentifierDietaryProtein',
        'HKQuantityTypeIdentifierDietaryCarbohydrates',
        'HKQuantityTypeIdentifierDietaryFatTotal',
      ],
    });
    return true;
  },
  readWeights: async (from, to) => {
    const samples = await queryQuantitySamples('HKQuantityTypeIdentifierBodyMass', {
      limit: 0,
      unit: 'kg',
      filter: { date: { startDate: from, endDate: to } },
    });
    return samples.map((s) => ({
      id: s.uuid,
      at: new Date(s.startDate),
      kg: Math.round(s.quantity * 10) / 10,
      fromMizan: s.sourceRevision?.source?.bundleIdentifier === MIZAN_APP_ID,
    }));
  },
  readDaily: async (dates) => {
    const out = [];
    for (const date of dates) {
      const { start, end } = dayBounds(date);
      const night = nightBounds(date);
      const [steps, energy, sleep] = await Promise.all([
        queryQuantitySamples('HKQuantityTypeIdentifierStepCount', { limit: 0, unit: 'count', filter: { date: { startDate: start, endDate: end } } }),
        queryQuantitySamples('HKQuantityTypeIdentifierActiveEnergyBurned', { limit: 0, unit: 'kcal', filter: { date: { startDate: start, endDate: end } } }),
        queryCategorySamples('HKCategoryTypeIdentifierSleepAnalysis', { limit: 0, filter: { date: { startDate: night.start, endDate: night.end } } }),
      ]);
      const asleep = sleep.filter((s) => ASLEEP.has(Number(s.value))).map((s) => ({ start: new Date(s.startDate), end: new Date(s.endDate) }));
      const stepTotal = sum(steps);
      const kcal = sum(energy);
      out.push({
        date,
        steps: stepTotal === null ? null : Math.round(stepTotal),
        activeKcal: kcal === null ? null : Math.round(kcal),
        sleepMinutes: asleep.length ? sleepMinutes(asleep) : null,
      });
    }
    return out;
  },
  writeWeight: async (kg, at) => {
    await saveQuantitySample('HKQuantityTypeIdentifierBodyMass', 'kg', kg, at, at);
  },
  writeMeal: async (totals, _name, _meal, at) => {
    await saveQuantitySample('HKQuantityTypeIdentifierDietaryEnergyConsumed', 'kcal', totals.kcal, at, at);
    await saveQuantitySample('HKQuantityTypeIdentifierDietaryProtein', 'g', totals.protein, at, at);
    await saveQuantitySample('HKQuantityTypeIdentifierDietaryCarbohydrates', 'g', totals.carbs, at, at);
    await saveQuantitySample('HKQuantityTypeIdentifierDietaryFatTotal', 'g', totals.fat, at, at);
  },
};
