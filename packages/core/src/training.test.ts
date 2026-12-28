import { afterEach, describe, expect, it, vi } from 'vitest';

import type { MizanEvent } from './events';
import { localDate } from './nutrition';
import {
  buildWorkouts,
  currentRoutines,
  e1rm,
  exerciseById,
  exerciseHistory,
  personalRecords,
  platesPerSide,
  searchExercises,
  suggestNext,
  weeklyVolume,
  weightStep,
} from './training';

let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const W1 = uuid();
const W2 = uuid();
const set = (workoutId: string, at: string, weightKg: number, reps: number, rir: number | null = 2, exerciseId = 'Barbell_Squat', warmup = false, setId = uuid()): MizanEvent => ({
  id: uuid(),
  occurredAt: at,
  type: 'workout_set',
  payload: { workoutId, setId, exerciseId, weightKg, reps, rir, warmup },
});

describe('library', () => {
  it('has the classic lifts and searches by words', () => {
    expect(exerciseById('Barbell_Squat')?.primary).toContain('quadriceps');
    expect(searchExercises('bench press barbell').map((e) => e.id)).toContain('Barbell_Bench_Press_-_Medium_Grip');
  });
});

describe('e1rm', () => {
  it('uses Epley with reps in reserve', () => {
    expect(e1rm(100, 5, 0)).toBe(116.7);
    expect(e1rm(100, 5, 2)).toBe(123.3);
    expect(e1rm(100, 1, 0)).toBe(100);
    expect(e1rm(100, 0)).toBe(0);
  });

  it('never extrapolates beyond 12 reps', () => {
    expect(e1rm(100, 12, 0)).toBe(140);
    expect(e1rm(100, 30, 0)).toBe(140);
    expect(e1rm(100, 10, 5)).toBe(140);
  });
});

describe('workouts', () => {
  const sid = uuid();
  const events: MizanEvent[] = [
    set(W1, '2026-11-24T18:00:00Z', 20, 10, null, 'Barbell_Squat', true),
    set(W1, '2026-11-24T18:05:00Z', 100, 8, 2),
    set(W1, '2026-11-24T18:10:00Z', 100, 8, 1),
    { id: uuid(), occurredAt: '2026-11-24T19:00:00Z', type: 'workout_finish', payload: { workoutId: W1, name: 'Legs', routineId: null } },
    set(W2, '2026-11-28T18:05:00Z', 102.5, 6, 0, 'Barbell_Squat', false, sid),
    set(W2, '2026-11-28T18:06:00Z', 105, 6, 0, 'Barbell_Squat', false, sid), // edit of the same set
  ];
  const workouts = buildWorkouts(events);

  it('groups sets into workouts, newest first, applying edits', () => {
    expect(workouts.map((w) => [w.name, w.finished, w.sets.length])).toEqual([
      [null, false, 1],
      ['Legs', true, 3],
    ]);
    expect(workouts[0]?.sets[0]?.weightKg).toBe(105);
  });

  it('replaces an edited set in place, keeping the order', () => {
    const [a, b] = [uuid(), uuid()];
    const w = buildWorkouts([
      set(W1, '2026-11-24T18:00:00Z', 100, 8, 2, 'Barbell_Squat', false, a),
      set(W1, '2026-11-24T18:05:00Z', 100, 8, 2, 'Barbell_Squat', false, b),
      set(W1, '2026-11-24T18:30:00Z', 90, 5, null, 'Barbell_Squat', false, a),
    ])[0];
    expect(w?.sets.map((s) => [s.setId, s.weightKg, s.reps])).toEqual([[a, 90, 5], [b, 100, 8]]);
    expect(w?.startedAt).toBe('2026-11-24T18:00:00Z');
  });

  it('knows the routine before the workout is finished', () => {
    const r = uuid();
    const withRoutine = (at: string, routineId?: string | null) => {
      const e = set(W1, at, 100, 8);
      return e.type === 'workout_set' ? ({ ...e, payload: { ...e.payload, ...(routineId === undefined ? {} : { routineId }) } } as MizanEvent) : e;
    };
    const finish = (routineId: string | null): MizanEvent => ({ id: uuid(), occurredAt: '2026-11-24T19:00:00Z', type: 'workout_finish', payload: { workoutId: W1, name: 'Legs', routineId } });
    const sets = [withRoutine('2026-11-24T18:00:00Z', r), withRoutine('2026-11-24T18:05:00Z')];
    expect(buildWorkouts(sets)[0]).toMatchObject({ routineId: r, finished: false });
    expect(buildWorkouts([...sets, finish(null)])[0]).toMatchObject({ routineId: r, finished: true });
    expect(buildWorkouts([withRoutine('2026-11-24T18:00:00Z')])[0]?.routineId).toBeNull();
  });

  it('builds exercise history and records without warm-ups', () => {
    const history = exerciseHistory(workouts, 'Barbell_Squat');
    expect(history.map((h) => h.sets.length)).toEqual([1, 2]);
    const pr = personalRecords(history);
    expect(pr.heaviest?.weightKg).toBe(105);
    expect(pr.bestE1rm?.value).toBe(e1rm(100, 8, 2));
    expect(pr.mostVolumeSession).toEqual({ volume: 1600, date: localDate(new Date('2026-11-24T18:00:00Z')) });
  });

  it('counts hard sets per muscle', () => {
    const volume = weeklyVolume(workouts, '2026-11-23', '2026-11-29');
    expect(volume.quadriceps).toBe(3);
    expect(volume.glutes).toBe(1.5);
  });

  it('replays routines', () => {
    const r = uuid();
    const routineEvents: MizanEvent[] = [
      { id: uuid(), occurredAt: '2026-11-01T00:00:00Z', type: 'routine', payload: { routineId: r, name: 'A', exercises: [{ exerciseId: 'Barbell_Squat', sets: 3, repMin: 6, repMax: 10 }] } },
      { id: uuid(), occurredAt: '2026-11-02T00:00:00Z', type: 'routine', payload: { routineId: r, name: 'A v2', exercises: [{ exerciseId: 'Barbell_Squat', sets: 4, repMin: 6, repMax: 10 }] } },
    ];
    expect(currentRoutines(routineEvents).map((x) => x.name)).toEqual(['A v2']);
    expect(currentRoutines([...routineEvents, { id: uuid(), occurredAt: '2026-11-03T00:00:00Z', type: 'routine_delete', payload: { routineId: r } }])).toEqual([]);
  });
});

describe('local days', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('dates a late session on the day I trained, not the UTC day', () => {
    vi.stubEnv('TZ', 'America/New_York');
    // Monday 23 November, 21:00 in New York is already Tuesday in UTC.
    const workouts = buildWorkouts([set(W1, '2026-11-24T02:00:00Z', 100, 8)]);
    expect(exerciseHistory(workouts, 'Barbell_Squat')[0]?.date).toBe('2026-11-23');
    expect(weeklyVolume(workouts, '2026-11-23', '2026-11-23').quadriceps).toBe(1);
    expect(weeklyVolume(workouts, '2026-11-24', '2026-11-24')).toEqual({});
  });
});

describe('records and volume by kind of exercise', () => {
  const history = (exerciseId: string, sets: [number, number][]) =>
    exerciseHistory(buildWorkouts(sets.map(([kg, reps], i) => set(W1, `2026-11-24T18:0${i}:00Z`, kg, reps, 1, exerciseId))), exerciseId);

  it('keeps bodyweight records in reps', () => {
    const pr = personalRecords(history('Pushups', [[0, 12], [0, 20], [0, 15]]));
    expect(pr.mostReps?.reps).toBe(20);
    expect(pr).toMatchObject({ heaviest: null, bestE1rm: null, mostVolumeSession: null });
    expect(personalRecords(history('Barbell_Squat', [[100, 8]])).mostReps).toBeNull();
  });

  it('leaves very long sets out of the 1RM record', () => {
    expect(personalRecords(history('Barbell_Squat', [[60, 30], [70, 5]])).bestE1rm?.set.weightKg).toBe(70);
    const long = history('Barbell_Squat', [[60, 30]]);
    expect(personalRecords(long)).toMatchObject({ bestE1rm: null, heaviest: { weightKg: 60 } });
    expect(long[0]?.bestE1rm).toBe(84); // at least what 12 reps would show
  });

  it("doesn't count stretching or cardio as hard sets", () => {
    const events = ['Hamstring_Stretch', 'Rowing_Stationary'].map((id) => {
      expect(exerciseById(id)?.category).toMatch(/stretching|cardio/);
      return set(W1, '2026-11-24T18:00:00Z', 0, 10, null, id);
    });
    expect(weeklyVolume(buildWorkouts(events), '2026-11-01', '2026-11-30')).toEqual({});
  });
});

describe('suggestNext (double progression)', () => {
  const session = (sets: [number, number, number | null][], exerciseId = 'x') => ({
    workoutId: 'w',
    date: '2026-11-28',
    bestE1rm: 0,
    sets: sets.map(([weightKg, reps, rir], i) => ({ setId: String(i), workoutId: 'w', exerciseId, weightKg, reps, rir, warmup: false, at: '' })),
  });
  const range = { repMin: 6, repMax: 10 };

  it('adds weight once every set reaches the top of the range', () => {
    expect(suggestNext(session([[100, 10, 1], [100, 10, 2]]), range)).toMatchObject({ weightKg: 102.5, reps: 6 });
  });
  it('otherwise asks for one more rep at the same weight', () => {
    expect(suggestNext(session([[100, 8, 2], [100, 7, 1]]), range)).toMatchObject({ weightKg: 100, reps: 8 });
  });
  it('lightens when sets fall short at failure', () => {
    expect(suggestNext(session([[100, 4, 0], [100, 3, 0]]), range)).toMatchObject({ weightKg: 95, reps: 6 });
  });
  it('only progresses when every planned set was done', () => {
    const one = suggestNext(session([[100, 10, 2]]), { ...range, sets: 3 });
    expect(one).toMatchObject({ weightKg: 100, reps: 10 });
    expect(one?.reason).toContain('1 of 3');
    expect(suggestNext(session([[100, 10, 2], [100, 10, 2], [100, 10, 1]]), { ...range, sets: 3 })?.weightKg).toBe(102.5);
  });
  it('progresses in reps at bodyweight, and never lightens 0 kg', () => {
    const up = suggestNext(session([[0, 10, 2], [0, 10, 2]], 'Pushups'), range);
    expect(up).toMatchObject({ weightKg: 0, reps: 11 });
    expect(up?.reason).not.toContain('kg');
    const short = suggestNext(session([[0, 4, 0], [0, 3, 0]], 'Pushups'), range);
    expect(short).toMatchObject({ weightKg: 0, reps: 4 });
    expect(short?.reason).not.toContain('ighten');
  });
  it('steps by what the equipment allows', () => {
    expect([weightStep('dumbbell', 6), weightStep('dumbbell', 20), weightStep('barbell', 60), weightStep('kettlebells', 16)]).toEqual([1, 2, 2.5, 4]);
    const curl = 'Dumbbell_Bicep_Curl';
    expect(exerciseById(curl)?.equipment).toBe('dumbbell');
    expect(suggestNext(session([[8, 10, 2]], curl), range)?.weightKg).toBe(9);
    expect(suggestNext(session([[20, 10, 2]], curl), range)?.weightKg).toBe(22);
  });
  it('really lightens light loads, without reaching zero', () => {
    expect(suggestNext(session([[20, 4, 0]]), range)?.weightKg).toBe(17.5);
    expect(suggestNext(session([[8, 4, 0]], 'Dumbbell_Bicep_Curl'), range)?.weightKg).toBe(7);
    expect(suggestNext(session([[2.5, 4, 0]]), range)?.weightKg).toBe(2.5);
  });
  it('has nothing to say without history', () => {
    expect(suggestNext(undefined, range)).toBeNull();
  });
});

describe('platesPerSide', () => {
  it('loads a bar', () => {
    expect(platesPerSide(100)).toEqual({ plates: [25, 15], rest: 0 });
    expect(platesPerSide(62.5)).toEqual({ plates: [20, 1.25], rest: 0 });
    expect(platesPerSide(61)).toEqual({ plates: [20], rest: 1 });
    expect(platesPerSide(15)).toEqual({ plates: [], rest: 0 });
  });
});
