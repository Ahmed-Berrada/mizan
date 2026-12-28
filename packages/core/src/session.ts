import type { MizanEvent, PlannedExercise } from './events';
import { buildWorkouts, currentRoutines, weightStep, type Suggestion, type Workout, type WorkoutSet } from './training';

/** The live workout: its list of exercises, supersets, drop sets and what comes next. Pure. */

export const REST_SECONDS = 120;
/** Most exercises a `workout_plan` event holds. */
export const MAX_LIVE_EXERCISES = 30;
const DROP_STEPS = 3;
const EMPTY_BAR_KG = 20;
/** An unfinished workout is offered again this long after its last change, midnight or not. */
const RESUME_HOURS = 24;

export const newPlanned = (exerciseId: string): PlannedExercise => ({ exerciseId, sets: 3, repMin: 6, repMax: 12 });

/** What the list operations need, so the routine editor can use them on its form lines too. */
type Line = { exerciseId: string; superset?: boolean };

const without = <T extends Line>({ superset: _, ...x }: T) => x as unknown as T;

/** One line per exercise, and supersets are pairs: no flag on the last line, no chains of three. */
export function normalizePlan<T extends Line>(list: T[]): T[] {
  const unique = list.filter((x, i) => list.findIndex((y) => y.exerciseId === x.exerciseId) === i);
  let paired = false;
  return unique.map((x, i) => {
    const keep = Boolean(x.superset) && !paired && i < unique.length - 1;
    paired = keep;
    return keep ? x : without(x);
  });
}

/** Indexes grouped as they are done: a superset is one group of two. */
export function planUnits(list: Line[]): number[][] {
  const units: number[][] = [];
  for (let i = 0; i < list.length; i++) {
    if (list[i]?.superset && i + 1 < list.length) units.push([i, ++i]);
    else units.push([i]);
  }
  return units;
}

/** Which free neighbour this exercise can be paired with, the next one first. */
export function pairableWith(list: Line[], i: number): 'next' | 'previous' | null {
  const single = planUnits(list).filter((u) => u.length === 1).map((u) => u[0]);
  if (!single.includes(i)) return null;
  return single.includes(i + 1) ? 'next' : single.includes(i - 1) ? 'previous' : null;
}

export function pairExercise<T extends Line>(list: T[], i: number): T[] {
  const side = pairableWith(list, i);
  if (!side) return list;
  const first = side === 'next' ? i : i - 1;
  return list.map((x, j) => (j === first ? { ...x, superset: true } : x));
}

export function splitSuperset<T extends Line>(list: T[], i: number): T[] {
  const unit = planUnits(list).find((u) => u.includes(i));
  return unit?.length === 2 ? list.map((x, j) => (j === unit[0] ? without(x) : x)) : list;
}

/** Removing one half of a superset leaves the other alone, not paired with whoever follows. */
export function removeExercise<T extends Line>(list: T[], i: number): T[] {
  return splitSuperset(list, i).filter((_, j) => j !== i);
}

/** Moves an exercise up (-1) or down (1); a superset moves as one block. */
export function moveExercise<T extends Line>(list: T[], i: number, dir: -1 | 1): T[] {
  const units = planUnits(list);
  const from = units.findIndex((u) => u.includes(i));
  const to = from + dir;
  const a = units[from];
  const b = units[to];
  if (!a || !b) return list;
  units[from] = b;
  units[to] = a;
  return units.flat().flatMap((j) => list[j] ?? []);
}

/**
 * Swaps an exercise for another. When sets were already logged (`logged`: how many hard sets, or
 * null for none at all) the old line stays with them and the new one follows with what is left.
 */
export function replaceExercise(list: PlannedExercise[], i: number, exerciseId: string, logged: number | null): PlannedExercise[] {
  const old = list[i];
  if (!old || list.some((x) => x.exerciseId === exerciseId)) return list;
  if (logged === null) return list.map((x, j) => (j === i ? { ...x, exerciseId } : x));
  const kept = { ...without(old), sets: Math.min(10, Math.max(1, logged)) };
  const added = { ...old, exerciseId, sets: Math.max(1, old.sets - logged) };
  return normalizePlan([...list.slice(0, i), kept, added, ...list.slice(i + 1)]);
}

/** Working sets of one exercise in a workout, a drop set counted once. */
export const hardSets = (workout: Workout | null, exerciseId: string): WorkoutSet[] =>
  (workout?.sets ?? []).filter((s) => s.exerciseId === exerciseId && !s.warmup && !s.dropOf);

export type SetCounts = (exerciseId: string) => number;

/** In a group, whose turn it is: the one with sets left who has done fewest; null when all done. */
export function turnIn(list: PlannedExercise[], unit: number[], done: SetCounts): number | null {
  let turn: number | null = null;
  for (const i of unit) {
    const x = list[i];
    if (!x || done(x.exerciseId) >= x.sets) continue;
    if (turn === null || done(x.exerciseId) < done(list[turn]?.exerciseId ?? '')) turn = i;
  }
  return turn;
}

/** The group on screen: the one I chose, else the first with sets left, else the last. */
export function currentUnit(list: PlannedExercise[], done: SetCounts, chosen: string | null): number[] | null {
  const units = planUnits(list);
  return (
    units.find((u) => u.some((i) => list[i]?.exerciseId === chosen)) ??
    units.find((u) => turnIn(list, u, done) !== null) ??
    units.at(-1) ??
    null
  );
}

/**
 * Seconds of rest after a set of `exerciseId` (`done` counts include it). In a superset, none
 * while the partner still owes its set; the pair rests for the second exercise's time.
 */
export function restAfter(list: PlannedExercise[], exerciseId: string, done: SetCounts): number {
  const i = list.findIndex((x) => x.exerciseId === exerciseId);
  const unit = planUnits(list).find((u) => u.includes(i));
  const partner = list[unit?.find((j) => j !== i) ?? -1];
  if (partner && done(partner.exerciseId) < partner.sets && done(partner.exerciseId) < done(exerciseId)) return 0;
  return list[unit?.at(-1) ?? i]?.restSeconds ?? REST_SECONDS;
}

/** The weight of one step down: about 20 % less, on what the equipment allows, never heavier. */
export function lighterKg(weightKg: number, equipment: string | null): number {
  if (weightKg <= 0) return 0;
  const step = weightStep(equipment, weightKg * 0.8);
  const floor = equipment === 'barbell' && weightKg >= EMPTY_BAR_KG ? EMPTY_BAR_KG : 0;
  let next = Math.round((weightKg * 0.8) / step) * step;
  if (next >= weightKg) next = weightKg - step;
  // Below the smallest step there is nothing lighter to pick up.
  if (next <= 0) return weightKg;
  return Math.round(Math.max(next, floor) * 100) / 100;
}

/** The three weights of a drop set starting at `weightKg`. */
export function dropWeights(weightKg: number, equipment: string | null): number[] {
  const out = [weightKg];
  while (out.length < DROP_STEPS) out.push(lighterKg(out.at(-1) ?? 0, equipment));
  return out;
}

/** Steps of a drop set still to do, its first step included. 0 once complete. */
export function dropStepsLeft(workout: Workout | null, headId: string): number {
  const sets = workout?.sets ?? [];
  if (!sets.some((s) => s.setId === headId)) return 0;
  return Math.max(0, DROP_STEPS - 1 - sets.filter((s) => s.dropOf === headId).length);
}

/** Values already in the next row: today's weight once a set is done, else the suggestion. */
export function prefill(today: WorkoutSet | undefined, suggestion: Suggestion | null, repMin: number): { weightKg: number | null; reps: number } {
  return { weightKg: today?.weightKg ?? suggestion?.weightKg ?? null, reps: suggestion?.reps ?? today?.reps ?? repMin };
}

export interface LivePlan {
  routineId: string | null;
  exercises: PlannedExercise[];
}

/**
 * The exercises of a workout: the last saved list, else its routine. Exercises with logged sets
 * that are in neither (older data, another device) are added at the end.
 */
export function livePlan(events: MizanEvent[], workoutId: string, routineId: string | null = null): LivePlan {
  const workout = buildWorkouts(events).find((w) => w.workoutId === workoutId) ?? null;
  let saved: { at: string; plan: LivePlan } | null = null;
  for (const e of events) {
    if (e.type === 'workout_plan' && e.payload.workoutId === workoutId && (!saved || e.occurredAt >= saved.at)) {
      saved = { at: e.occurredAt, plan: e.payload };
    }
  }
  const ref = saved?.plan.routineId ?? routineId ?? workout?.routineId ?? null;
  const list = [...(saved?.plan.exercises ?? currentRoutines(events).find((r) => r.routineId === ref)?.exercises ?? [])];
  for (const s of workout?.sets ?? []) {
    if (!list.some((x) => x.exerciseId === s.exerciseId)) {
      const planned = newPlanned(s.exerciseId);
      list.push({ ...planned, sets: Math.min(10, Math.max(planned.sets, hardSets(workout, s.exerciseId).length)) });
    }
  }
  return { routineId: ref, exercises: normalizePlan(list) };
}

export interface OpenWorkout {
  workoutId: string;
  routineId: string | null;
  sets: number;
}

/** The unfinished workout to offer again: has sets or a list of exercises, and was touched lately. */
export function openWorkout(events: MizanEvent[], now: Date): OpenWorkout | null {
  const lastChange = new Map<string, number>();
  const finished = new Set<string>();
  for (const e of events) {
    if (e.type === 'workout_finish') finished.add(e.payload.workoutId);
    if (e.type === 'workout_set' || e.type === 'workout_plan') {
      const id = e.payload.workoutId;
      lastChange.set(id, Math.max(lastChange.get(id) ?? 0, Date.parse(e.occurredAt)));
    }
  }
  const workouts = buildWorkouts(events);
  const recent = [...lastChange].filter(([id, at]) => !finished.has(id) && now.getTime() - at < RESUME_HOURS * 3_600_000).sort((a, b) => b[1] - a[1]);
  for (const [workoutId] of recent) {
    const workout = workouts.find((w) => w.workoutId === workoutId);
    const plan = livePlan(events, workoutId);
    // A discarded workout has neither.
    if (workout || plan.exercises.length > 0) {
      return { workoutId, routineId: plan.routineId, sets: workout?.sets.filter((s) => !s.warmup && !s.dropOf).length ?? 0 };
    }
  }
  return null;
}
