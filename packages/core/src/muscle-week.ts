import { exerciseById, exerciseName, weeklyVolume, type Workout } from './training';

/** What each muscle did over some days, for the body one can touch. Pure. */

/** 1 a little, 2 a fair amount, 3 enough to grow: from 10 hard sets a week. */
export type WorkLevel = 1 | 2 | 3;

export function workLevels(volume: Record<string, number>): Record<string, WorkLevel> {
  return Object.fromEntries(Object.entries(volume).map(([muscle, sets]) => [muscle, sets >= 10 ? 3 : sets >= 5 ? 2 : 1]));
}

export interface MuscleWeek {
  sets: number;
  /** Exercises that worked it, the most useful first. */
  exercises: { id: string; name: string; sets: number }[];
}

/** Same count as the weekly volume: 1 per hard set when the muscle leads, 0.5 when it helps. */
export function muscleWeek(workouts: Workout[], muscle: string, from: string, to: string): MuscleWeek {
  const ids = [...new Set(workouts.flatMap((w) => w.sets.map((s) => s.exerciseId)))];
  const exercises = ids.flatMap((id) => {
    const exercise = exerciseById(id);
    const only = workouts.map((w) => ({ ...w, sets: w.sets.filter((s) => s.exerciseId === id) }));
    const sets = weeklyVolume(only, from, to)[muscle] ?? 0;
    return exercise && sets > 0 ? [{ id, name: exerciseName(exercise), sets }] : [];
  });
  return { sets: exercises.reduce((n, x) => n + x.sets, 0), exercises: exercises.sort((a, b) => b.sets - a.sets || a.name.localeCompare(b.name)) };
}
