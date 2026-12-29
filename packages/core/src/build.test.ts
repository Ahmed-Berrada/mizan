import { describe, expect, it } from 'vitest';

import { buildFor, buildWords, measuresOn } from './build';
import type { MizanEvent } from './events';

const at = (weightKg: number | null, waistCm: number | null = null, heightCm: number | null = 180) => buildFor({ heightCm, weightKg, waistCm });

describe('buildFor', () => {
  it('shows an average man until height and weight are known', () => {
    expect(at(null)).toEqual({ id: 'lean2', stretch: 1, mine: false });
    expect(at(75, null, null).mine).toBe(false);
  });

  it('puts weight on as muscle when the waist is unknown', () => {
    expect([58, 65, 71, 78, 86, 94, 104].map((kg) => at(kg).id)).toEqual(['lean0', 'lean1', 'lean2', 'lean3', 'lean4', 'lean5', 'lean6']);
  });

  it('takes the softer body when the waist is large for the weight', () => {
    expect(at(81, 80).id).toBe('lean3');
    expect(at(81, 96).id).toBe('soft1');
    expect(at(104, 115).id).toBe('soft3');
    // A muscular man of the same weight keeps his shape.
    expect(at(104, 97).id).toBe('lean6');
  });

  it('never makes a thin man soft', () => expect(at(60, 90).id).toMatch(/^lean/));

  it('grows with every kilo, with no jump back at a change of drawing', () => {
    const bmi = { lean0: 18, lean1: 20, lean2: 22, lean3: 24, lean4: 26.5, lean5: 29, lean6: 32 } as Record<string, number>;
    let last = 0;
    for (let kg = 56; kg <= 110; kg++) {
      const b = at(kg);
      const width = b.stretch * Math.sqrt(bmi[b.id] ?? 0);
      expect(width).toBeGreaterThan(last);
      expect(Math.abs(b.stretch - 1)).toBeLessThan(0.04);
      last = width;
    }
  });

  it('stays drawable far outside the range', () => {
    expect(at(35).id).toBe('lean0');
    expect(at(200)).toMatchObject({ id: 'lean6', stretch: 1.031 });
    expect(at(35).stretch).toBeGreaterThan(0.95);
  });
});

it('says the build in words', () => {
  expect([at(null), at(60), at(75), at(100), at(95, 110)].map(buildWords)).toEqual([
    'average build',
    'slim build',
    'athletic build',
    'muscular build',
    'softer build, with a belly',
  ]);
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
