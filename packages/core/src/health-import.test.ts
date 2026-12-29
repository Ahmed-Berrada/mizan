import { describe, expect, it } from 'vitest';

import type { HealthDay } from './health';
import { mergeHealthDay, parseHealthDate, parseHealthNumber, measureWorkout, readHealthExport } from './health-import';

const zone = 'Europe/Paris';
const now = new Date('2026-12-28T07:30:00+01:00');
const read = (body: unknown, at = now) => readHealthExport(body, { now: at, zone });
const iso = (text: string, z = zone) => {
  const d = parseHealthDate(text, z);
  return d && new Date(d.ms).toISOString();
};

describe('parseHealthDate', () => {
  it.each([
    '2026-12-28T23:12:00+01:00',
    '2026-12-28T22:12:00Z',
    '2026-12-28 23:12:00 +0100',
    '28 déc. 2026 à 23:12',
    '28 décembre 2026 à 23:12:00',
    'mar. 28 déc. 2026 à 23:12',
    '28 Dec 2026 at 23:12',
    'Dec 28, 2026 at 11:12\u202fPM',
    'Monday, December 28, 2026 at 11:12 p.m.',
    '28/12/2026 23:12',
    '28/12/2026, 23 h 12',
    '12/28/2026, 11:12 PM',
    '28.12.26 23:12',
  ])('reads %s', (text) => expect(iso(text)).toBe('2026-12-28T22:12:00.000Z'));

  it('follows daylight saving in the zone, and midnight written as 12 AM', () => {
    expect(iso('14 juil. 2026 à 08:00')).toBe('2026-07-14T06:00:00.000Z');
    expect(iso('Jul 14, 2026 at 12:05 AM', 'America/New_York')).toBe('2026-07-14T04:05:00.000Z');
    expect(iso('3 mars 2026 à 07:00')).toBe('2026-03-03T06:00:00.000Z');
  });

  it('refuses what is not a date', () => {
    for (const text of ['', 'yesterday', '30 février 2026 à 10:00', '2026-13-01T10:00:00Z', '28 déc. 2026 à 25:00']) expect(iso(text)).toBeNull();
  });
});

describe('parseHealthNumber', () => {
  it('reads decimal commas, units and thousands', () => {
    expect(parseHealthNumber('58,5 bpm')).toEqual({ value: 58.5, unit: 'bpm' });
    expect(parseHealthNumber('72.45')?.value).toBe(72.45);
    expect(parseHealthNumber('7\u202f432 pas', true)?.value).toBe(7432);
    expect(parseHealthNumber('7,432 count', true)?.value).toBe(7432);
    expect(parseHealthNumber('12,5', true)?.value).toBe(12.5);
    expect(parseHealthNumber('1,234.5')?.value).toBe(1234.5);
    expect(parseHealthNumber('none')).toBeNull();
  });
});

describe('sleep', () => {
  /** The phone says "in bed" and a rough "asleep"; the watch gives overlapping-free stages. */
  const night = [
    '2026-12-27T22:50:00+01:00;2026-12-28T07:05:00+01:00;In Bed;iPhone',
    '2026-12-27T22:55:00+01:00;2026-12-28T07:00:00+01:00;Asleep;iPhone',
    '2026-12-27T23:10:00+01:00;2026-12-28T01:10:00+01:00;Core;Watch',
    '2026-12-28T01:10:00+01:00;2026-12-28T02:10:00+01:00;Deep;Watch',
    '2026-12-28T02:10:00+01:00;2026-12-28T02:40:00+01:00;Awake;Watch',
    '2026-12-28T02:40:00+01:00;2026-12-28T06:40:00+01:00;REM;Watch',
  ].join('\n');

  it('counts sleep stages only, once, under the day of waking', () => {
    expect(read({ sleep: night }).days).toEqual([
      { date: '2026-12-28', steps: null, sleepMinutes: 420, sleepStart: '2026-12-27T23:10:00+01:00', sleepEnd: '2026-12-28T06:40:00+01:00', restingHr: null },
    ]);
  });

  it('reads the same night in French, as a list, as dictionaries and as plain text', () => {
    const fr = [
      '27 déc. 2026 à 23:10;28 déc. 2026 à 01:10;Sommeil lent;Montre',
      '28 déc. 2026 à 01:10;28 déc. 2026 à 02:10;Profond;Montre',
      '28 déc. 2026 à 02:10;28 déc. 2026 à 02:40;Éveillé;Montre',
      '28 déc. 2026 à 02:40;28 déc. 2026 à 06:40;Paradoxal;Montre',
      '27 déc. 2026 à 22:50;28 déc. 2026 à 07:05;Au lit;iPhone',
    ];
    const expected = read({ sleep: night }).days;
    expect(read({ Sommeil: fr }).days).toEqual(expected);
    expect(read(fr.map((l) => `sommeil;${l}`).join('\n')).days).toEqual(expected);
    const dictionaries = fr.map((l) => {
      const [start, end, value, source] = l.split(';');
      return { Start: start, End: end, Value: value, Source: source };
    });
    expect(read({ sleep: dictionaries }).days).toEqual(expected);
    expect(read({ sleep: dictionaries.map((d) => JSON.stringify(d)).join('\n') }).days).toEqual(expected);
  });

  it('merges overlapping sources when nobody gives stages', () => {
    const body = { sleep: ['2026-12-27T23:00:00+01:00;2026-12-28T04:00:00+01:00;Asleep;A', '2026-12-28T03:00:00+01:00;2026-12-28T06:00:00+01:00;Asleep;B'] };
    expect(read(body).days[0]?.sleepMinutes).toBe(420);
  });

  it('leaves naps out, keeps a night cut in two', () => {
    const body = {
      sleep: [
        '2026-12-26T23:00:00+01:00;2026-12-27T02:00:00+01:00;Core;W',
        '2026-12-27T05:30:00+01:00;2026-12-27T08:30:00+01:00;Core;W',
        '2026-12-27T14:00:00+01:00;2026-12-27T15:00:00+01:00;Core;W',
      ],
    };
    expect(read(body).days[0]).toMatchObject({ date: '2026-12-27', sleepMinutes: 360, sleepStart: '2026-12-26T23:00:00+01:00', sleepEnd: '2026-12-27T08:30:00+01:00' });
  });

  it('a nap alone is not a night, a long sleep after a night shift is', () => {
    const nap = '2026-12-27T14:00:00+01:00;2026-12-27T14:40:00+01:00;Core;W';
    expect(read({ sleep: nap }).days).toEqual([]);
    expect(read({ sleep: nap, steps: '2026-12-27T10:00:00+01:00;;500;W' }).days).toMatchObject([{ steps: 500, sleepMinutes: null, sleepStart: null }]);
    expect(read({ sleep: '2026-12-27T11:30:00+01:00;2026-12-27T18:00:00+01:00;Core;W' }).days[0]?.sleepMinutes).toBe(390);
  });

  it('uses the clock of the place where I slept, and real time across a clock change', () => {
    const tokyo = { sleep: '2026-12-27T23:00:00+09:00;2026-12-28T06:00:00+09:00;Core;W' };
    expect(read(tokyo).days[0]).toMatchObject({ date: '2026-12-28', sleepMinutes: 420, sleepStart: '2026-12-27T23:00:00+09:00' });
    // Clocks go back at 3:00 on 25 October 2026: 23:00 → 7:00 lasts 9 hours.
    const autumn = { sleep: '24 oct. 2026 à 23:00;25 oct. 2026 à 07:00;Profond;W' };
    expect(read(autumn, new Date('2026-10-25T09:00:00+01:00')).days[0]?.sleepMinutes).toBe(540);
  });

  it('drops the oldest night, cut by "the last 7 days", and says what it could not read', () => {
    const r = read({ sleep: ['2026-12-21T07:30:00+01:00;2026-12-21T08:00:00+01:00;REM;W', '2026-12-27T23:00:00+01:00;2026-12-28T06:00:00+01:00;Ronflement;W', 'hello'] });
    expect(r.days).toEqual([]);
    expect(r.ignored).toEqual(['hello', '2026-12-27T23:00:00+01:00;2026-12-28T06:00:00+01:00;Ronflement;W']);
  });
});

describe('steps, heart and weight', () => {
  it('counts a walk recorded by the phone and the watch once', () => {
    const steps = [
      '2026-12-27T10:00:00+01:00;2026-12-27T10:20:00+01:00;2000;iPhone',
      '2026-12-27T10:01:00+01:00;2026-12-27T10:21:00+01:00;2100;Watch',
      // The watch was charging.
      '2026-12-27T18:00:00+01:00;2026-12-27T18:10:00+01:00;900;iPhone',
      // The same line twice.
      '2026-12-27T18:00:00+01:00;2026-12-27T18:10:00+01:00;900;iPhone',
    ];
    expect(read({ steps }).days).toEqual([{ date: '2026-12-27', steps: 3000, sleepMinutes: null, sleepStart: null, sleepEnd: null, restingHr: null }]);
  });

  it('reads daily totals, takes the highest device, ignores empty days', () => {
    const steps = [
      '2026-12-27T00:00:00+01:00;2026-12-28T00:00:00+01:00;8 519;Watch',
      '2026-12-27T00:00:00+01:00;2026-12-28T00:00:00+01:00;5 080;iPhone',
      '2026-12-26T00:00:00+01:00;2026-12-27T00:00:00+01:00;0;Watch',
    ];
    expect(read({ steps }).days.map((d) => [d.date, d.steps])).toEqual([['2026-12-27', 8519]]);
  });

  it('keeps the last resting heart rate of the day and the first weigh-in, in kilos', () => {
    const r = read({
      restingHeartRate: ['27 déc. 2026 à 00:10;27 déc. 2026 à 09:00;58,5 bpm;W', '27 déc. 2026 à 12:00;;56 bpm;W', '27 déc. 2026 à 13:00;;900;W'],
      weight: ['2026-12-27T20:00:00+01:00;;72,9 kg;Scale', '2026-12-27T07:00:00+01:00;;160 lb;Scale'],
    });
    expect(r.days[0]).toMatchObject({ date: '2026-12-27', restingHr: 56 });
    expect(r.weights).toEqual([{ date: '2026-12-27', at: '2026-12-27T06:00:00.000Z', kg: 72.57, dayStart: Date.parse('2026-12-26T23:00:00Z') }]);
    expect(r.ignored).toHaveLength(1);
  });

  it('survives nonsense', () => {
    for (const body of [null, 3, 'x', [], {}, { sleep: null }, { sleep: { a: { b: 1 } } }, { steps: [[], [null], 4] }]) expect(read(body).days).toEqual([]);
  });
});

describe('mergeHealthDay', () => {
  const stored: HealthDay = { date: '2026-12-27', steps: 8000, activeKcal: 300, sleepMinutes: 420, restingHr: 55, sleepStart: 'a', sleepEnd: 'b' };
  const day = { date: '2026-12-27', steps: null, sleepMinutes: null, sleepStart: null, sleepEnd: null, restingHr: null };
  const at = { today: '2026-12-28', oldest: { steps: null, sleep: null } };

  it('stores nothing when nothing changed, and keeps what was not sent', () => {
    expect(mergeHealthDay(stored, { ...day, steps: 8000 }, at)).toBeNull();
    expect(mergeHealthDay(stored, { ...day, steps: 9000 }, at)).toEqual({ ...stored, steps: 9000 });
    expect(mergeHealthDay(null, { ...day, restingHr: 50 }, at)).toMatchObject({ restingHr: 50, steps: null });
  });

  it('accepts a lower corrected value, except on the oldest day, which may be cut', () => {
    expect(mergeHealthDay(stored, { ...day, steps: 7000 }, at)?.steps).toBe(7000);
    const cut = { ...at, oldest: { steps: '2026-12-27', sleep: '2026-12-27' } };
    expect(mergeHealthDay(stored, { ...day, steps: 7000, sleepMinutes: 30, sleepStart: 'x', sleepEnd: 'y' }, cut)).toBeNull();
    expect(mergeHealthDay(stored, { ...day, steps: 9000 }, cut)?.steps).toBe(9000);
  });
});

describe('measureWorkout', () => {
  const T = Date.parse('2026-12-20T18:00:00Z');
  const min = (n: number) => T + n * 60_000;
  const read = (body: object) => readHealthExport(body, { now: new Date(min(120)), zone: 'Europe/Paris' });
  const pulse = (n: number, bpm: number | string) => `${new Date(min(n)).toISOString()};;${bpm};Watch`;

  it('averages by minute, so busy minutes do not weigh more', () => {
    const data = read({ pulse: [pulse(-5, 60), pulse(1, 100), pulse(2, '150 bpm'), pulse(2.2, 150), pulse(2.4, 150), pulse(3, 110), pulse(90, 200)] });
    expect(measureWorkout(data, T, min(60))).toEqual({ averageHr: 120, maxHr: 150, activeKcal: null });
  });
  it('shares energy at the edges, and keeps one device', () => {
    const line = (a: number, b: number, v: string, source: string) => `${new Date(min(a)).toISOString()};${new Date(min(b)).toISOString()};${v};${source}`;
    const data = read({ energy: [line(-10, 10, '100 kcal', 'Watch'), line(10, 60, '418,4 kJ', 'Watch'), line(0, 60, '40', 'Phone')] });
    expect(measureWorkout(data, T, min(60)).activeKcal).toBe(150);
  });
  it('says nothing when the list starts after the workout did, or is too short', () => {
    const none = { averageHr: null, maxHr: null, activeKcal: null };
    expect(measureWorkout(read({ pulse: [pulse(30, 120), pulse(31, 130), pulse(32, 140)] }), T, min(60))).toEqual(none);
    expect(measureWorkout(read({ pulse: [pulse(1, 120)] }), T, min(60))).toEqual(none);
    expect(measureWorkout(read({}), T, min(60))).toEqual(none);
  });
  it('says nothing when the list stops long before the end, or gives a total for hours', () => {
    const early = read({ pulse: [pulse(0, 100), pulse(5, 110), pulse(10, 120), pulse(20, 130)] });
    expect(measureWorkout(early, T, min(90)).averageHr).toBeNull();
    const day = read({ energy: `${new Date(min(-600)).toISOString()};${new Date(min(100)).toISOString()};2400;Watch` });
    expect(measureWorkout(day, T, min(60)).activeKcal).toBeNull();
  });
  it('does not take resting heart rate for a pulse', () => {
    expect(read({ heart: pulse(1, 52) }).pulse).toEqual([]);
    expect(read({ pulse: pulse(1, 52) }).days).toEqual([]);
  });
});
