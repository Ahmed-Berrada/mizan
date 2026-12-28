import type { MizanEvent } from './events';
import { addDays, localDate } from './nutrition';

/** Sleep and activity from Apple Health / Health Connect, as context next to food and weight. */
export interface HealthDay {
  date: string;
  steps: number | null;
  activeKcal: number | null;
  sleepMinutes: number | null;
  restingHr: number | null;
  /** Falling asleep and waking up; null when the source doesn't say. */
  sleepStart: string | null;
  sleepEnd: string | null;
}

/** Latest import per day (a day is re-imported as it fills up). */
export function healthDays(events: MizanEvent[]): Map<string, HealthDay> {
  const latest = new Map<string, { at: string; day: HealthDay }>();
  for (const e of events) {
    if (e.type !== 'health_day') continue;
    const current = latest.get(e.payload.date);
    if (!current || e.occurredAt > current.at) {
      const { date, steps, activeKcal, sleepMinutes, restingHr = null, sleepStart = null, sleepEnd = null } = e.payload;
      latest.set(date, { at: e.occurredAt, day: { date, steps, activeKcal, sleepMinutes, restingHr, sleepStart, sleepEnd } });
    }
  }
  return new Map([...latest].map(([d, v]) => [d, v.day]));
}

export interface HealthSummary {
  days: number;
  averageSleepHours: number | null;
  shortSleepNights: number;
  averageSteps: number | null;
}

/** Averages over the last `days` days, counting only days that have the value. */
export function healthSummary(events: MizanEvent[], today: string, days = 14): HealthSummary {
  const map = healthDays(events);
  const sleep: number[] = [];
  const steps: number[] = [];
  for (let d = addDays(today, -days); d < today; d = addDays(d, 1)) {
    const h = map.get(d);
    if (h?.sleepMinutes) sleep.push(h.sleepMinutes);
    if (h?.steps) steps.push(h.steps);
  }
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const s = avg(sleep);
  const st = avg(steps);
  return {
    days,
    averageSleepHours: s === null ? null : Math.round((s / 60) * 10) / 10,
    shortSleepNights: sleep.filter((m) => m < 6 * 60).length,
    averageSteps: st === null ? null : Math.round(st),
  };
}

/** Minutes asleep in one night from sleep segments, merging overlaps (sources often overlap). */
export function sleepMinutes(segments: { start: Date; end: Date }[]): number {
  const sorted = [...segments].filter((s) => s.end > s.start).sort((a, b) => a.start.getTime() - b.start.getTime());
  let total = 0;
  let curStart: number | null = null;
  let curEnd = 0;
  for (const s of sorted) {
    const a = s.start.getTime();
    const b = s.end.getTime();
    if (curStart === null || a > curEnd) {
      if (curStart !== null) total += curEnd - curStart;
      curStart = a;
      curEnd = b;
    } else {
      curEnd = Math.max(curEnd, b);
    }
  }
  if (curStart !== null) total += curEnd - curStart;
  return Math.round(total / 60_000);
}

export interface SleepNight {
  /** Day of waking. */
  date: string;
  minutes: number;
  /** Minutes after noon the day before, so 23:00 and 01:00 compare as they should. */
  bed: number | null;
  wake: number | null;
}

export interface SleepWeek {
  /** The last 7 days, today included; null for a night that wasn't recorded. */
  nights: { date: string; night: SleepNight | null }[];
  count: number;
  averageMinutes: number | null;
  /** Gap between the earliest and the latest time, in minutes; null under 3 nights. */
  bedSpread: number | null;
  wakeSpread: number | null;
  /** Average over the same days, in beats a minute. */
  restingHr: number | null;
}

export const SLEEP_TARGET_MINUTES = 7 * 60;
export const SLEEP_REGULAR_MINUTES = 60;

/** Minutes since noon of the day before `wakeDate`, on the clock where I slept. */
function sinceNoon(iso: string, wakeDate: string): number {
  const written = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}).*[+-]\d{2}:?\d{2}$/.exec(iso);
  let day: string;
  let minutes: number;
  if (written) {
    day = written[1] as string;
    minutes = Number(written[2]) * 60 + Number(written[3]);
  } else {
    const at = new Date(iso);
    day = localDate(at);
    minutes = at.getHours() * 60 + at.getMinutes();
  }
  const before = Math.round((Date.parse(`${wakeDate}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 86_400_000);
  return minutes + (1 - before) * 1440 - 720;
}

/** The last 7 nights: average length and how regular the hours are. No score. */
export function sleepWeek(events: MizanEvent[], today: string): SleepWeek {
  const map = healthDays(events);
  const nights = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)).map((date) => {
    const d = map.get(date);
    if (!d?.sleepMinutes) return { date, night: null };
    return {
      date,
      night: { date, minutes: d.sleepMinutes, bed: d.sleepStart ? sinceNoon(d.sleepStart, date) : null, wake: d.sleepEnd ? sinceNoon(d.sleepEnd, date) : null },
    };
  });
  const beats = nights.flatMap((n) => map.get(n.date)?.restingHr ?? []);
  const known = nights.flatMap((n) => (n.night ? [n.night] : []));
  const spread = (times: (number | null)[]) => {
    const t = times.filter((x) => x !== null);
    return t.length < 3 ? null : Math.max(...t) - Math.min(...t);
  };
  return {
    nights,
    count: known.length,
    averageMinutes: known.length ? Math.round(known.reduce((n, x) => n + x.minutes, 0) / known.length) : null,
    bedSpread: spread(known.map((n) => n.bed)),
    wakeSpread: spread(known.map((n) => n.wake)),
    restingHr: beats.length ? Math.round(beats.reduce((a, b) => a + b, 0) / beats.length) : null,
  };
}
