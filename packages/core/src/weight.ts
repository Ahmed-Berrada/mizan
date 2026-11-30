import type { MizanEvent } from './events';
import { addDays, buildDays, dayCompleteness, localDate, type Targets } from './nutrition';

/**
 * Weight trend and adaptive expenditure (MacroFactor-style), with personal data quality:
 * weigh-in outliers are flagged and skipped, incomplete food days are left out.
 */

export interface WeighIn {
  date: string;
  kg: number;
  /** Flagged by the Hampel filter (typo, water spike); kept but not used for the trend. */
  outlier: boolean;
}

export interface TrendPoint {
  date: string;
  kg: number | null;
  trend: number;
  outlier: boolean;
}

/** One weigh-in per day: the first of the day (usually the morning one). */
export function weighIns(events: MizanEvent[]): WeighIn[] {
  const byDay = new Map<string, { at: string; kg: number }>();
  for (const e of events) {
    if (e.type !== 'weight') continue;
    const date = localDate(new Date(e.occurredAt));
    const current = byDay.get(date);
    if (!current || e.occurredAt < current.at) byDay.set(date, { at: e.occurredAt, kg: e.payload.kg });
  }
  const list = [...byDay.entries()].map(([date, v]) => ({ date, kg: v.kg, outlier: false })).sort((a, b) => a.date.localeCompare(b.date));
  return hampel(list);
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
};

/**
 * Hampel filter over a centred window of 7 weigh-ins: a point more than 3 robust SDs from the
 * window median, and more than 1 kg away, is an outlier.
 */
export function hampel(list: WeighIn[], half = 3, k = 3, minKg = 1): WeighIn[] {
  return list.map((w, i) => {
    const window = list.slice(Math.max(0, i - half), i + half + 1).map((x) => x.kg);
    if (window.length < 4) return w;
    const med = median(window);
    const mad = median(window.map((x) => Math.abs(x - med)));
    const diff = Math.abs(w.kg - med);
    return { ...w, outlier: diff > minKg && diff > k * 1.4826 * mad };
  });
}

/** Daily exponentially smoothed trend (alpha 0.1), carried across days without a weigh-in. */
export function trendSeries(list: WeighIn[], alpha = 0.1): TrendPoint[] {
  const valid = list.filter((w) => !w.outlier);
  const first = valid[0];
  if (!first) return [];
  const byDate = new Map(list.map((w) => [w.date, w]));
  const last = list[list.length - 1]?.date ?? first.date;
  const out: TrendPoint[] = [];
  let trend = first.kg;
  for (let d = first.date; d <= last; d = addDays(d, 1)) {
    const w = byDate.get(d);
    if (w && !w.outlier) trend = trend + alpha * (w.kg - trend);
    out.push({ date: d, kg: w?.kg ?? null, trend: Math.round(trend * 100) / 100, outlier: w?.outlier ?? false });
  }
  return out;
}

export const KCAL_PER_KG = 7700;

export interface Profile {
  sex: 'male' | 'female';
  birthYear: number;
  heightCm: number;
  activity: number;
}

/** Mifflin-St Jeor resting expenditure × activity: the starting guess. */
export function initialExpenditure(profile: Profile, kg: number, year: number): number {
  const age = year - profile.birthYear;
  const bmr = 10 * kg + 6.25 * profile.heightCm - 5 * age + (profile.sex === 'male' ? 5 : -161);
  return Math.round(bmr * profile.activity);
}

export interface ExpenditureEstimate {
  kcal: number | null;
  /** Share of the estimate coming from my own data (0 = pure guess, 1 = fully data-driven). */
  dataWeight: number;
  window: { from: string; to: string };
  completeDays: number;
  excludedDays: number;
  outliers: number;
  trendChangeKg: number | null;
  averageIntake: number | null;
}

/**
 * Energy balance over the last `days`: expenditure = average intake on complete days −
 * trend change × 7,700 kcal/kg ÷ days. Blended with the starting guess until there are 14+
 * complete days.
 */
export function estimateExpenditure(events: MizanEvent[], today: string, options: { days?: number; prior?: number | null } = {}): ExpenditureEstimate {
  const days = options.days ?? 21;
  const from = addDays(today, -days);
  const to = addDays(today, -1);
  const series = trendSeries(weighIns(events));
  const start = series.find((p) => p.date === from) ?? series.find((p) => p.date > from);
  const end = [...series].reverse().find((p) => p.date <= to);
  const foodDays = buildDays(events);
  const prior = options.prior ?? null;

  let intakeSum = 0;
  let completeDays = 0;
  let excludedDays = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const day = foodDays.get(d);
    if (day && dayCompleteness(day, prior) === 'complete') {
      intakeSum += day.totals.kcal;
      completeDays += 1;
    } else {
      excludedDays += 1;
    }
  }
  const outliers = weighIns(events).filter((w) => w.outlier && w.date >= from && w.date <= to).length;
  const span = start && end ? (new Date(`${end.date}T12:00:00`).getTime() - new Date(`${start.date}T12:00:00`).getTime()) / 86_400_000 : 0;
  const base = { window: { from, to }, completeDays, excludedDays, outliers };

  if (completeDays < 5 || !start || !end || span < 7) {
    return { ...base, kcal: prior, dataWeight: 0, trendChangeKg: null, averageIntake: completeDays ? Math.round(intakeSum / completeDays) : null };
  }
  const averageIntake = intakeSum / completeDays;
  const change = end.trend - start.trend;
  const fromData = averageIntake - (change * KCAL_PER_KG) / span;
  const dataWeight = Math.min(completeDays / 14, 1);
  const kcal = prior === null ? fromData : dataWeight * fromData + (1 - dataWeight) * prior;
  return {
    ...base,
    kcal: Math.round(kcal),
    dataWeight: Math.round(dataWeight * 100) / 100,
    trendChangeKg: Math.round(change * 100) / 100,
    averageIntake: Math.round(averageIntake),
  };
}

export interface CheckIn {
  targets: Targets;
  expenditure: number;
  change: number;
  notes: string[];
}

/**
 * Weekly check-in: new targets = expenditure + goal rate × 7,700 / 7, moved at most 300 kcal
 * from the current target, never below 1,200 kcal. Protein 1.8 g/kg trend weight, fat at
 * least 0.7 g/kg, carbs fill the rest.
 */
export function weeklyCheckIn(input: { expenditure: number; ratePerWeekKg: number; trendKg: number; current: Targets | null }): CheckIn {
  const { expenditure, ratePerWeekKg, trendKg, current } = input;
  const notes: string[] = [];
  let kcal = expenditure + (ratePerWeekKg * KCAL_PER_KG) / 7;
  if (current && Math.abs(kcal - current.kcal) > 300) {
    kcal = current.kcal + Math.sign(kcal - current.kcal) * 300;
    notes.push('Change limited to 300 kcal this week; the rest follows next week if the data confirms it.');
  }
  if (kcal < 1200) {
    kcal = 1200;
    notes.push('Kept at 1,200 kcal minimum.');
  }
  kcal = Math.round(kcal / 10) * 10;
  const protein = Math.round(trendKg * 1.8);
  const fat = Math.max(Math.round(trendKg * 0.7), Math.round((kcal * 0.2) / 9));
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  return { targets: { kcal, protein, carbs, fat }, expenditure, change: current ? kcal - current.kcal : 0, notes };
}

function latest(events: MizanEvent[], type: MizanEvent['type']): MizanEvent | null {
  let found: MizanEvent | null = null;
  for (const e of events) if (e.type === type && (!found || e.occurredAt > found.occurredAt)) found = e;
  return found;
}

export function latestProfile(events: MizanEvent[]): Profile | null {
  const e = latest(events, 'profile');
  return e?.type === 'profile' ? e.payload : null;
}

export function latestGoal(events: MizanEvent[]): { ratePerWeekKg: number } | null {
  const e = latest(events, 'goal');
  return e?.type === 'goal' ? e.payload : null;
}
