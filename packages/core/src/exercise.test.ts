import { describe, expect, it } from 'vitest';

import { eventSchema, type MizanEvent } from './events';
import { axisMarks, curvePoints, exerciseMemo, inPeriod, isBodyweight, periodStart, sessionNotes } from './exercise';
import { instructionsFor, originalSteps } from './instructions';
import { buildWorkouts, exerciseById, exerciseHistory, personalRecords } from './training';

let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;

type S = [kg: number, reps: number, more?: { warmup?: boolean; drop?: boolean; rir?: number }];
/** One workout per day given, as `exerciseHistory` returns them. */
function history(exerciseId: string, days: [date: string, sets: S[]][]) {
  const events: MizanEvent[] = days.flatMap(([date, sets]) => {
    const workoutId = uuid();
    let head = '';
    return sets.map(([weightKg, reps, more], i): MizanEvent => {
      const setId = uuid();
      if (!more?.drop) head = setId;
      return {
        id: uuid(),
        occurredAt: `${date}T12:0${i}:00Z`,
        type: 'workout_set',
        payload: { workoutId, setId, exerciseId, weightKg, reps, rir: more?.rir ?? null, warmup: more?.warmup ?? false, ...(more?.drop ? { dropOf: head } : {}) },
      };
    });
  });
  return exerciseHistory(buildWorkouts(events), exerciseId);
}

const squat = history('Barbell_Squat', [
  ['2026-01-10', [[60, 5, { warmup: true }], [100, 5], [80, 12]]],
  ['2026-02-10', [[105, 3], [90, 8], [70, 10, { drop: true }]]],
  ['2026-03-10', [[105, 5], [60, 30]]],
  ['2026-04-10', [[100, 6]]],
]);

describe('records of an exercise', () => {
  const pr = personalRecords(squat);

  it('dates each record and prefers more reps at the same weight', () => {
    expect(pr.heaviest).toMatchObject({ weightKg: 105, reps: 5, date: '2026-03-10' });
    expect(pr.bestE1rm?.set.date).toBe('2026-03-10');
  });

  it('keeps the best single set apart from the best session', () => {
    expect(pr.bestSetVolume).toMatchObject({ value: 1800, set: { weightKg: 60, reps: 30, date: '2026-03-10' } });
    expect(pr.mostVolumeSession).toEqual({ volume: 2325, date: '2026-03-10' });
  });

  it('keeps the first day of a tied record, and never counts a drop step as a set', () => {
    const tied = personalRecords(history('Barbell_Squat', [['2026-01-01', [[100, 5], [50, 40, { drop: true }]]], ['2026-01-08', [[100, 5]]]]));
    expect(tied.heaviest?.date).toBe('2026-01-01');
    expect(tied.bestSetVolume?.value).toBe(500);
  });

  it('counts total reps at bodyweight, drop steps included', () => {
    const pushups = history('Pushups', [['2026-01-01', [[0, 20], [0, 8, { drop: true }]]], ['2026-01-08', [[0, 15], [0, 12]]]]);
    expect(isBodyweight(pushups)).toBe(true);
    expect(isBodyweight(squat)).toBe(false);
    expect(isBodyweight([])).toBe(false);
    const records = personalRecords(pushups);
    expect(records.mostTotalReps).toEqual({ reps: 28, date: '2026-01-01' });
    expect(records).toMatchObject({ heaviest: null, bestSetVolume: null, mostReps: { reps: 20, date: '2026-01-01' } });
  });
});

describe('the curve', () => {
  const values = (measure: Parameters<typeof curvePoints>[1]) => curvePoints(squat, measure).map((p) => p.value);

  it('has one point per session, oldest first, for each measure', () => {
    expect(values('weight')).toEqual([100, 105, 105, 100]);
    expect(values('setVolume')).toEqual([960, 720, 1800, 600]);
    expect(values('volume')).toEqual([1460, 1735, 2325, 600]);
    expect(values('reps')).toEqual([17, 21, 35, 6]);
    expect(curvePoints(squat, 'weight').map((p) => p.date)).toEqual(['2026-01-10', '2026-02-10', '2026-03-10', '2026-04-10']);
  });

  it('marks the sessions that beat everything before', () => {
    expect(curvePoints(squat, 'weight').map((p) => p.record)).toEqual([false, true, false, false]);
  });

  it('ends on the same 1RM as the record tile', () => {
    expect(Math.max(...values('e1rm'))).toBe(personalRecords(squat).bestE1rm?.value);
  });

  it('leaves out sessions with nothing to say', () => {
    const long = history('Barbell_Squat', [['2026-01-01', [[40, 20]]]]);
    expect(curvePoints(long, 'e1rm')).toEqual([]);
    expect(curvePoints(long, 'maxReps')).toEqual([]);
    expect(curvePoints(history('Pushups', [['2026-01-01', [[0, 20]]]]), 'volume')).toEqual([]);
  });

  it('starts periods a week, a month or a year back', () => {
    expect(periodStart('2026-03-10', '1w')).toBe('2026-03-03');
    expect(periodStart('2026-03-31', '1m')).toBe('2026-02-28');
    expect(periodStart('2026-02-15', '3m')).toBe('2025-11-15');
    expect(periodStart('2028-02-29', '1y')).toBe('2027-02-28');
    expect(periodStart('2026-03-10', 'all')).toBeNull();
    expect(inPeriod(curvePoints(squat, 'weight'), '2026-04-10', '1m').map((p) => p.date)).toEqual(['2026-04-10']);
    expect(inPeriod(curvePoints(squat, 'weight'), '2026-04-10', 'all')).toHaveLength(4);
  });

  it('draws a round axis that does not blow up a small change', () => {
    expect(axisMarks([100, 105])).toEqual([95, 100, 105, 110]);
    expect(axisMarks([80])).toEqual([75, 80, 85]);
    expect(axisMarks([1200, 2400])).toEqual([1000, 1500, 2000, 2500]);
    const small = axisMarks([0.5]);
    expect(small[0]).toBeGreaterThanOrEqual(0);
    expect(small.at(-1)).toBeGreaterThanOrEqual(0.5);
  });
});

describe('notes', () => {
  const memo = (at: string, text: string, exerciseId = 'Leg_Press'): MizanEvent => ({ id: uuid(), occurredAt: at, type: 'exercise_memo', payload: { exerciseId, text } });
  const workoutId = uuid();
  const note = (at: string, text: string): MizanEvent => ({ id: uuid(), occurredAt: at, type: 'exercise_note', payload: { workoutId, exerciseId: 'Leg_Press', text } });

  it('keeps the latest standing note; empty removes it', () => {
    const events = [memo('2026-01-02T10:00:00Z', 'seat at 4'), memo('2026-01-01T10:00:00Z', 'seat at 3'), memo('2026-01-03T10:00:00Z', 'other', 'Hack_Squat')];
    expect(exerciseMemo(events, 'Leg_Press')).toBe('seat at 4');
    expect(exerciseMemo([...events, memo('2026-01-04T10:00:00Z', '')], 'Leg_Press')).toBe('');
  });

  it('accepts a memo of 500 characters at most', () => {
    const event = memo('2026-01-02T10:00:00Z', 'x'.repeat(500));
    expect(eventSchema.safeParse(event).success).toBe(true);
    expect(eventSchema.safeParse(memo('2026-01-02T10:00:00Z', 'x'.repeat(501))).success).toBe(false);
    expect(eventSchema.safeParse(memo('2026-01-02T10:00:00Z', '')).success).toBe(true);
  });

  it('gives the note of each workout', () => {
    expect(sessionNotes([note('2026-01-01T10:00:00Z', 'easy')], 'Leg_Press').get(workoutId)).toBe('easy');
    expect(sessionNotes([note('2026-01-02T10:00:00Z', ''), note('2026-01-01T10:00:00Z', 'easy')], 'Leg_Press').size).toBe(0);
  });
});

describe('instructions', () => {
  it('has the same steps in both languages, with what differs for a variant', () => {
    const en = instructionsFor('Barbell_Incline_Bench_Press_-_Medium_Grip', 'en')!;
    const fr = instructionsFor('Barbell_Incline_Bench_Press_-_Medium_Grip', 'fr')!;
    expect(en.setup[0]).toBe('Set the bench to 30° and sit with your feet flat.');
    expect(fr.setup[0]).toContain('30°');
    expect(instructionsFor('Smith_Machine_Incline_Bench_Press', 'en')!.setup[2]).toContain('unhook');
    expect(instructionsFor('Nothing', 'en')).toBeNull();
  });

  it('keeps the library steps for the rest', async () => {
    expect(exerciseById('Ab_Roller')).not.toBeNull();
    expect((await originalSteps('Ab_Roller'))?.length).toBeGreaterThan(0);
    expect(await originalSteps('Barbell_Squat')).toBeNull();
  });
});
