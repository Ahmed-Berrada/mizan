import type { MizanEvent, PlannedExercise, Routine } from './events';
import { hardSets, normalizePlan, removeExercise } from './session';
import { addVolume, buildWorkouts, currentRoutines, type Workout } from './training';

/** The programme: the starting sessions, what to do next, and saving a session into it. Pure. */

/** Above this many hard sets for one muscle in a session, extra sets add little. */
export const MAX_SETS_PER_SESSION = 11;

const ex = (exerciseId: string, sets: number, repMin: number, repMax: number, more: Partial<PlannedExercise> = {}): PlannedExercise => ({ exerciseId, sets, repMin, repMax, ...more });

/** Upper / lower, four sessions a week, hypertrophy, full gym. In the order they are done. */
export const UPPER_LOWER: { name: string; exercises: PlannedExercise[] }[] = [
  {
    name: 'Upper A',
    exercises: [
      ex('Barbell_Bench_Press_-_Medium_Grip', 4, 6, 10, { restSeconds: 150 }),
      ex('Bent_Over_Barbell_Row', 4, 6, 10, { restSeconds: 150 }),
      ex('Dumbbell_Shoulder_Press', 3, 8, 12),
      ex('Wide-Grip_Lat_Pulldown', 3, 8, 12),
      ex('Dumbbell_Bicep_Curl', 3, 8, 12, { superset: true }),
      ex('Triceps_Pushdown', 3, 8, 12, { restSeconds: 90 }),
    ],
  },
  {
    name: 'Lower A',
    exercises: [
      ex('Barbell_Squat', 4, 6, 10, { restSeconds: 180 }),
      ex('Romanian_Deadlift', 3, 8, 10, { restSeconds: 150 }),
      ex('Barbell_Hip_Thrust', 3, 8, 12),
      ex('Leg_Press', 3, 10, 12),
      ex('Lying_Leg_Curls', 2, 10, 12),
      ex('Standing_Calf_Raises', 4, 8, 12, { restSeconds: 90 }),
      ex('Cable_Crunch', 3, 10, 12, { restSeconds: 90 }),
    ],
  },
  {
    name: 'Upper B',
    exercises: [
      ex('Barbell_Incline_Bench_Press_-_Medium_Grip', 4, 6, 10, { restSeconds: 150 }),
      ex('Close-Grip_Front_Lat_Pulldown', 4, 8, 12),
      ex('Seated_Cable_Rows', 4, 8, 12),
      ex('Butterfly', 3, 10, 12),
      ex('Side_Lateral_Raise', 3, 10, 12, { dropSet: true, restSeconds: 90 }),
      ex('Hammer_Curls', 3, 8, 12, { superset: true }),
      ex('Cable_Rope_Overhead_Triceps_Extension', 3, 8, 12, { restSeconds: 90 }),
    ],
  },
  {
    name: 'Lower B',
    exercises: [
      ex('Leg_Press', 4, 8, 12, { restSeconds: 150 }),
      ex('Romanian_Deadlift', 2, 8, 10, { restSeconds: 150 }),
      ex('Barbell_Hip_Thrust', 3, 8, 12),
      ex('Split_Squat_with_Dumbbells', 3, 8, 12),
      ex('Seated_Leg_Curl', 3, 10, 12),
      ex('Leg_Extensions', 3, 10, 12, { restSeconds: 90 }),
      ex('Standing_Calf_Raises', 4, 8, 12, { restSeconds: 90 }),
      ex('Hanging_Leg_Raise', 3, 8, 12, { restSeconds: 90 }),
    ],
  },
];

/** Hard sets per muscle a list of exercises would give. */
export function plannedVolume(exercises: PlannedExercise[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const x of exercises) addVolume(out, x.exerciseId, x.sets);
  return out;
}

/** Muscles given too many hard sets in one session, the most loaded first. */
export function overloaded(volume: Record<string, number>): [muscle: string, sets: number][] {
  return Object.entries(volume).filter(([, n]) => n > MAX_SETS_PER_SESSION).sort((a, b) => b[1] - a[1]);
}

/** Routines in the order they entered the programme. */
export function programme(events: MizanEvent[]): Routine[] {
  const added = new Map<string, string>();
  for (const e of events) {
    if (e.type !== 'routine') continue;
    const first = added.get(e.payload.routineId);
    if (!first || e.occurredAt < first) added.set(e.payload.routineId, e.occurredAt);
  }
  return currentRoutines(events).sort((a, b) => (added.get(a.routineId) ?? '').localeCompare(added.get(b.routineId) ?? ''));
}

/**
 * The programme session a finished workout counts as: the one it followed, even when I saved it
 * as something else, so the order goes on. A free workout counts as the session it replaced.
 */
export const sessionRoutineId = (followed: string | null, replaced: string | null): string | null => followed ?? replaced;

/** Starting sessions not in my programme yet: none with that name, or with those exercises. */
export function missingSessions(routines: Routine[]): typeof UPPER_LOWER {
  const ids = (list: PlannedExercise[]) => list.map((x) => x.exerciseId).join();
  return UPPER_LOWER.filter((s) => !routines.some((r) => r.name === s.name || ids(r.exercises) === ids(s.exercises)));
}

/** The session after the last one I finished, going round the programme. */
export function nextRoutine(events: MizanEvent[]): Routine | null {
  const list = programme(events);
  const last = buildWorkouts(events).find((w) => w.finished && list.some((r) => r.routineId === w.routineId));
  const i = list.findIndex((r) => r.routineId === last?.routineId);
  return list[(i + 1) % list.length] ?? null;
}

/**
 * What a finished session would look like in the programme. A free session keeps what was done;
 * one following a routine keeps its planned sets, so a set skipped today is not lost.
 */
export function sessionExercises(plan: PlannedExercise[], workout: Workout | null, free: boolean): PlannedExercise[] {
  let list = normalizePlan(plan);
  if (free) {
    for (let i = list.length - 1; i >= 0; i--) {
      if (hardSets(workout, list[i]?.exerciseId ?? '').length === 0) list = removeExercise(list, i);
    }
  }
  return list.map((x) => {
    const done = hardSets(workout, x.exerciseId);
    const last = done.at(-1);
    const dropped = Boolean(last && workout?.sets.some((s) => s.dropOf === last.setId));
    const sets = Math.min(10, free ? done.length : Math.max(x.sets, done.length));
    return { ...x, sets, ...(dropped ? { dropSet: true } : {}) };
  });
}

/** Whether a session changed its routine: exercises, order, sets, supersets, drop sets or rest. */
export function differsFromRoutine(exercises: PlannedExercise[], routine: Routine): boolean {
  const shape = (list: PlannedExercise[]) =>
    JSON.stringify(normalizePlan(list).map((x) => [x.exerciseId, x.sets, Boolean(x.superset), Boolean(x.dropSet), x.restSeconds ?? null]));
  return shape(exercises) !== shape(routine.exercises);
}
