import type { MizanEvent } from './events';
import { totalVolume, weeklyVolume, type Workout } from './training';

/** What a workout adds up to, for its header and its history. Pure. */

export interface MuscleShare {
  muscle: string;
  /** Hard sets: 1 when the muscle leads the exercise, 0.5 when it helps. */
  sets: number;
  /** Part of the whole session, 0 to 1. */
  share: number;
}

/** Muscles worked, the most worked first. */
export function muscleSplit(workout: Workout): MuscleShare[] {
  const sets = Object.entries(weeklyVolume([workout], '0000-01-01', '9999-12-31'));
  const total = sets.reduce((n, [, x]) => n + x, 0);
  return sets.map(([muscle, n]) => ({ muscle, sets: n, share: n / total })).sort((a, b) => b.sets - a.sets || a.muscle.localeCompare(b.muscle));
}

/** The split on the body map: strong from half of the most worked muscle. */
export function splitOnMap(split: MuscleShare[]): { primary: string[]; secondary: string[] } {
  const half = (split[0]?.sets ?? 0) / 2;
  const names = (keep: (x: MuscleShare) => boolean) => split.filter(keep).map((x) => x.muscle);
  return { primary: names((x) => x.sets >= half), secondary: names((x) => x.sets < half) };
}

export interface WorkoutSummary {
  sets: number;
  volumeKg: number;
  /** null when unknown: finished before the app noted when a session is opened, with a single set. */
  minutes: number | null;
}

/** A finish pressed long after the last set (forgotten open) doesn't count: at most this much after it. */
const TAIL_MINUTES = 30;

/** First and last moment of a workout, in ms. */
export function workoutSpan(workout: Workout): { from: number; to: number } {
  const last = Date.parse(workout.sets.at(-1)?.at ?? workout.startedAt);
  return { from: Date.parse(workout.startedAt), to: workout.endedAt ? Math.min(Date.parse(workout.endedAt), last + TAIL_MINUTES * 60_000) : last };
}

export function workoutSummary(workout: Workout): WorkoutSummary {
  const { from, to } = workoutSpan(workout);
  const minutes = Math.round((to - from) / 60_000);
  return { sets: workout.sets.filter((s) => !s.warmup && !s.dropOf).length, volumeKg: Math.round(totalVolume(workout)), minutes: minutes > 0 ? minutes : null };
}

/** My notes of one workout, by exercise. */
export function exerciseNotes(events: MizanEvent[], workoutId: string): Record<string, string> {
  const notes: Record<string, string> = {};
  for (const e of [...events].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))) {
    if (e.type !== 'exercise_note' || e.payload.workoutId !== workoutId) continue;
    if (e.payload.text) notes[e.payload.exerciseId] = e.payload.text;
    else delete notes[e.payload.exerciseId];
  }
  return notes;
}

export type WorkoutHealth = Omit<Extract<MizanEvent, { type: 'workout_health' }>['payload'], 'workoutId'>;

/** What the watch measured during a workout, or null. */
export function workoutHealthOf(events: MizanEvent[], workoutId: string): WorkoutHealth | null {
  let last: { at: string; health: WorkoutHealth } | null = null;
  for (const e of events) {
    if (e.type !== 'workout_health' || e.payload.workoutId !== workoutId || (last && e.occurredAt < last.at)) continue;
    const { workoutId: _, ...health } = e.payload;
    last = { at: e.occurredAt, health };
  }
  return last?.health ?? null;
}

/** RPE: how hard a set was, out of 10. 10 = nothing left, 8 = two more reps were possible. */
export const rpeOf = (rir: number): number => 10 - rir;
export const RPE_CHOICES = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10] as const;
