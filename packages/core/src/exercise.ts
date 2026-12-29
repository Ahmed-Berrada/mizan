import type { MizanEvent } from './events';
import { e1rm, reliableE1rm, sessionReps, sessionVolume, type ExerciseSession } from './training';

/** One exercise over time: its curve and my notes on it. Pure. */

export type CurveMeasure = 'weight' | 'e1rm' | 'setVolume' | 'volume' | 'maxReps' | 'reps';
export const LOADED_MEASURES = ['weight', 'e1rm', 'setVolume', 'volume', 'reps'] as const satisfies readonly CurveMeasure[];
export const BODYWEIGHT_MEASURES = ['maxReps', 'reps'] as const satisfies readonly CurveMeasure[];

/** No set ever had a load: kilos would only show zeros. */
export const isBodyweight = (history: ExerciseSession[]): boolean => history.length > 0 && history.every((s) => s.sets.every((x) => x.weightKg === 0));

/** What one session is worth for a measure; null when it has nothing to say about it. */
function sessionValue(session: ExerciseSession, measure: CurveMeasure): number | null {
  const best = (values: number[]) => (values.length > 0 ? Math.max(...values) : null);
  const loaded = session.sets.filter((s) => s.weightKg > 0);
  switch (measure) {
    case 'weight':
      return best(loaded.map((s) => s.weightKg));
    case 'e1rm':
      return best(loaded.filter(reliableE1rm).map((s) => e1rm(s.weightKg, s.reps, s.rir)));
    case 'setVolume':
      return best(loaded.map((s) => Math.round(s.weightKg * s.reps * 10) / 10));
    case 'volume':
      return sessionVolume(session) || null;
    case 'maxReps':
      return best(session.sets.filter((s) => s.weightKg === 0).map((s) => s.reps));
    case 'reps':
      return sessionReps(session);
  }
}

export interface CurvePoint {
  workoutId: string;
  date: string;
  value: number;
  /** Beat every session before it (the very first one has nothing to beat). */
  record: boolean;
}

/** One point per session, oldest first. */
export function curvePoints(history: ExerciseSession[], measure: CurveMeasure): CurvePoint[] {
  const out: CurvePoint[] = [];
  let top = 0;
  for (const session of [...history].reverse()) {
    const value = sessionValue(session, measure);
    if (value === null) continue;
    out.push({ workoutId: session.workoutId, date: session.date, value, record: out.length > 0 && value > top });
    top = Math.max(top, value);
  }
  return out;
}

export const CURVE_PERIODS = ['1w', '1m', '3m', '1y', 'all'] as const;
export type CurvePeriod = (typeof CURVE_PERIODS)[number];

/** The day before the first one of the period, or null for all time. A month is a calendar month. */
export function periodStart(today: string, period: CurvePeriod): string | null {
  if (period === 'all') return null;
  const [y = 0, m = 1, d = 1] = today.split('-').map(Number);
  if (period === '1w') return new Date(Date.UTC(y, m - 1, d - 7)).toISOString().slice(0, 10);
  const months = period === '1m' ? 1 : period === '3m' ? 3 : 12;
  // 31 March minus one month is the end of February, not early March.
  const lastDay = new Date(Date.UTC(y, m - months, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 - months, Math.min(d, lastDay))).toISOString().slice(0, 10);
}

export function inPeriod(points: CurvePoint[], today: string, period: CurvePeriod): CurvePoint[] {
  const start = periodStart(today, period);
  return start === null ? points : points.filter((p) => p.date > start);
}

/**
 * A readable axis: round marks, and a range at least a tenth of the values so that a small change
 * doesn't look like a leap. Never below zero.
 */
export function axisMarks(values: number[]): number[] {
  const low = Math.min(...values);
  const high = Math.max(...values);
  const span = Math.max(high - low, high * 0.1, 1);
  const middle = (low + high) / 2;
  const from = Math.max(0, middle - span / 2);
  const rough = span / 3;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * power).find((k) => k >= rough) ?? 10 * power;
  const marks: number[] = [];
  const end = Math.ceil((from + span) / step - 1e-9);
  for (let i = Math.floor(from / step + 1e-9); i <= end; i++) marks.push(Math.round(i * step * 100) / 100);
  return marks;
}

/** My standing note on an exercise, or ''. */
export function exerciseMemo(events: MizanEvent[], exerciseId: string): string {
  let latest: { at: string; text: string } | null = null;
  for (const e of events) {
    if (e.type === 'exercise_memo' && e.payload.exerciseId === exerciseId && (!latest || e.occurredAt >= latest.at)) latest = { at: e.occurredAt, text: e.payload.text };
  }
  return latest?.text ?? '';
}

/** What I wrote about an exercise in each workout, by workoutId. */
export function sessionNotes(events: MizanEvent[], exerciseId: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const e of [...events].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))) {
    if (e.type !== 'exercise_note' || e.payload.exerciseId !== exerciseId) continue;
    if (e.payload.text) out.set(e.payload.workoutId, e.payload.text);
    else out.delete(e.payload.workoutId);
  }
  return out;
}
