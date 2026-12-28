import { describe, expect, it } from 'vitest';

import { routineSchema, type MizanEvent, type Routine } from './events';
import { differsFromRoutine, MAX_SETS_PER_SESSION, missingSessions, nextRoutine, sessionRoutineId, overloaded, plannedVolume, programme, sessionExercises, UPPER_LOWER } from './programme';
import { newPlanned, normalizePlan, pairExercise, planUnits } from './session';
import { buildWorkouts, exerciseById } from './training';

let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const at = (minute: number) => new Date(Date.UTC(2026, 10, 24, 18, minute)).toISOString();

describe('the upper / lower programme', () => {
  const MAJOR = ['chest', 'lats', 'middle back', 'shoulders', 'biceps', 'triceps', 'quadriceps', 'hamstrings', 'glutes', 'calves'];

  it('is four sessions of exercises that exist, with valid fields', () => {
    expect(UPPER_LOWER.map((s) => s.name)).toEqual(['Upper A', 'Lower A', 'Upper B', 'Lower B']);
    for (const s of UPPER_LOWER) {
      expect(routineSchema.safeParse({ routineId: uuid(), ...s }).success).toBe(true);
      expect(normalizePlan(s.exercises)).toEqual(s.exercises);
      for (const x of s.exercises) {
        expect(exerciseById(x.exerciseId), x.exerciseId).not.toBeNull();
        expect(x.repMin).toBeGreaterThanOrEqual(6);
        expect(x.repMax).toBeLessThanOrEqual(12);
      }
    }
  });

  it('gives each major muscle 10 to 20 hard sets a week, over two sessions or more', () => {
    const sessions = UPPER_LOWER.map((s) => plannedVolume(s.exercises));
    for (const muscle of MAJOR) {
      const week = sessions.reduce((sum, v) => sum + (v[muscle] ?? 0), 0);
      expect(week, muscle).toBeGreaterThanOrEqual(10);
      expect(week, muscle).toBeLessThanOrEqual(20);
      expect(sessions.filter((v) => (v[muscle] ?? 0) >= 3).length, muscle).toBeGreaterThanOrEqual(2);
    }
  });

  it(`never gives a muscle more than ${MAX_SETS_PER_SESSION} sets in one session`, () => {
    for (const s of UPPER_LOWER) expect(overloaded(plannedVolume(s.exercises)), s.name).toEqual([]);
  });

  it('flags a session that does', () => {
    expect(overloaded(plannedVolume([{ ...newPlanned('Barbell_Squat'), sets: 10 }, { ...newPlanned('Leg_Press'), sets: 2 }]))).toEqual([['quadriceps', 12]]);
  });
});

describe('what comes next', () => {
  const ids = UPPER_LOWER.map(uuid);
  const routines: MizanEvent[] = UPPER_LOWER.map((s, i) => ({ id: uuid(), occurredAt: at(i), type: 'routine', payload: { routineId: ids[i]!, ...s } }));
  const done = (minute: number, routineId: string): MizanEvent[] => {
    const workoutId = uuid();
    return [
      { id: uuid(), occurredAt: at(minute), type: 'workout_set', payload: { workoutId, setId: uuid(), exerciseId: 'Barbell_Squat', weightKg: 60, reps: 8, rir: null, warmup: false } },
      { id: uuid(), occurredAt: at(minute + 1), type: 'workout_finish', payload: { workoutId, name: 'x', routineId } },
    ];
  };

  it('goes round the programme in the order it was added', () => {
    expect(programme(routines).map((r) => r.name)).toEqual(['Upper A', 'Lower A', 'Upper B', 'Lower B']);
    expect(nextRoutine(routines)?.name).toBe('Upper A');
    expect(nextRoutine([...routines, ...done(10, ids[0]!)])?.name).toBe('Lower A');
    expect(nextRoutine([...routines, ...done(10, ids[0]!), ...done(20, ids[3]!)])?.name).toBe('Upper A');
    // A free session or a deleted routine changes nothing.
    expect(nextRoutine([...routines, ...done(10, ids[1]!), ...done(20, uuid())])?.name).toBe('Upper B');
    expect(nextRoutine([])).toBeNull();
  });
});

describe('saving a session', () => {
  const workoutId = uuid();
  const set = (minute: number, exerciseId: string, dropOf?: string, setId = uuid()): MizanEvent => ({
    id: uuid(),
    occurredAt: at(minute),
    type: 'workout_set',
    payload: { workoutId, setId, exerciseId, weightKg: 40, reps: 8, rir: null, warmup: false, ...(dropOf ? { dropOf } : {}) },
  });
  const routine: Routine = { routineId: uuid(), name: 'A', exercises: [newPlanned('Barbell_Squat'), newPlanned('Pushups')] };
  const workoutOf = (events: MizanEvent[]) => buildWorkouts(events)[0] ?? null;

  it('is unchanged when I only skipped a set', () => {
    const out = sessionExercises(routine.exercises, workoutOf([set(0, 'Barbell_Squat')]), false);
    expect(differsFromRoutine(out, routine)).toBe(false);
  });

  it('is changed by another set, a swap, an order, a superset, a drop set or a rest time', () => {
    const head = uuid();
    const one = workoutOf([set(0, 'Barbell_Squat')]);
    const [a, b] = routine.exercises;
    const changed = [
      [{ ...a!, sets: 4 }, b!],
      [a!, newPlanned('Dips_-_Triceps_Version')],
      [b!, a!],
      pairExercise(routine.exercises, 0),
      [{ ...a!, restSeconds: 60 }, b!],
    ];
    for (const plan of changed) expect(differsFromRoutine(sessionExercises(plan, one, false), routine)).toBe(true);
    const dropped = sessionExercises(routine.exercises, workoutOf([set(0, 'Barbell_Squat', undefined, head), set(1, 'Barbell_Squat', head)]), false);
    expect(dropped[0]).toMatchObject({ dropSet: true, sets: 3 });
    expect(differsFromRoutine(dropped, routine)).toBe(true);
  });

  it('keeps only what was done from a free session, without half a superset', () => {
    const plan = pairExercise([newPlanned('Barbell_Squat'), newPlanned('Pushups'), newPlanned('Leg_Press')], 0);
    const out = sessionExercises(plan, workoutOf([set(0, 'Barbell_Squat'), set(1, 'Barbell_Squat'), set(2, 'Leg_Press')]), true);
    expect(out.map((x) => [x.exerciseId, x.sets])).toEqual([['Barbell_Squat', 2], ['Leg_Press', 1]]);
    expect(planUnits(out)).toEqual([[0], [1]]);
  });
});

describe('adding the programme next to my own sessions', () => {
  const routine = (name: string, exercises = [newPlanned('Pushups')]): Routine => ({ routineId: uuid(), name, exercises });

  it('adds only what is missing, and never twice', () => {
    expect(missingSessions([])).toHaveLength(4);
    expect(missingSessions([routine('Push day')])).toHaveLength(4);
    expect(missingSessions(UPPER_LOWER.map((s) => routine(s.name, s.exercises)))).toEqual([]);
    // Renamed, or my own session under the same name.
    expect(missingSessions([routine('Heavy day', UPPER_LOWER[0]!.exercises), routine('Lower A')]).map((s) => s.name)).toEqual(['Upper B', 'Lower B']);
  });
});

describe('what a saved session counts as', () => {
  it('keeps the followed session so the order goes on', () => {
    expect(sessionRoutineId('upper-a', null)).toBe('upper-a');
    expect(sessionRoutineId('upper-a', 'lower-b')).toBe('upper-a');
    expect(sessionRoutineId(null, 'lower-b')).toBe('lower-b');
    expect(sessionRoutineId(null, null)).toBeNull();
  });
});
