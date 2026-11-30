import type { HealthBridge } from './types';

/** Fallback for platforms without a health store (web, tests). */
export const health: HealthBridge = {
  source: null,
  name: 'Health',
  available: async () => false,
  requestAccess: async () => false,
  readWeights: async () => [],
  readDaily: async () => [],
  writeWeight: async () => undefined,
  writeMeal: async () => undefined,
};
