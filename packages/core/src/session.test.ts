import { afterEach, describe, expect, it, vi } from 'vitest';

import type { MizanEvent, PlannedExercise } from './events';
import {
  currentUnit,
  dropStepsLeft,
  dropWeights,
  hardSets,
  lighterKg,
  livePlan,
  moveExercise,
  newPlanned,
  normalizePlan,
  openWorkout,
  pairableWith,
  pairExercise,
  planUnits,
  prefill,
  removeExercise,
  replaceExercise,
  restAfter,
  splitSuperset,
  turnIn,
} from './session';
import { buildWorkouts, exerciseHistory, personalRecords, suggestNext, totalVolume, weeklyVolume } from './training';

let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const W = uuid();
const R = uuid();
const SQUAT = 'Barbell_Squat';
const at = (minute: number) => new Date(Date.UTC(2026, 10, 24, 18, minute)).toISOString();
const set = (minute: number, weightKg: number, reps: number, more: { setId?: string; dropOf?: string; exerciseId?: string; workoutId?: string; warmup?: boolean } = {}): MizanEvent => ({
  id: uuid(),
  occurredAt: at(minute),
  type: 'workout_set',
  payload: { workoutId: W, setId: uuid(), exerciseId: SQUAT, weightKg, reps, rir: null, warmup: false, ...more },
});
const del = (minute: number, setId: string): MizanEvent => ({ id: uuid(), occurredAt: at(minute), type: 'set_delete', payload: { setId } });
const finish = (minute: number, workoutId = W): MizanEvent => ({ id: uuid(), occurredAt: at(minute), type: 'workout_finish', payload: { workoutId, name: 'x', routineId: null } });
const planEvent = (minute: number, exercises: PlannedExercise[], workoutId = W): MizanEvent => ({ id: uuid(), occurredAt: at(minute), type: 'workout_plan', payload: { workoutId, routineId: null, exercises } });

const list = (...ids: string[]) => ids.map(newPlanned);
/** 'a+b c' = a superset of a and b, then c. */
const shape = (l: PlannedExercise[]) => planUnits(l).map((u) => u.map((i) => l[i]?.exerciseId).join('+')).join(' ');
const counts = (c: Record<string, number>) => (id: string) => c[id] ?? 0;

describe('drop sets', () => {
  const head = uuid();
  const second = uuid();
  const events = [
    set(0, 100, 8),
    set(3, 100, 8, { setId: head }),
    set(4, 80, 8, { setId: second, dropOf: head }),
    set(5, 65, 8, { dropOf: head }),
  ];

  it('is one hard set, counts all its kilos, and leaves progression and records alone', () => {
    const workouts = buildWorkouts(events);
    expect(weeklyVolume(workouts, '2026-11-01', '2026-11-30').quadriceps).toBe(2);
    expect(totalVolume(workouts[0]!)).toBe(800 + 800 + 640 + 520);
    const history = exerciseHistory(workouts, SQUAT);
    expect(history[0]?.sets.map((s) => s.weightKg)).toEqual([100, 100]);
    expect(history[0]?.drops?.map((s) => s.weightKg)).toEqual([80, 65]);
    const pr = personalRecords(history);
    expect(pr.heaviest?.weightKg).toBe(100);
    expect(pr.mostVolumeSession?.volume).toBe(2760);
    expect(suggestNext(history[0], { repMin: 6, repMax: 8, sets: 2 })?.weightKg).toBe(102.5);
  });

  it('keeps being one set when its first step is deleted', () => {
    const workouts = buildWorkouts([...events, del(6, head)]);
    expect(workouts[0]?.sets.map((s) => [s.weightKg, s.dropOf ?? null])).toEqual([[100, null], [80, null], [65, second]]);
    expect(weeklyVolume(workouts, '2026-11-01', '2026-11-30').quadriceps).toBe(2);
    expect(exerciseHistory(workouts, SQUAT)[0]?.sets.map((s) => s.weightKg)).toEqual([100, 80]);
  });

  it('knows how many steps are left of an unfinished one', () => {
    const [w] = buildWorkouts(events.slice(0, 3));
    expect(dropStepsLeft(w!, head)).toBe(1);
    expect(dropStepsLeft(buildWorkouts(events)[0]!, head)).toBe(0);
    expect(dropStepsLeft(w!, uuid())).toBe(0);
    expect(hardSets(w!, SQUAT)).toHaveLength(2);
  });

  it('steps down about 20 % on what the gym has', () => {
    expect(dropWeights(100, 'barbell')).toEqual([100, 80, 65]);
    expect(dropWeights(12, 'dumbbell')).toEqual([12, 10, 8]);
    expect(dropWeights(8, 'dumbbell')).toEqual([8, 6, 5]);
    expect(dropWeights(30, 'cable')).toEqual([30, 25, 20]);
    expect(dropWeights(0, 'body only')).toEqual([0, 0, 0]);
  });

  it('never goes under the bar, under zero or up', () => {
    expect(dropWeights(22.5, 'barbell')).toEqual([22.5, 20, 20]);
    expect(lighterKg(2.5, 'cable')).toBe(2.5);
    expect(lighterKg(1, 'dumbbell')).toBe(1);
    for (const kg of [2, 3, 5, 7.5, 11, 26]) expect(lighterKg(kg, 'dumbbell')).toBeLessThan(kg);
  });
});

describe('supersets', () => {
  it('pairs with a free neighbour and splits from either half', () => {
    const l = list('a', 'b', 'c');
    expect(pairableWith(l, 0)).toBe('next');
    expect(pairableWith(l, 2)).toBe('previous');
    const paired = pairExercise(l, 2);
    expect(shape(paired)).toBe('a b+c');
    expect(pairableWith(paired, 0)).toBeNull();
    expect(pairExercise(paired, 1)).toBe(paired);
    expect(shape(splitSuperset(paired, 2))).toBe('a b c');
  });

  it('leaves the other half alone when one is removed', () => {
    const paired = pairExercise(list('a', 'b', 'c'), 0);
    expect(shape(removeExercise(paired, 0))).toBe('b c');
    expect(shape(removeExercise(paired, 1))).toBe('a c');
    expect(removeExercise(paired, 1)[0]).not.toHaveProperty('superset');
  });

  it('never makes chains or a pair with nothing', () => {
    const flagged = list('a', 'b', 'c').map((x) => ({ ...x, superset: true }));
    expect(shape(normalizePlan(flagged))).toBe('a+b c');
    expect(shape(normalizePlan([...list('a'), ...list('a')]))).toBe('a');
  });

  it('moves as one block', () => {
    const l = pairExercise(list('a', 'b', 'c'), 1);
    expect(shape(moveExercise(l, 2, -1))).toBe('b+c a');
    expect(shape(moveExercise(l, 0, 1))).toBe('b+c a');
    expect(moveExercise(l, 0, -1)).toBe(l);
  });

  it('alternates and rests only after the second', () => {
    const l = pairExercise([{ ...newPlanned('a'), restSeconds: 30 }, { ...newPlanned('b'), restSeconds: 90 }], 0);
    expect(turnIn(l, [0, 1], counts({}))).toBe(0);
    expect(restAfter(l, 'a', counts({ a: 1 }))).toBe(0);
    expect(turnIn(l, [0, 1], counts({ a: 1 }))).toBe(1);
    expect(restAfter(l, 'b', counts({ a: 1, b: 1 }))).toBe(90);
    // The second first: the pair rests once both are done.
    expect(restAfter(l, 'b', counts({ b: 1 }))).toBe(0);
    expect(restAfter(l, 'a', counts({ a: 1, b: 1 }))).toBe(90);
    // The partner is finished: rest after each remaining set.
    expect(restAfter(l, 'a', counts({ a: 3, b: 3 }))).toBe(90);
    expect(restAfter(l, 'a', counts({ a: 4, b: 3 }))).toBe(90);
    expect(restAfter(list('a'), 'a', counts({ a: 1 }))).toBe(120);
  });

  it('shows the group with sets left, or the one I chose', () => {
    const l = pairExercise(list('a', 'b', 'c'), 1);
    expect(currentUnit(l, counts({}), null)).toEqual([0]);
    expect(currentUnit(l, counts({ a: 3 }), null)).toEqual([1, 2]);
    expect(currentUnit(l, counts({}), 'c')).toEqual([1, 2]);
    expect(currentUnit(l, counts({ a: 3, b: 3, c: 3 }), null)).toEqual([1, 2]);
    expect(currentUnit([], counts({}), null)).toBeNull();
  });
});

describe('replacing', () => {
  it('swaps in place when nothing is logged', () => {
    const l = pairExercise(list('a', 'b'), 0);
    expect(shape(replaceExercise(l, 0, 'z', null))).toBe('z+b');
    expect(replaceExercise(l, 0, 'b', null)).toBe(l);
  });

  it('keeps the logged sets and adds the new one for what is left', () => {
    const l = pairExercise(list('a', 'b', 'c'), 1);
    const out = replaceExercise(l, 1, 'z', 1);
    expect(shape(out)).toBe('a b z+c');
    expect(out.map((x) => x.sets)).toEqual([3, 1, 2, 3]);
  });
});

describe('prefill', () => {
  it('takes today’s weight first, then the suggestion, then nothing', () => {
    const [w] = buildWorkouts([set(0, 90, 7)]);
    const suggestion = { weightKg: 100, reps: 6, reason: '' };
    expect(prefill(w!.sets[0], suggestion, 8)).toEqual({ weightKg: 90, reps: 6 });
    expect(prefill(undefined, suggestion, 8)).toEqual({ weightKg: 100, reps: 6 });
    expect(prefill(undefined, null, 8)).toEqual({ weightKg: null, reps: 8 });
  });
});

describe('the live list', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('is the last one saved, then anything logged outside it', () => {
    const plan = livePlan([planEvent(0, list('a')), planEvent(2, list('b', SQUAT)), set(3, 100, 5, { exerciseId: 'Pushups' })], W);
    expect(plan.exercises.map((x) => x.exerciseId)).toEqual(['b', SQUAT, 'Pushups']);
  });

  it('is the routine until something changes', () => {
    const routine: MizanEvent = { id: uuid(), occurredAt: at(0), type: 'routine', payload: { routineId: R, name: 'A', exercises: list(SQUAT) } };
    expect(livePlan([routine], W, R)).toEqual({ routineId: R, exercises: list(SQUAT) });
    expect(livePlan([], W)).toEqual({ routineId: null, exercises: [] });
  });

  it('offers an unfinished workout after midnight, for a day', () => {
    vi.stubEnv('TZ', 'Europe/Paris');
    const events = [set(0, 100, 5)];
    expect(openWorkout(events, new Date('2026-11-25T01:00:00Z'))).toEqual({ workoutId: W, routineId: null, sets: 1 });
    expect(openWorkout(events, new Date('2026-11-26T18:01:00Z'))).toBeNull();
    expect(openWorkout([...events, finish(5)], new Date(at(10)))).toBeNull();
  });

  it('offers a list with no set yet, but not a discarded one', () => {
    const planned = [planEvent(0, list(SQUAT))];
    expect(openWorkout(planned, new Date(at(10)))).toMatchObject({ workoutId: W, sets: 0 });
    const id = uuid();
    expect(openWorkout([...planned, set(1, 100, 5, { setId: id }), del(2, id), planEvent(3, [])], new Date(at(10)))).toBeNull();
  });

  it('offers the one touched last', () => {
    const other = uuid();
    expect(openWorkout([set(0, 100, 5), planEvent(5, list(SQUAT), other)], new Date(at(10)))?.workoutId).toBe(other);
    expect(openWorkout([set(0, 100, 5), planEvent(5, list(SQUAT), other), finish(6, other)], new Date(at(10)))?.workoutId).toBe(W);
  });
});
