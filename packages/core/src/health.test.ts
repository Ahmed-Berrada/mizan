import { describe, expect, it } from 'vitest';

import type { MizanEvent } from './events';
import { healthDays, healthSummary, sleepMinutes } from './health';

let n = 0;
const day = (date: string, at: string, steps: number, sleep: number | null): MizanEvent => ({
  id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  occurredAt: at,
  type: 'health_day',
  payload: { date, source: 'health_connect', steps, activeKcal: 300, sleepMinutes: sleep },
});

describe('health', () => {
  it('keeps the latest import per day and summarises', () => {
    const events = [
      day('2026-11-28', '2026-11-28T12:00:00Z', 3000, 420),
      day('2026-11-28', '2026-11-28T23:00:00Z', 9000, 420),
      day('2026-11-29', '2026-11-29T23:00:00Z', 7000, 330),
    ];
    expect(healthDays(events).get('2026-11-28')?.steps).toBe(9000);
    expect(healthSummary(events, '2026-11-30', 7)).toEqual({ days: 7, averageSleepHours: 6.3, shortSleepNights: 1, averageSteps: 8000 });
  });

  it('merges overlapping sleep segments', () => {
    const t = (h: number, m = 0) => new Date(Date.UTC(2026, 10, 29, h, m));
    expect(sleepMinutes([{ start: t(0), end: t(3) }, { start: t(2), end: t(5) }, { start: t(6), end: t(7, 30) }])).toBe(390);
  });
});
