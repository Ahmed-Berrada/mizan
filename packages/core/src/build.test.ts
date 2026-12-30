import { describe, expect, it } from 'vitest';

import { measuresOn, widthFor } from './build';
import type { MizanEvent } from './events';

const at = (weightKg: number | null, heightCm: number | null = 180) => widthFor({ heightCm, weightKg, waistCm: null });

describe('widthFor', () => {
  it('is the reference until height and weight are known', () => expect([at(null), at(75, null), at(81)]).toEqual([1, 1, 1]));

  it('grows with every kilo in the usual range', () => {
    for (let kg = 60; kg <= 110; kg++) expect(at(kg)).toBeGreaterThan(at(kg - 1));
  });

  it('stays drawable far outside the range', () => expect([at(35), at(250)]).toEqual([0.84, 1.2]));
});

it('takes the measures of a day', () => {
  const event = (day: string, type: string, payload: object) => ({ id: day + type, occurredAt: `2026-0${day}T12:00:00.000Z`, type, payload }) as MizanEvent;
  const events = [
    event('1-01', 'profile', { sex: 'male', birthYear: 1990, heightCm: 180, activity: 1.5 }),
    event('1-02', 'weight', { kg: 70 }),
    event('2-10', 'waist', { cm: 80 }),
    event('3-01', 'waist', { cm: 82 }),
    event('3-02', 'weight', { kg: 74 }),
  ];
  expect(measuresOn(events, '2026-01-15')).toEqual({ heightCm: 180, weightKg: 70, waistCm: null });
  expect(measuresOn(events, '2026-03-05')).toEqual({ heightCm: 180, weightKg: 74, waistCm: 82 * Math.sqrt(74 / 70) });
  expect(measuresOn(events, '2025-12-01').weightKg).toBeNull();
  expect(measuresOn([], '2026-03-05')).toEqual({ heightCm: null, weightKg: null, waistCm: null });
});

it('skips a weigh-in typed wrong, for the weight and for the waist of that day', () => {
  const event = (day: string, type: string, payload: object) => ({ id: day + type, occurredAt: `2026-01-${day}T12:00:00.000Z`, type, payload }) as MizanEvent;
  const events = [
    event('01', 'profile', { sex: 'male', birthYear: 1990, heightCm: 180, activity: 1.5 }),
    ...['02', '03', '04', '05'].map((day) => event(day, 'weight', { kg: 75 })),
    event('06', 'weight', { kg: 57 }),
    event('06', 'waist', { cm: 82 }),
    event('07', 'weight', { kg: 75 }),
  ];
  expect(measuresOn(events, '2026-01-06')).toEqual({ heightCm: 180, weightKg: 75, waistCm: 82 });
  expect(measuresOn(events, '2026-01-07')).toEqual({ heightCm: 180, weightKg: 75, waistCm: 82 });
});
