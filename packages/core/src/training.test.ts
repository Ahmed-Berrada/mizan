import { describe, expect, it } from 'vitest';

import type { MizanEvent } from './events';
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

  it('builds exercise history and records without warm-ups', () => {
    const history = exerciseHistory(workouts, 'Barbell_Squat');
    expect(history.map((h) => h.sets.length)).toEqual([1, 2]);
    const pr = personalRecords(history);
    expect(pr.heaviest?.weightKg).toBe(105);
    expect(pr.bestE1rm?.value).toBe(e1rm(100, 8, 2));
    expect(pr.mostVolumeSession).toEqual({ volume: 1600, date: '2026-11-24' });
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

describe('suggestNext (double progression)', () => {
  const session = (sets: [number, number, number | null][]) => ({
    workoutId: 'w',
    date: '2026-11-28',
    bestE1rm: 0,
    sets: sets.map(([weightKg, reps, rir], i) => ({ setId: String(i), workoutId: 'w', exerciseId: 'x', weightKg, reps, rir, warmup: false, at: '' })),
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
