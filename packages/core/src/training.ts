import frenchNames from './data/exercise-names.fr.json';
import exerciseLibrary from './data/exercises.json';
import type { MizanEvent, Routine } from './events';
import { WORDS } from './fr';
import { language, num, t } from './i18n';
import { localDate } from './nutrition';

/** Training maths: workouts, PRs, progression, weekly volume, plates. Pure. */

export interface Exercise {
  id: string;
  name: string;
  equipment: string;
  category: string;
  mechanic: string | null;
  primary: string[];
  secondary: string[];
}

export const EXERCISES = exerciseLibrary as Exercise[];
const BY_ID = new Map(EXERCISES.map((e) => [e.id, e]));
export const exerciseById = (id: string): Exercise | null => BY_ID.get(id) ?? null;

const FRENCH_NAMES = new Map(Object.entries(frenchNames));
/** The French name when the language is French and there is one, else the library's. */
export const exerciseName = (e: Pick<Exercise, 'id' | 'name'>): string => (language() === 'fr' ? (FRENCH_NAMES.get(e.id) ?? e.name) : e.name);

/** Lower case, without accents or typographic apostrophes: how names are typed. */
const plain = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/’/g, "'").toLowerCase();
const french = (word: string) => WORDS[word] ?? word;
/** Other words people type for a muscle, in both languages. */
const ALSO: Readonly<Record<string, string>> = {
  abdominals: 'abs core abdos sangle',
  chest: 'pecs poitrine',
  shoulders: 'delts deltoides epaule',
  quadriceps: 'quads legs cuisses jambes',
  hamstrings: 'legs ischios cuisses jambes',
  glutes: 'legs fesses jambes',
  calves: 'legs jambes',
  lats: 'back dos dorsaux',
  'middle back': 'back dos',
  'lower back': 'back dos lombaires',
  traps: 'back dos trapezes',
};
const also = (e: Exercise) => e.primary.map((m) => ALSO[m] ?? '').join(' ');
const SEARCHED = EXERCISES.map((e) => ({
  exercise: e,
  en: plain(`${e.name} ${e.equipment} ${e.primary.join(' ')} ${also(e)}`),
  fr: plain(`${FRENCH_NAMES.get(e.id) ?? e.name} ${french(e.equipment)} ${e.primary.map(french).join(' ')} ${also(e)}`),
}));

/**
 * Matches in the language of the app first, then those found by the other language. In each group,
 * `preferred` ones (those with a drawing) come first.
 */
export function searchExercises(query: string, limit = 30, preferred: (id: string) => boolean = () => false): Exercise[] {
  const ranked = (list: Exercise[]) => [...list.filter((e) => preferred(e.id)), ...list.filter((e) => !preferred(e.id))];
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return ranked(EXERCISES.filter((e) => e.category === 'strength')).slice(0, limit);
  const matches = (lang: 'en' | 'fr') => SEARCHED.filter((s) => words.every((w) => s[lang].includes(w))).map((s) => s.exercise);
  const [first, then] = language() === 'fr' ? (['fr', 'en'] as const) : (['en', 'fr'] as const);
  return [...new Set([...ranked(matches(first)), ...ranked(matches(then))])].slice(0, limit);
}

export interface WorkoutSet {
  setId: string;
  workoutId: string;
  exerciseId: string;
  weightKg: number;
  reps: number;
  rir: number | null;
  warmup: boolean;
  /** Routine being followed when the set was logged (absent on older events). */
  routineId?: string | null;
  /** Lighter step of a drop set: the setId of its first step. */
  dropOf?: string;
  at: string;
}

export interface Workout {
  workoutId: string;
  name: string | null;
  routineId: string | null;
  startedAt: string;
  /** When it was finished the first time, null while it runs. */
  endedAt: string | null;
  finished: boolean;
  sets: WorkoutSet[];
}

/** Beyond this many reps (done + in reserve), 1RM formulas are guesswork. */
const MAX_E1RM_REPS = 12;
export const reliableE1rm = (s: Pick<WorkoutSet, 'weightKg' | 'reps' | 'rir'>) => s.weightKg > 0 && s.reps > 0 && s.reps + (s.rir ?? 0) <= MAX_E1RM_REPS;

/**
 * Estimated one-rep max (Epley), counting reps in reserve as reps that were possible. Longer
 * sets count as 12 reps: a safe minimum instead of a wild extrapolation.
 */
export function e1rm(weightKg: number, reps: number, rir: number | null = 0): number {
  if (reps <= 0) return 0;
  const total = Math.min(reps + (rir ?? 0), MAX_E1RM_REPS);
  return Math.round(weightKg * (1 + (total === 1 ? 0 : total / 30)) * 10) / 10;
}

/** A drop set whose first step was deleted: its earliest remaining step takes its place. */
function adoptOrphanSteps(ordered: WorkoutSet[], byId: Map<string, WorkoutSet>): void {
  const heads = new Map<string, string>();
  for (const [i, set] of ordered.entries()) {
    if (!set.dropOf) continue;
    const head = byId.get(set.dropOf);
    if (head && head.workoutId === set.workoutId && head.exerciseId === set.exerciseId) continue;
    const key = `${set.workoutId} ${set.exerciseId} ${set.dropOf}`;
    const adopted = heads.get(key);
    const { dropOf: _gone, ...alone } = set;
    ordered[i] = adopted ? { ...set, dropOf: adopted } : alone;
    if (!adopted) heads.set(key, set.setId);
  }
}

/** Replay sets into workouts. The same setId again replaces the set and keeps its place. */
export function buildWorkouts(events: MizanEvent[]): Workout[] {
  const sorted = [...events].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  const sets = new Map<string, WorkoutSet>();
  const finishes = new Map<string, { name: string; routineId: string | null; startedAt?: string; endedAt: string }>();
  for (const e of sorted) {
    if (e.type === 'workout_set') sets.set(e.payload.setId, { ...e.payload, at: sets.get(e.payload.setId)?.at ?? e.occurredAt });
    else if (e.type === 'set_delete') sets.delete(e.payload.setId);
    else if (e.type === 'workout_finish') {
      const first = finishes.get(e.payload.workoutId);
      const startedAt = e.payload.startedAt ?? first?.startedAt;
      finishes.set(e.payload.workoutId, { name: e.payload.name, routineId: e.payload.routineId, endedAt: first?.endedAt ?? e.occurredAt, ...(startedAt ? { startedAt } : {}) });
    }
  }
  const workouts = new Map<string, Workout>();
  const ordered = [...sets.values()].sort((a, b) => a.at.localeCompare(b.at));
  adoptOrphanSteps(ordered, sets);
  for (const set of ordered) {
    const w = workouts.get(set.workoutId) ?? { workoutId: set.workoutId, name: null, routineId: null, startedAt: set.at, endedAt: null, finished: false, sets: [] };
    w.sets.push(set);
    w.routineId = set.routineId ?? w.routineId;
    workouts.set(set.workoutId, w);
  }
  for (const [id, f] of finishes) {
    const w = workouts.get(id);
    if (!w) continue;
    Object.assign(w, { name: f.name, routineId: f.routineId ?? w.routineId, finished: true, endedAt: f.endedAt });
    // Never later than the first set, whatever the phone's clock said.
    if (f.startedAt && Date.parse(f.startedAt) < Date.parse(w.startedAt)) w.startedAt = f.startedAt;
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
  /** One per hard set: the lighter steps of a drop set are in `drops`. */
  sets: WorkoutSet[];
  /** Lighter steps of drop sets: their kilos count, records and progression ignore them. */
  drops?: WorkoutSet[];
  /** From sets of 12 reps or fewer when there are any, else a safe minimum; 0 at bodyweight. */
  bestE1rm: number;
}

/** Working sets of one exercise grouped by workout, most recent first. */
export function exerciseHistory(workouts: Workout[], exerciseId: string): ExerciseSession[] {
  const out: ExerciseSession[] = [];
  for (const w of workouts) {
    const done = w.sets.filter((s) => s.exerciseId === exerciseId && !s.warmup && s.reps > 0);
    const sets = done.filter((s) => !s.dropOf);
    if (sets.length === 0) continue;
    const reliable = sets.filter(reliableE1rm);
    const best = Math.max(...(reliable.length > 0 ? reliable : sets).map((s) => e1rm(s.weightKg, s.reps, s.rir)));
    out.push({ workoutId: w.workoutId, date: localDate(new Date(w.startedAt)), sets, bestE1rm: best, drops: done.filter((s) => s.dropOf) });
  }
  return out;
}

/** A set with the day of its session. */
export type DatedSet = WorkoutSet & { date: string };

export interface Records {
  /** Weight records are null when only bodyweight sets (0 kg) were logged. */
  heaviest: DatedSet | null;
  /** From sets of 12 reps or fewer only. */
  bestE1rm: { value: number; set: DatedSet } | null;
  /** Kilos × reps of one set; drop set steps don't count. */
  bestSetVolume: { value: number; set: DatedSet } | null;
  /** All kilos of a session, drop set steps included. */
  mostVolumeSession: { volume: number; date: string } | null;
  /** Longest bodyweight set (0 kg), null when every set had a load. */
  mostReps: DatedSet | null;
  /** All reps of a session, drop set steps included. */
  mostTotalReps: { reps: number; date: string } | null;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
export const sessionVolume = (s: ExerciseSession): number => round1([...s.sets, ...(s.drops ?? [])].reduce((n, x) => n + x.weightKg * x.reps, 0));
export const sessionReps = (s: ExerciseSession): number => [...s.sets, ...(s.drops ?? [])].reduce((n, x) => n + x.reps, 0);

/** `history` as `exerciseHistory` gives it, most recent first. A tie keeps the day it was first done. */
export function personalRecords(history: ExerciseSession[]): Records {
  const out: Records = { heaviest: null, bestE1rm: null, bestSetVolume: null, mostVolumeSession: null, mostReps: null, mostTotalReps: null };
  for (const session of [...history].reverse()) {
    const { date } = session;
    const volume = sessionVolume(session);
    if (volume > (out.mostVolumeSession?.volume ?? 0)) out.mostVolumeSession = { volume, date };
    const reps = sessionReps(session);
    if (reps > (out.mostTotalReps?.reps ?? 0)) out.mostTotalReps = { reps, date };
    for (const done of session.sets) {
      const set = { ...done, date };
      if (set.weightKg === 0) {
        if (set.reps > (out.mostReps?.reps ?? 0)) out.mostReps = set;
        continue;
      }
      // At the same weight, more reps is the better record.
      const heaviest = out.heaviest;
      if (!heaviest || set.weightKg > heaviest.weightKg || (set.weightKg === heaviest.weightKg && set.reps > heaviest.reps)) out.heaviest = set;
      const one = e1rm(set.weightKg, set.reps, set.rir);
      if (reliableE1rm(set) && one > (out.bestE1rm?.value ?? 0)) out.bestE1rm = { value: one, set };
      const lifted = round1(set.weightKg * set.reps);
      if (lifted > (out.bestSetVolume?.value ?? 0)) out.bestSetVolume = { value: lifted, set };
    }
  }
  return out;
}

export interface Suggestion {
  weightKg: number;
  reps: number;
  reason: string;
}

/** Smallest sensible weight step (kg) for the equipment: light dumbbells go up 1 kg at a time. */
export function weightStep(equipment: string | null, weightKg: number): number {
  if (equipment === 'dumbbell') return weightKg < 10 ? 1 : 2;
  if (equipment === 'kettlebells') return 4;
  if (equipment === 'medicine ball') return 1;
  return 2.5;
}

/**
 * Double progression: stay at a weight until every planned set reaches the top of the rep range
 * with at least 1 rep in reserve, then add weight and go back to the bottom. If most sets fell
 * short of the range at 0 RIR, drop the weight ~5 % (at least one step). At bodyweight (0 kg)
 * progress is in reps only. `range.sets` is the number of planned sets; without it, the sets
 * done are taken as the plan. The step comes from the equipment unless `increment` is given.
 */
export function suggestNext(last: ExerciseSession | undefined, range: { repMin: number; repMax: number; sets?: number }, increment?: number): Suggestion | null {
  if (!last || last.sets.length === 0) return null;
  const top = last.sets.reduce((a, b) => (b.weightKg > a.weightKg ? b : a));
  const weightKg = top.weightKg;
  const atWeight = last.sets.filter((s) => s.weightKg === weightKg);
  const planned = range.sets ?? atWeight.length;
  const allTop = atWeight.every((s) => s.reps >= range.repMax && (s.rir === null || s.rir >= 1));
  const allDone = atWeight.length >= planned;
  const shortAtFailure = atWeight.filter((s) => s.reps < range.repMin && s.rir === 0).length > atWeight.length / 2;
  const minReps = Math.min(...atWeight.map((s) => s.reps));

  if (allTop && !allDone) {
    return { weightKg, reps: range.repMax, reason: t('Only {done} of {planned} planned sets last time: do them all before moving up.', { done: atWeight.length, planned }) };
  }
  if (weightKg === 0) {
    if (shortAtFailure) return { weightKg, reps: minReps + 1, reason: t('Most sets fell short at failure: rest longer or pick an easier variation, and rebuild the reps.') };
    if (allTop) return { weightKg, reps: minReps + 1, reason: t('All sets hit {reps} reps last time: add a rep, or try a harder variation.', { reps: range.repMax }) };
    return { weightKg, reps: Math.max(minReps + 1, range.repMin), reason: t('Aim for one more rep.') };
  }

  const step = increment ?? weightStep(exerciseById(top.exerciseId)?.equipment ?? null, weightKg);
  const round = (kg: number) => Math.round(kg * 100) / 100;
  if (allTop) {
    return { weightKg: round(weightKg + step), reps: range.repMin, reason: t('All sets hit {reps} reps last time: add {kg} kg.', { reps: range.repMax, kg: num(step) }) };
  }
  if (shortAtFailure) {
    const lower = round(weightKg - Math.max(1, Math.round((weightKg * 0.05) / step)) * step);
    if (lower > 0) return { weightKg: lower, reps: range.repMin, reason: t('Most sets fell short at failure: lighten to {kg} kg and rebuild.', { kg: num(lower) }) };
    return { weightKg, reps: minReps + 1, reason: t('Most sets fell short at failure: keep this weight and rebuild the reps.') };
  }
  return { weightKg, reps: Math.min(Math.max(minReps + 1, range.repMin), range.repMax), reason: t('Same weight, aim for one more rep.') };
}

const NOT_HARD_SETS = new Set(['stretching', 'cardio']);

/** Adds `sets` hard sets of an exercise: 1 per set for primary muscles, 0.5 for secondary ones. */
export function addVolume(out: Record<string, number>, exerciseId: string, sets: number): void {
  const ex = exerciseById(exerciseId);
  if (!ex || sets <= 0 || NOT_HARD_SETS.has(ex.category)) return;
  for (const m of ex.primary) out[m] = (out[m] ?? 0) + sets;
  for (const m of ex.secondary) out[m] = (out[m] ?? 0) + sets / 2;
}

/**
 * Hard sets per muscle in a date range: each working set with RIR ≤ 4 (or not noted). A drop set
 * is one set. Stretching and cardio don't count. Days are local.
 */
export function weeklyVolume(workouts: Workout[], from: string, to: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const w of workouts) {
    for (const s of w.sets) {
      const day = localDate(new Date(s.at));
      if (day < from || day > to || s.warmup || s.dropOf || s.reps === 0 || (s.rir !== null && s.rir > 4)) continue;
      addVolume(out, s.exerciseId, 1);
    }
  }
  return out;
}

/** Kilos lifted in the working sets of a workout, drop set steps included. */
export const totalVolume = (w: Workout): number => w.sets.reduce((n, s) => (s.warmup ? n : n + s.weightKg * s.reps), 0);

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
