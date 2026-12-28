import type { MizanEvent } from './events';
import { addDays, buildDays, currentTargets, dayCompleteness, localDate, targetsAsOf, type DayStatus, type Targets } from './nutrition';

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

/**
 * One weigh-in per local day. Typing it again is a correction, so the last manual one wins;
 * manual ones win over imported ones; among imported ones, the first (usually the morning).
 */
export function weighIns(events: MizanEvent[]): WeighIn[] {
  const byDay = new Map<string, { at: number; kg: number; manual: boolean }>();
  for (const e of events) {
    if (e.type !== 'weight') continue;
    const at = Date.parse(e.occurredAt);
    const manual = (e.payload.source ?? 'manual') === 'manual';
    const date = localDate(new Date(at));
    const current = byDay.get(date);
    const wins = !current || (manual ? !current.manual || at >= current.at : !current.manual && at < current.at);
    if (wins) byDay.set(date, { at, kg: e.payload.kg, manual });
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

const DAY_MS = 86_400_000;
const dayNumber = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / DAY_MS);

/**
 * Exponentially smoothed trend (alpha 0.1 per elapsed day), carried across days without a
 * weigh-in: after a gap the next weigh-in counts more, so weekly weigh-ins don't lag for months.
 */
export function trendSeries(list: WeighIn[], alpha = 0.1): TrendPoint[] {
  const valid = list.filter((w) => !w.outlier);
  const first = valid[0];
  if (!first) return [];
  const byDate = new Map(list.map((w) => [w.date, w]));
  const last = list[list.length - 1]?.date ?? first.date;
  const out: TrendPoint[] = [];
  let trend = first.kg;
  let lastValid = first.date;
  for (let d = first.date; d <= last; d = addDays(d, 1)) {
    const w = byDate.get(d);
    if (w && !w.outlier) {
      const elapsed = dayNumber(d) - dayNumber(lastValid);
      trend += (1 - (1 - alpha) ** elapsed) * (w.kg - trend);
      lastValid = d;
    }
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

/**
 * The one answer to "is this day fully logged?", for the journal, the expenditure estimate and
 * the habits. A day is expected to reach half of the calorie target in force that day, or half
 * of the starting guess when no target was ever set. Pass events of types food_entry,
 * food_entry_delete, day_status, targets, profile and weight.
 */
export function dayStatusFor(events: MizanEvent[]): (date: string) => DayStatus {
  const days = buildDays(events);
  const targets = events.filter((e) => e.type === 'targets');
  let guess: number | null | undefined;
  const startingGuess = (date: string): number | null => {
    if (guess === undefined) {
      const profile = latestProfile(events);
      const kg = profile ? trendSeries(weighIns(events)).at(-1)?.trend : undefined;
      guess = profile && kg ? initialExpenditure(profile, kg, Number(date.slice(0, 4))) : null;
    }
    return guess;
  };
  return (date) => {
    const day = days.get(date);
    if (!day) return 'incomplete';
    return dayCompleteness(day, targetsAsOf(targets, date)?.kcal ?? startingGuess(date));
  };
}

export interface ExpenditureEstimate {
  kcal: number | null;
  /**
   * Share of the estimate coming from my own data (0 = pure guess, 1 = fully data-driven). It
   * grows with the complete days and with the number and spread of the weigh-ins.
   */
  dataWeight: number;
  window: { from: string; to: string };
  completeDays: number;
  excludedDays: number;
  outliers: number;
  trendChangeKg: number | null;
  averageIntake: number | null;
}

/** Theil–Sen: the median slope over all pairs of points. A few odd points can't move it. */
function robustSlope(points: { x: number; y: number }[]): number {
  const slopes: number[] = [];
  points.forEach((a, i) => {
    for (const b of points.slice(i + 1)) slopes.push((b.y - a.y) / (b.x - a.x));
  });
  return median(slopes);
}

/** Complete days and weigh-in spread (√Σ(x − x̄)², in days) from which my data stands alone. */
const FULL_COMPLETE_DAYS = 14;
/** 25 ≈ 20 daily weigh-ins: with ±0.5 kg of water noise, the slope is then known to ±150 kcal. */
const FULL_SPREAD = 25;
const MIN_WEIGH_INS = 3;
const MIN_COMPLETE_DAYS = 5;
const MIN_SPAN_DAYS = 7;

/**
 * Energy balance over the last `days` days (and this morning's weigh-in). Between the first and
 * last weigh-ins, weight = start + (food eaten − expenditure × days) ÷ 7,700. Subtracting the
 * food leaves a straight line whose slope is the expenditure, fitted on the weigh-ins themselves
 * (a smoothed trend lags behind and would bias it). Incomplete days count as an average day.
 * Blended with the starting guess (`prior`) while the data is thin.
 */
export function estimateExpenditure(events: MizanEvent[], today: string, options: { days?: number; prior?: number | null } = {}): ExpenditureEstimate {
  const days = options.days ?? 28;
  const from = addDays(today, -days);
  const to = addDays(today, -1);
  const prior = options.prior ?? null;
  const inWindow = weighIns(events).filter((w) => w.date >= from && w.date <= today);
  const valid = inWindow.filter((w) => !w.outlier);
  const first = valid[0]?.date;
  const last = valid.at(-1)?.date;
  const foodDays = buildDays(events);
  const status = dayStatusFor(events);

  const intake = new Map<string, number>();
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (status(d) === 'complete') intake.set(d, foodDays.get(d)?.totals.kcal ?? 0);
  }
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const covered = first && last ? [...intake].filter(([d]) => d >= first && d < last).map(([, kcal]) => kcal) : [];
  const span = first && last ? dayNumber(last) - dayNumber(first) : 0;
  const base = { window: { from, to }, completeDays: intake.size, excludedDays: days - intake.size, outliers: inWindow.length - valid.length };

  if (!first || !last || covered.length < MIN_COMPLETE_DAYS || valid.length < MIN_WEIGH_INS || span < MIN_SPAN_DAYS) {
    return { ...base, kcal: prior, dataWeight: 0, trendChangeKg: null, averageIntake: intake.size ? Math.round(mean([...intake.values()])) : null };
  }

  const averageIntake = mean(covered);
  // Food eaten above or below the average, accumulated up to the morning of each day.
  const surplus = new Map<string, number>();
  let total = 0;
  for (let d = first; d <= last; d = addDays(d, 1)) {
    surplus.set(d, total);
    total += (intake.get(d) ?? averageIntake) - averageIntake;
  }
  const points = valid.map((w) => ({ x: dayNumber(w.date) - dayNumber(first), y: w.kg - (surplus.get(w.date) ?? 0) / KCAL_PER_KG }));
  const slope = robustSlope(points);
  const fromData = averageIntake - slope * KCAL_PER_KG;

  const centre = mean(points.map((p) => p.x));
  const spread = Math.sqrt(points.reduce((s, p) => s + (p.x - centre) ** 2, 0));
  const dataWeight = Math.min(covered.length / FULL_COMPLETE_DAYS, 1) * Math.min(spread / FULL_SPREAD, 1);
  const kcal = prior === null ? fromData : dataWeight * fromData + (1 - dataWeight) * prior;
  return {
    ...base,
    kcal: Math.round(kcal),
    dataWeight: Math.round(dataWeight * 100) / 100,
    trendChangeKg: Math.round(slope * span * 100) / 100,
    averageIntake: Math.round(averageIntake),
  };
}

export interface CheckIn {
  targets: Targets;
  expenditure: number;
  change: number;
  notes: string[];
}

export interface CheckInInput {
  expenditure: number;
  ratePerWeekKg: number;
  trendKg: number;
  current: Targets | null;
  /**
   * Targets in force 7 days ago (`targetsAsOf(events, addDays(today, -7))`). The weekly limit
   * is measured from them, so applying the check-in twice doesn't move the target twice.
   */
  weekAgo?: Targets | null;
  sex?: Profile['sex'] | null;
  /** Mifflin-St Jeor guess, to spot an estimate that is too far from it. */
  startingGuess?: number | null;
}

const MAX_WEEKLY_CHANGE = 300;
const MIN_KCAL = { male: 1500, female: 1200 };

/**
 * Weekly check-in: new targets = expenditure + goal rate × 7,700 / 7, at most 300 kcal from the
 * target of a week ago, never below 1,500 kcal (men) or 1,200 kcal (women, or sex unknown).
 * Protein 1.8 g/kg trend weight (at most 40 % of calories), fat 0.7 g/kg (1 g/kg when gaining)
 * and at least 20 % of calories (at most 35 %), carbs fill the rest, so the macros always add up to the calories.
 */
export function weeklyCheckIn(input: CheckInInput): CheckIn {
  const { expenditure, ratePerWeekKg, trendKg, current, startingGuess } = input;
  const reference = input.weekAgo ?? current;
  const notes: string[] = [];
  let kcal = Math.round((expenditure + (ratePerWeekKg * KCAL_PER_KG) / 7) / 10) * 10;
  if (reference && Math.abs(kcal - reference.kcal) > MAX_WEEKLY_CHANGE) {
    kcal = reference.kcal + Math.sign(kcal - reference.kcal) * MAX_WEEKLY_CHANGE;
    notes.push('Change limited to 300 kcal this week; the rest follows next week if the data confirms it.');
  }
  const floor = input.sex ? MIN_KCAL[input.sex] : MIN_KCAL.female;
  if (kcal < floor) {
    kcal = floor;
    notes.push(`Kept at ${floor.toLocaleString('en-US')} kcal minimum.`);
  }
  if (startingGuess && Math.abs(expenditure - startingGuess) > 0.25 * startingGuess) {
    notes.push(
      expenditure < startingGuess
        ? `Your estimated expenditure (${expenditure} kcal) is far below the starting guess (${startingGuess} kcal): the food log is probably incomplete.`
        : `Your estimated expenditure (${expenditure} kcal) is far above the starting guess (${startingGuess} kcal): check your weigh-ins, food log and profile.`,
    );
  }
  const protein = Math.round(Math.min(trendKg * 1.8, (kcal * 0.4) / 4));
  const fat = Math.round(Math.min(Math.max(trendKg * (ratePerWeekKg > 0 ? 1 : 0.7), (kcal * 0.2) / 9), (kcal * 0.35) / 9));
  const carbs = Math.round((kcal - protein * 4 - fat * 9) / 4);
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

export interface Goal {
  ratePerWeekKg: number;
  /** Gain as a share of body weight per week (0.5 = 0.5 %); wins over `ratePerWeekKg`. */
  ratePercent?: number | undefined;
  targetKg?: number | undefined;
}

export function latestGoal(events: MizanEvent[]): Goal | null {
  const e = latest(events, 'goal');
  return e?.type === 'goal' ? e.payload : null;
}

/** The rate to aim for at this weight, in kg a week: 0 once the target weight is reached. */
export function goalRate(goal: Goal, trendKg: number): number {
  const rate = goal.ratePercent === undefined ? goal.ratePerWeekKg : Math.round(trendKg * goal.ratePercent) / 100;
  const { targetKg } = goal;
  if (targetKg !== undefined && (rate > 0 ? trendKg >= targetKg : trendKg <= targetKg)) return 0;
  return rate;
}

/** Whole weeks until the target weight, or null when the goal has no target or never gets there. */
export function weeksToTarget(goal: Goal, trendKg: number): number | null {
  const { targetKg, ratePercent } = goal;
  if (targetKg === undefined) return null;
  const rate = goalRate(goal, trendKg);
  if (rate === 0) return goal.ratePercent || goal.ratePerWeekKg ? 0 : null;
  if ((targetKg - trendKg) / rate < 0) return null;
  // A share of body weight compounds: each week adds a little more than the one before.
  if (ratePercent) return Math.ceil(Math.log(targetKg / trendKg) / Math.log(1 + ratePercent / 100));
  return Math.ceil((targetKg - trendKg) / rate);
}

export interface Plan {
  profile: Profile | null;
  goal: Goal | null;
  trendKg: number | null;
  /** Expenditure guessed from the profile, or the current target without a profile. */
  prior: number | null;
  estimate: ExpenditureEstimate;
  checkIn: CheckIn | null;
}

/**
 * Everything the screens need to say "eat this much": pass events of types weight, food_entry,
 * food_entry_delete, day_status, targets, profile and goal.
 */
export function planFor(events: MizanEvent[], today: string): Plan {
  const profile = latestProfile(events);
  const goal = latestGoal(events);
  const targets = currentTargets(events);
  const trendKg = trendSeries(weighIns(events)).at(-1)?.trend ?? null;
  const prior = profile && trendKg ? initialExpenditure(profile, trendKg, Number(today.slice(0, 4))) : (targets?.kcal ?? null);
  const estimate = estimateExpenditure(events, today, { prior });
  // The weekly limit starts from last week's targets, or from the day the goal changed if later:
  // measured from the old goal's targets, it would undo the new ones.
  const goalSetAt = latest(events, 'goal')?.occurredAt;
  const goalDay = goalSetAt ? localDate(new Date(goalSetAt)) : '';
  const weekAgo = addDays(today, -7);
  const checkIn =
    estimate.kcal && goal && trendKg
      ? weeklyCheckIn({
          expenditure: estimate.kcal,
          ratePerWeekKg: goalRate(goal, trendKg),
          trendKg,
          current: targets,
          weekAgo: targetsAsOf(events, goalDay > weekAgo ? goalDay : weekAgo),
          sex: profile?.sex ?? null,
          startingGuess: prior,
        })
      : null;
  return { profile, goal, trendKg, prior, estimate, checkIn };
}

/** Targets for a new profile or goal: the weekly limit protects a running plan, not a new one. */
export function startingTargets(profile: Profile, goal: Goal, kg: number, year: number, expenditure?: number | null): Targets {
  return weeklyCheckIn({
    expenditure: expenditure ?? initialExpenditure(profile, kg, year),
    ratePerWeekKg: goalRate(goal, kg),
    trendKg: kg,
    current: null,
    sex: profile.sex,
  }).targets;
}
