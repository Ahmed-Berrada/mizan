import { addDays } from './nutrition';
import { exerciseById, exerciseHistory, type Exercise, type Workout } from './training';

export interface StrengthTrend {
  exercise: Exercise;
  /** Best estimated one-rep max per session, oldest first. */
  points: { date: string; e1rm: number }[];
  latest: number;
  /** Against the first session of the window. */
  change: number;
}

/** The lifts done most often over the last weeks, compound ones first, with their estimated max. */
export function strengthTrends(workouts: Workout[], today: string, { days = 84, limit = 3 } = {}): StrengthTrend[] {
  const from = addDays(today, -days);
  const ids = new Set(workouts.flatMap((w) => w.sets.map((s) => s.exerciseId)));
  return [...ids]
    .flatMap((id): StrengthTrend[] => {
      const exercise = exerciseById(id);
      const points = exerciseHistory(workouts, id)
        .filter((s) => s.date >= from && s.date <= today && s.bestE1rm > 0)
        .map((s) => ({ date: s.date, e1rm: s.bestE1rm }))
        .sort((a, b) => a.date.localeCompare(b.date));
      const [first, last] = [points[0], points.at(-1)];
      if (!exercise || !first || !last || points.length < 2) return [];
      return [{ exercise, points, latest: last.e1rm, change: Math.round((last.e1rm - first.e1rm) * 10) / 10 }];
    })
    .sort((a, b) => Number(b.exercise.mechanic === 'compound') - Number(a.exercise.mechanic === 'compound') || b.points.length - a.points.length || b.latest - a.latest)
    .slice(0, limit);
}
