import exerciseLibrary from './data/exercises.json';
import type { MizanEvent, Routine } from './events';

/** Training maths: workouts, PRs, progression, weekly volume, plates. Pure. */

export interface Exercise {
  id: string;
  name: string;
  equipment: string;
  category: string;
  mechanic: string | null;
  primary: string[];
  secondary: string[];
  image: string | null;
}

export const EXERCISES = exerciseLibrary as Exercise[];
const BY_ID = new Map(EXERCISES.map((e) => [e.id, e]));
export const exerciseById = (id: string): Exercise | null => BY_ID.get(id) ?? null;

export function searchExercises(query: string, limit = 30): Exercise[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return EXERCISES.filter((e) => e.category === 'strength').slice(0, limit);
  return EXERCISES.filter((e) => {
    const hay = `${e.name} ${e.equipment} ${e.primary.join(' ')}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  }).slice(0, limit);
}

export interface WorkoutSet {
  setId: string;
  workoutId: string;
  exerciseId: string;
  weightKg: number;
  reps: number;
  rir: number | null;
  warmup: boolean;
  at: string;
}

export interface Workout {
  workoutId: string;
  name: string | null;
  routineId: string | null;
  startedAt: string;
  finished: boolean;
  sets: WorkoutSet[];
}

/** Estimated one-rep max (Epley), counting reps in reserve as reps that were possible. */
export function e1rm(weightKg: number, reps: number, rir: number | null = 0): number {
  if (reps <= 0) return 0;
  const total = reps + (rir ?? 0);
  return Math.round(weightKg * (1 + (total === 1 ? 0 : total / 30)) * 10) / 10;
}

export function buildWorkouts(events: MizanEvent[]): Workout[] {
  const sorted = [...events].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  const sets = new Map<string, WorkoutSet>();
  const finishes = new Map<string, { name: string; routineId: string | null }>();
  for (const e of sorted) {
    if (e.type === 'workout_set') sets.set(e.payload.setId, { ...e.payload, at: sets.get(e.payload.setId)?.at ?? e.occurredAt });
    else if (e.type === 'set_delete') sets.delete(e.payload.setId);
    else if (e.type === 'workout_finish') finishes.set(e.payload.workoutId, { name: e.payload.name, routineId: e.payload.routineId });
  }
  const workouts = new Map<string, Workout>();
  for (const set of [...sets.values()].sort((a, b) => a.at.localeCompare(b.at))) {
    const w = workouts.get(set.workoutId) ?? { workoutId: set.workoutId, name: null, routineId: null, startedAt: set.at, finished: false, sets: [] };
    w.sets.push(set);
    workouts.set(set.workoutId, w);
  }
  for (const [id, f] of finishes) {
    const w = workouts.get(id);
    if (w) Object.assign(w, { name: f.name, routineId: f.routineId, finished: true });
  }
  return [...workouts.values()].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export function currentRoutines(events: MizanEvent[]): Routine[] {
  const routines = new Map<string, Routine>();
  for (const e of [...events].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))) {
    if (e.type === 'routine') routines.set(e.payload.routineId, e.payload);
    else if (e.type === 'routine_delete') routines.delete(e.payload.routineId);
  }
  return [...routines.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export interface ExerciseSession {
  workoutId: string;
  date: string;
  sets: WorkoutSet[];
  bestE1rm: number;
}

/** Working sets of one exercise grouped by workout, most recent first. */
export function exerciseHistory(workouts: Workout[], exerciseId: string): ExerciseSession[] {
  const out: ExerciseSession[] = [];
  for (const w of workouts) {
    const sets = w.sets.filter((s) => s.exerciseId === exerciseId && !s.warmup && s.reps > 0);
    if (sets.length === 0) continue;
    out.push({ workoutId: w.workoutId, date: w.startedAt.slice(0, 10), sets, bestE1rm: Math.max(...sets.map((s) => e1rm(s.weightKg, s.reps, s.rir))) });
  }
  return out;
}

export interface Records {
  heaviest: WorkoutSet | null;
  bestE1rm: { value: number; set: WorkoutSet } | null;
  mostVolumeSession: { volume: number; date: string } | null;
}

export function personalRecords(history: ExerciseSession[]): Records {
  let heaviest: WorkoutSet | null = null;
  let best: Records['bestE1rm'] = null;
  let mostVolume: Records['mostVolumeSession'] = null;
  for (const session of history) {
    const volume = session.sets.reduce((s, x) => s + x.weightKg * x.reps, 0);
    if (!mostVolume || volume > mostVolume.volume) mostVolume = { volume, date: session.date };
    for (const set of session.sets) {
      if (!heaviest || set.weightKg > heaviest.weightKg) heaviest = set;
      const v = e1rm(set.weightKg, set.reps, set.rir);
      if (!best || v > best.value) best = { value: v, set };
    }
  }
  return { heaviest, bestE1rm: best, mostVolumeSession: mostVolume };
}

export interface Suggestion {
  weightKg: number;
  reps: number;
  reason: string;
}

/**
 * Double progression: stay at a weight until every working set reaches the top of the rep
 * range with at least 1 rep in reserve, then add weight and go back to the bottom. If most
 * sets fell short of the range at 0 RIR, drop the weight ~5 %.
 */
export function suggestNext(last: ExerciseSession | undefined, range: { repMin: number; repMax: number }, increment = 2.5): Suggestion | null {
  if (!last) return null;
  const top = last.sets.reduce((a, b) => (b.weightKg > a.weightKg ? b : a));
  const atWeight = last.sets.filter((s) => s.weightKg === top.weightKg);
  const allTop = atWeight.every((s) => s.reps >= range.repMax && (s.rir === null || s.rir >= 1));
  const shortAtFailure = atWeight.filter((s) => s.reps < range.repMin && s.rir === 0).length > atWeight.length / 2;
  if (allTop) {
    return { weightKg: top.weightKg + increment, reps: range.repMin, reason: `All sets hit ${range.repMax} reps last time: add ${increment} kg.` };
  }
  if (shortAtFailure) {
    const lower = Math.max(0, Math.round((top.weightKg * 0.95) / increment) * increment);
    return { weightKg: lower, reps: range.repMin, reason: 'Most sets fell short at failure: lighten ~5% and rebuild.' };
  }
  const minReps = Math.min(...atWeight.map((s) => s.reps));
  return { weightKg: top.weightKg, reps: Math.min(Math.max(minReps + 1, range.repMin), range.repMax), reason: 'Same weight, aim for one more rep.' };
}

/**
 * Hard sets per muscle in a date range: each working set with RIR ≤ 4 (or not noted) counts 1
 * for primary muscles and 0.5 for secondary ones.
 */
export function weeklyVolume(workouts: Workout[], from: string, to: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const w of workouts) {
    for (const s of w.sets) {
      const day = s.at.slice(0, 10);
      if (day < from || day > to || s.warmup || s.reps === 0 || (s.rir !== null && s.rir > 4)) continue;
      const ex = exerciseById(s.exerciseId);
      if (!ex) continue;
      for (const m of ex.primary) out[m] = (out[m] ?? 0) + 1;
      for (const m of ex.secondary) out[m] = (out[m] ?? 0) + 0.5;
    }
  }
  return out;
}

const PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];

/** Plates per side for a barbell load; `rest` is what couldn't be matched. */
export function platesPerSide(totalKg: number, barKg = 20): { plates: number[]; rest: number } {
  let side = Math.max(0, (totalKg - barKg) / 2);
  const plates: number[] = [];
  for (const p of PLATES) {
    while (side >= p - 1e-9) {
      plates.push(p);
      side = Math.round((side - p) * 100) / 100;
    }
  }
  return { plates, rest: Math.round(side * 2 * 100) / 100 };
}
