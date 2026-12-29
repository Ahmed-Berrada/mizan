import { afterEach, describe, expect, it, vi } from 'vitest';

import { addDays } from './nutrition';
import { streakOf, weekOf } from './streak';

/** 2026-06-01 is a Monday. */
const MON = '2026-06-01';
const day = (n: number) => addDays(MON, n);
/** One letter a day from Monday: x logged, . missed. The last letter is today. */
const run = (pattern: string) => {
  const marks = pattern.replace(/ /g, '').split('');
  return streakOf(marks.flatMap((m, i) => (m === 'x' ? [day(i)] : [])), day(marks.length - 1));
};

describe('streakOf', () => {
  it('is empty without history', () => {
    expect(streakOf([], MON)).toEqual({ current: 0, best: 0 });
  });

  it('counts days in a row, today included', () => {
    expect(run('xxx')).toEqual({ current: 3, best: 3 });
  });

  it('does not break on a today not logged yet', () => {
    expect(run('xxx.')).toEqual({ current: 3, best: 3 });
  });

  it('forgives one missed day a week, without adding it', () => {
    expect(run('xx.xx')).toEqual({ current: 4, best: 4 });
  });

  it('breaks on the second miss of a week', () => {
    expect(run('xx.x.x')).toEqual({ current: 1, best: 3 });
    expect(run('xxx..')).toEqual({ current: 3, best: 3 });
    expect(run('xxx...')).toEqual({ current: 0, best: 3 });
  });

  it('gives a new allowance each Monday: Sunday and Monday can both be missed', () => {
    expect(run('xxxxxx. .xx')).toEqual({ current: 8, best: 8 });
  });

  it('keeps the week’s allowance spent after a break', () => {
    expect(run('x..x.x')).toEqual({ current: 1, best: 1 });
  });

  it('does not count misses before anything was logged', () => {
    expect(run('.x.x')).toEqual({ current: 2, best: 2 });
  });

  it('remembers the best run', () => {
    expect(run('xxxxx.. xx')).toEqual({ current: 2, best: 5 });
  });

  it('ignores days after today and repeated days', () => {
    expect(streakOf([MON, MON, day(5)], MON)).toEqual({ current: 1, best: 1 });
  });

  describe('across clock changes and time zones', () => {
    afterEach(() => vi.unstubAllEnvs());
    for (const zone of ['Europe/Paris', 'America/Santiago', 'Pacific/Apia', 'Asia/Tokyo']) {
      it(zone, () => {
        vi.stubEnv('TZ', zone);
        // Europe changes its clocks on 29 March and 25 October 2026.
        for (const start of ['2026-03-27', '2026-10-23', '2025-12-29']) {
          const days = Array.from({ length: 5 }, (_, i) => addDays(start, i));
          expect(streakOf(days, addDays(start, 4))).toEqual({ current: 5, best: 5 });
        }
      });
    }
  });
});

describe('weekOf', () => {
  it('starts on Monday, Sunday included', () => {
    const week = ['2026-06-01', '2026-06-02', '2026-06-03', '2026-06-04', '2026-06-05', '2026-06-06', '2026-06-07'];
    expect(weekOf('2026-06-01')).toEqual(week);
    expect(weekOf('2026-06-07')).toEqual(week);
    expect(weekOf('2027-01-01')[0]).toBe('2026-12-28');
  });
});
