import type { MizanEvent } from './events';
import { addDays } from './nutrition';

/** Sleep and activity from Apple Health / Health Connect, as context next to food and weight. */
export interface HealthDay {
  date: string;
  steps: number | null;
  activeKcal: number | null;
  sleepMinutes: number | null;
}

/** Latest import per day (a day is re-imported as it fills up). */
export function healthDays(events: MizanEvent[]): Map<string, HealthDay> {
  const latest = new Map<string, { at: string; day: HealthDay }>();
  for (const e of events) {
    if (e.type !== 'health_day') continue;
    const current = latest.get(e.payload.date);
    if (!current || e.occurredAt > current.at) {
      const { date, steps, activeKcal, sleepMinutes } = e.payload;
      latest.set(date, { at: e.occurredAt, day: { date, steps, activeKcal, sleepMinutes } });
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
