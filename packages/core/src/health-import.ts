import { sleepMinutes, type HealthDay } from './health';

/**
 * Reads what an iPhone Shortcut can send from Apple Health: one line per sample,
 * `start;end;value;source`, dates as ISO 8601 or as the phone writes them in English or French.
 * Everything is added up here, because a Shortcut only lists raw samples: sleep stages one by
 * one, the same steps counted by the phone and by the watch.
 */

/** Days of a payload that count: today and the 6 before. The 7th day back is only partly inside "the last 7 days". */
const DAYS = 7;
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
/** Longer awake than this and it's another sleep, not a break in the night. */
const NIGHT_GAP = 3 * HOUR;
/** A day without a night: a sleep this long is one, after a night shift for instance. Shorter, it's a nap. */
const DAY_SLEEP_MINUTES = 180;

export interface ImportedDay {
  date: string;
  steps: number | null;
  sleepMinutes: number | null;
  sleepStart: string | null;
  sleepEnd: string | null;
  restingHr: number | null;
}

export interface ImportedWeight {
  date: string;
  at: string;
  kg: number;
  /** Midnight of that day where I weighed myself, in ms. */
  dayStart: number;
}

export interface PulseSample {
  ms: number;
  bpm: number;
}

export interface EnergySample {
  from: number;
  to: number;
  kcal: number;
  source: string;
}

export interface HealthExport {
  days: ImportedDay[];
  /** First weigh-in of each day. */
  weights: ImportedWeight[];
  /** Heart rate moment by moment, and energy burned: what a workout is measured with. */
  pulse: PulseSample[];
  energy: EnergySample[];
  /** The oldest day of these lists: a Shortcut set to fewer days cuts it, so it never lowers a stored total. */
  oldest: { steps: string | null; sleep: string | null };
  today: string;
  /** Lines that could not be read, shortened, at most 5. */
  ignored: string[];
}

/** A moment, and the clock on the wall where it happened (minutes ahead of UTC). */
interface Stamp {
  ms: number;
  offset: number;
}

interface Sample {
  start: Stamp;
  end: Stamp;
  value: string;
  source: string;
}

const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\s\u00a0\u2009\u202f]+/g, ' ')
    .trim()
    .toLowerCase();

const pad = (n: number, size = 2) => String(n).padStart(size, '0');
const wallDate = (ms: number, offset: number) => new Date(ms + offset * MINUTE).toISOString().slice(0, 10);
const dateOf = (s: Stamp) => wallDate(s.ms, s.offset);

function isoWithOffset({ ms, offset }: Stamp): string {
  const abs = Math.abs(offset);
  return `${new Date(ms + offset * MINUTE).toISOString().slice(0, 19)}${offset < 0 ? '-' : '+'}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

const formats = new Map<string, Intl.DateTimeFormat>();
/** Minutes ahead of UTC in a time zone at a moment. */
function offsetIn(zone: string, ms: number): number {
  let format = formats.get(zone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
    formats.set(zone, format);
  }
  const p = Object.fromEntries(format.formatToParts(new Date(ms)).map((x) => [x.type, Number(x.value)]));
  const wall = Date.UTC(p.year ?? 0, (p.month ?? 1) - 1, p.day, p.hour, p.minute);
  return Math.round((wall - Math.floor(ms / MINUTE) * MINUTE) / MINUTE);
}

/** The day and the minute of the day on a clock of this time zone. */
export function wallClock(zone: string, ms: number): { date: string; minutes: number } {
  const local = new Date(ms + offsetIn(zone, ms) * MINUTE);
  return { date: local.toISOString().slice(0, 10), minutes: local.getUTCHours() * 60 + local.getUTCMinutes() };
}

export function isTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** January to December in English and French, without accents. */
const MONTHS = [/^jan/, /^(feb|fev)/, /^mar(s|ch)?$/, /^(apr|avr)/, /^(may|mai)$/, /^(jun|juin)/, /^(jul|juil)/, /^(aug|aou)/, /^sep/, /^oct/, /^nov/, /^dec/];

/**
 * A date as a Shortcut writes it: `2026-12-28T23:12:00+01:00` (best: it carries the time zone),
 * `28 déc. 2026 à 23:12`, `Dec 28, 2026 at 11:12 PM`, `28/12/2026 23:12`. Without a time zone, `zone` is used.
 */
export function parseHealthDate(text: string, zone: string): Stamp | null {
  const t = plain(text);
  let year = 0;
  let month = 0;
  let day = 0;
  let hour = 0;
  let minute = 0;
  let second = 0;
  let offset: number | null = null;
  let utc = false;

  const iso = /^(\d{4})-(\d\d)-(\d\d)(?:[t ](\d\d):(\d\d)(?::(\d\d)(?:[.,]\d+)?)? ?(z|[+-]\d\d:?\d\d)?)?$/.exec(t);
  if (iso) {
    [year, month, day, hour, minute, second] = [1, 2, 3, 4, 5, 6].map((i) => Number(iso[i] ?? 0)) as [number, number, number, number, number, number];
    const shift = iso[7];
    if (shift === 'z') utc = true;
    else if (shift) offset = (shift[0] === '-' ? -1 : 1) * (Number(shift.slice(1, 3)) * 60 + Number(shift.slice(-2)));
  } else {
    const time = /(\d{1,2}) ?(?::|h) ?(\d\d)(?::(\d\d))?(?: ?([ap])\.? ?m\b\.?)?/.exec(t);
    if (time) {
      hour = Number(time[1]);
      minute = Number(time[2]);
      second = Number(time[3] ?? 0);
      if (time[4]) hour = (hour % 12) + (time[4] === 'p' ? 12 : 0);
    }
    const rest = time ? t.replace(time[0], ' ') : t;
    const slashed = /(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d\d)\b/.exec(rest);
    if (slashed) {
      const [a, b] = [Number(slashed[1]), Number(slashed[2])];
      // 12/28 is American; 03/04 is too when the time says AM or PM.
      const monthFirst = b > 12 || (a <= 12 && Boolean(time?.[4]));
      [month, day] = monthFirst ? [a, b] : [b, a];
      year = Number(slashed[3]);
      if (year < 100) year += 2000;
    } else {
      // The last one: "mar. 28 déc." starts with a Tuesday, not with March.
      const word = rest.split(/[^a-z]+/).findLast((w) => MONTHS.some((m) => m.test(w)));
      month = word ? MONTHS.findIndex((m) => m.test(word)) + 1 : 0;
      year = Number(/\b\d{4}\b/.exec(rest)?.[0] ?? 0);
      day = Number(/\b(\d{1,2})(?:er|st|nd|rd|th)?\b/.exec(rest)?.[1] ?? 0);
    }
  }
  if (year < 2000 || month < 1 || month > 12 || day < 1 || hour > 23 || minute > 59 || second > 59) return null;
  const wall = Date.UTC(year, month - 1, day, hour, minute, second);
  if (new Date(wall).getUTCDate() !== day) return null;
  if (utc) return { ms: wall, offset: offsetIn(zone, wall) };
  if (offset === null) offset = offsetIn(zone, wall - offsetIn(zone, wall) * MINUTE);
  return { ms: wall - offset * MINUTE, offset };
}

/** `58,5`, `58.5 bpm`, `7 432 pas`, `7,432 count`. In a whole count, a mark before 3 digits separates thousands. */
export function parseHealthNumber(text: string, whole = false): { value: number; unit: string } | null {
  const m = /^(\d[\d ]*(?:[.,]\d+)*) ?(.*)$/.exec(plain(text));
  if (!m) return null;
  let digits = (m[1] as string).replace(/ /g, '');
  if (whole) digits = digits.replace(/[.,](?=\d{3}(?!\d))/g, '');
  const last = Math.max(digits.lastIndexOf(','), digits.lastIndexOf('.'));
  if (last >= 0) digits = `${digits.slice(0, last).replace(/[.,]/g, '')}.${digits.slice(last + 1)}`;
  const value = Number(digits);
  return Number.isFinite(value) ? { value, unit: m[2] as string } : null;
}

type SleepKind = 'awake' | 'bed' | 'stage' | 'asleep';

/** Health's own words in English and French, or the numbers HealthKit uses for them (0 to 5). */
function sleepKind(label: string): SleepKind | null {
  const l = plain(label);
  if (/awake|eveil|^2$/.test(l)) return 'awake';
  if (/in ?bed|au lit|^0$/.test(l)) return 'bed';
  if (/core|deep|\brem\b|asleeprem|light|paradoxal|profond|\blent\b|leger|principal|^[345]$/.test(l)) return 'stage';
  if (/asleep|endormi|sommeil|^sleep|^1$/.test(l)) return 'asleep';
  return null;
}

type Kind = 'sleep' | 'steps' | 'heart' | 'weight' | 'pulse' | 'energy';
function kindOf(key: string): Kind | null {
  const k = plain(key).replace(/[^a-z]/g, '');
  if (/^(sleep|sommeil)/.test(k)) return 'sleep';
  if (/^(step|pas$)/.test(k)) return 'steps';
  if (/^(pulse|pouls)/.test(k)) return 'pulse';
  if (/^(energy|activeenergy|energie)/.test(k)) return 'energy';
  if (/^(resting|heart|hr$|frequencecardiaque)/.test(k)) return 'heart';
  if (/^(weight|bodymass|poids)/.test(k)) return 'weight';
  return null;
}

/** Any mix of text, lists and dictionaries, down to rows of `[start, end, value, source]`. */
function rowsOf(value: unknown): string[][] {
  if (Array.isArray(value)) return value.flatMap(rowsOf);
  if (typeof value === 'string') {
    return value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .flatMap((line) => {
        if (line.startsWith('{')) {
          try {
            return rowsOf(JSON.parse(line));
          } catch {
            return [[line]];
          }
        }
        return [line.split(/[;|\t]/).map((x) => x.trim())];
      });
  }
  if (value && typeof value === 'object') {
    const by = Object.fromEntries(Object.entries(value).map(([k, v]) => [plain(k).replace(/[^a-z]/g, ''), typeof v === 'number' ? String(v) : typeof v === 'string' ? v : '']));
    return [[by.start ?? by.startdate ?? '', by.end ?? by.enddate ?? '', by.value ?? '', by.source ?? '']];
  }
  return [];
}

function rowsByKind(body: unknown): Record<Kind, string[][]> {
  const out: Record<Kind, string[][]> = { sleep: [], steps: [], heart: [], weight: [], pulse: [], energy: [] };
  if (typeof body === 'string') {
    for (const [name = '', ...row] of rowsOf(body)) {
      const kind = kindOf(name);
      if (kind) out[kind].push(row);
    }
  } else if (body && typeof body === 'object' && !Array.isArray(body)) {
    for (const [name, value] of Object.entries(body)) {
      const kind = kindOf(name);
      if (kind) out[kind].push(...rowsOf(value));
    }
  }
  return out;
}

/** The nights in a list of sleep samples, each under the day of waking. */
function nights(samples: (Sample & { kind: SleepKind })[]): Map<string, { minutes: number; start: Stamp; end: Stamp }> {
  const asleep = samples.filter((s) => s.kind === 'stage' || s.kind === 'asleep').sort((a, b) => a.start.ms - b.start.ms);
  const sessions: (typeof asleep)[] = [];
  let until = -Infinity;
  for (const s of asleep) {
    if (s.start.ms - until > NIGHT_GAP) sessions.push([]);
    sessions.at(-1)?.push(s);
    until = Math.max(until, s.end.ms);
  }
  const byDay = new Map<string, { minutes: number; start: Stamp; end: Stamp; nap: boolean }[]>();
  for (const session of sessions) {
    // The watch's stages know when I was awake; a plain "asleep" next to them is the phone's guess.
    const stages = session.filter((s) => s.kind === 'stage');
    const used = stages.length > 0 ? stages : session;
    const start = (used[0] as Sample).start;
    const end = used.reduce((a, b) => (b.end.ms > a.end.ms ? b : a)).end;
    const minutes = sleepMinutes(used.map((s) => ({ start: new Date(s.start.ms), end: new Date(s.end.ms) })));
    const hour = new Date(start.ms + start.offset * MINUTE).getUTCHours();
    const nap = hour >= 11 && dateOf(start) === dateOf(end);
    byDay.set(dateOf(end), [...(byDay.get(dateOf(end)) ?? []), { minutes, start, end, nap }]);
  }
  const out = new Map<string, { minutes: number; start: Stamp; end: Stamp }>();
  for (const [date, list] of byDay) {
    const atNight = list.filter((s) => !s.nap);
    const kept = atNight.length > 0 ? atNight : list.filter((s) => s.minutes >= DAY_SLEEP_MINUTES);
    if (kept.length === 0) continue;
    const minutes = Math.min(kept.reduce((n, s) => n + s.minutes, 0), 1440);
    if (minutes > 0) out.set(date, { minutes, start: (kept[0] as (typeof kept)[0]).start, end: (kept.at(-1) as (typeof kept)[0]).end });
  }
  return out;
}

/**
 * Steps per day. The phone and the watch count the same walk, so in each hour only the device
 * that counted the most is kept. Daily totals can't be compared by hour: the highest one counts.
 */
function stepsPerDay(samples: (Sample & { count: number })[]): Map<string, number> {
  const unique = new Map<string, Sample & { count: number }>();
  for (const s of samples) {
    const key = `${s.source}|${s.start.ms}|${s.end.ms}`;
    if (s.count > (unique.get(key)?.count ?? -1)) unique.set(key, s);
  }
  const totalsOnly = new Set([...unique.values()].filter((s) => s.end.ms - s.start.ms > 6 * HOUR).map((s) => dateOf(s.start)));
  /** `day|slot` → source → steps. */
  const slots = new Map<string, Map<string, number>>();
  const add = (slot: string, source: string, n: number) => {
    const bySource = slots.get(slot) ?? new Map<string, number>();
    slots.set(slot, bySource.set(source, (bySource.get(source) ?? 0) + n));
  };
  for (const s of unique.values()) {
    const date = dateOf(s.start);
    const length = s.end.ms - s.start.ms;
    if (totalsOnly.has(date)) add(`${date}|day`, s.source, s.count);
    else if (length <= 0) add(`${date}|${Math.floor(s.start.ms / HOUR)}`, s.source, s.count);
    else {
      for (let from = s.start.ms; from < s.end.ms; ) {
        const to = Math.min((Math.floor(from / HOUR) + 1) * HOUR, s.end.ms);
        add(`${wallDate(from, s.start.offset)}|${Math.floor(from / HOUR)}`, s.source, (s.count * (to - from)) / length);
        from = to;
      }
    }
  }
  const out = new Map<string, number>();
  for (const [slot, bySource] of slots) {
    const date = slot.slice(0, 10);
    out.set(date, (out.get(date) ?? 0) + Math.max(...bySource.values()));
  }
  return out;
}

const KG_PER_LB = 0.45359237;
const KJ_PER_KCAL = 4.184;

/** `zone` is used for dates without a time zone. Never throws: what can't be read is listed in `ignored`. */
export function readHealthExport(body: unknown, { now, zone }: { now: Date; zone: string }): HealthExport {
  const rows = rowsByKind(body);
  const ignored = new Set<string>();
  const ignore = (row: string[]) => {
    if (ignored.size < 5) ignored.add(row.join(';').slice(0, 80));
  };
  let latest: Stamp = { ms: -Infinity, offset: offsetIn(zone, now.getTime()) };
  const samples = (kind: Kind): { sample: Sample; row: string[] }[] =>
    rows[kind].flatMap((row) => {
      const [from = '', to = '', value = '', ...source] = row;
      const start = parseHealthDate(from, zone);
      const end = to ? parseHealthDate(to, zone) : start;
      if (!start || !end || end.ms < start.ms || start.ms > now.getTime() + HOUR) {
        ignore(row);
        return [];
      }
      if (start.ms > latest.ms) latest = start;
      return [{ sample: { start, end, value, source: source.join(';').trim() }, row }];
    });

  const sleep = samples('sleep').flatMap(({ sample, row }) => {
    const kind = sleepKind(sample.value);
    if (kind && sample.end.ms - sample.start.ms <= 24 * HOUR) return [{ ...sample, kind }];
    ignore(row);
    return [];
  });
  const steps = samples('steps').flatMap(({ sample, row }) => {
    const n = parseHealthNumber(sample.value, true);
    if (n) return [{ ...sample, count: n.value }];
    ignore(row);
    return [];
  });
  const heart = samples('heart').flatMap(({ sample, row }) => {
    const n = parseHealthNumber(sample.value);
    if (n && n.value >= 20 && n.value <= 220) return [{ ...sample, bpm: n.value }];
    ignore(row);
    return [];
  });
  const weights = samples('weight').flatMap(({ sample, row }) => {
    const n = parseHealthNumber(sample.value);
    const factor = !n ? 0 : /^(lb|livre|pound)/.test(n.unit) ? KG_PER_LB : /^(g|gram\w*)$/.test(n.unit) ? 0.001 : /^(kg|kilo\w*)?$/.test(n.unit) ? 1 : 0;
    const kg = Math.round((n?.value ?? 0) * factor * 100) / 100;
    if (kg >= 20 && kg <= 400) return [{ date: dateOf(sample.start), ms: sample.start.ms, at: new Date(sample.start.ms).toISOString(), kg, dayStart: Date.parse(`${dateOf(sample.start)}T00:00:00Z`) - sample.start.offset * MINUTE }];
    ignore(row);
    return [];
  });

  const pulse = samples('pulse').flatMap(({ sample, row }) => {
    const n = parseHealthNumber(sample.value);
    if (n && n.value >= 20 && n.value <= 250) return [{ ms: sample.start.ms, bpm: n.value }];
    ignore(row);
    return [];
  });
  const energy = samples('energy').flatMap(({ sample, row }) => {
    const n = parseHealthNumber(sample.value);
    if (n && n.value <= 5000 && sample.end.ms - sample.start.ms <= HOUR) return [{ from: sample.start.ms, to: sample.end.ms, kcal: /^kj/.test(n.unit) ? n.value / KJ_PER_KCAL : n.value, source: sample.source }];
    ignore(row);
    return [];
  });

  const today = wallDate(now.getTime(), latest.offset);
  const first = new Date(Date.parse(`${today}T00:00:00Z`) - (DAYS - 1) * 24 * HOUR).toISOString().slice(0, 10);
  const counts = (date: string) => date >= first && date <= today;

  const night = nights(sleep);
  const walked = stepsPerDay(steps);
  const bpm = new Map([...heart].sort((a, b) => a.start.ms - b.start.ms).map((h) => [dateOf(h.start), h.bpm]));
  const days = [...new Set([...night.keys(), ...walked.keys(), ...bpm.keys()])]
    .filter(counts)
    .sort()
    .map((date): ImportedDay => {
      const n = night.get(date);
      const total = Math.round(walked.get(date) ?? 0);
      return {
        date,
        // 0 is what the phone answers for a day it knows nothing about.
        steps: total > 0 ? Math.min(total, 200_000) : null,
        sleepMinutes: n?.minutes ?? null,
        sleepStart: n ? isoWithOffset(n.start) : null,
        sleepEnd: n ? isoWithOffset(n.end) : null,
        restingHr: bpm.get(date) ?? null,
      };
    })
    .filter((d) => d.steps !== null || d.sleepMinutes !== null || d.restingHr !== null);

  const weighed = new Map<string, ImportedWeight>();
  for (const { date, at, kg, dayStart } of [...weights].sort((a, b) => a.ms - b.ms)) if (counts(date) && !weighed.has(date)) weighed.set(date, { date, at, kg, dayStart });
  const oldest = (dates: Iterable<string>) => [...dates].sort()[0] ?? null;
  return {
    days,
    weights: [...weighed.values()],
    pulse,
    energy,
    oldest: { steps: oldest(walked.keys()), sleep: oldest(night.keys()) },
    today,
    ignored: [...ignored],
  };
}

/**
 * What to store for a day, or null when nothing is new. A list that wasn't sent keeps its stored
 * values, and the oldest day of a list can't go down: the Shortcut may have sent half of it.
 */
export function mergeHealthDay(stored: HealthDay | null, day: ImportedDay, { oldest, today }: Pick<HealthExport, 'oldest' | 'today'>): HealthDay | null {
  const cut = (list: string | null, now: number | null, before: number | null | undefined) =>
    now === null || (list === day.date && day.date !== today && (before ?? 0) > now);
  const keepSteps = cut(oldest.steps, day.steps, stored?.steps);
  const keepSleep = cut(oldest.sleep, day.sleepMinutes, stored?.sleepMinutes);
  const next: HealthDay = {
    date: day.date,
    steps: keepSteps ? (stored?.steps ?? null) : day.steps,
    activeKcal: stored?.activeKcal ?? null,
    sleepMinutes: keepSleep ? (stored?.sleepMinutes ?? null) : day.sleepMinutes,
    restingHr: day.restingHr ?? stored?.restingHr ?? null,
    sleepStart: keepSleep ? (stored?.sleepStart ?? null) : day.sleepStart,
    sleepEnd: keepSleep ? (stored?.sleepEnd ?? null) : day.sleepEnd,
  };
  const same = stored && (Object.keys(next) as (keyof HealthDay)[]).every((k) => next[k] === stored[k]);
  return same ? null : next;
}

/** A list may start this long after the workout, or stop this long before its end: the watch reads the heart every few minutes at rest. */
const LATE = 10 * MINUTE;
const MIN_PULSE_MINUTES = 3;

/**
 * Heart and energy of one workout. null = this list says nothing sure about it: it misses the
 * start or the end, or holds too little.
 */
export function measureWorkout({ pulse, energy }: Pick<HealthExport, 'pulse' | 'energy'>, from: number, to: number): { averageHr: number | null; maxHr: number | null; activeKcal: number | null } {
  // One value per minute first: during effort the watch reads far more often than at rest.
  // Dates come without milliseconds, hence the second of margin.
  const minutes = new Map<number, number[]>();
  for (const x of pulse) if (x.ms >= from - SECOND && x.ms <= to) minutes.set(Math.floor(x.ms / MINUTE), [...(minutes.get(Math.floor(x.ms / MINUTE)) ?? []), x.bpm]);
  const covers = (moments: number[]) => Math.min(...moments) <= from + LATE && Math.max(...moments) >= to - LATE;
  const mean = (list: number[]) => list.reduce((n, x) => n + x, 0) / list.length;
  const beats = [...minutes.values()].flat();
  const heard = minutes.size >= MIN_PULSE_MINUTES && covers(pulse.map((x) => x.ms));

  // The phone and the watch may both count: the one that counted the most is kept.
  const bySource = new Map<string, number>();
  for (const x of energy) {
    const length = x.to - x.from;
    const shared = length > 0 ? Math.max(0, Math.min(x.to, to) - Math.max(x.from, from)) / length : x.from >= from && x.from <= to ? 1 : 0;
    if (shared > 0) bySource.set(x.source, (bySource.get(x.source) ?? 0) + x.kcal * shared);
  }
  const burned = Math.round(Math.max(0, ...bySource.values()));
  const covered = covers(energy.flatMap((x) => [x.from, x.to]));
  return {
    averageHr: heard ? Math.round(mean([...minutes.values()].map(mean))) : null,
    maxHr: heard ? Math.round(Math.max(...beats)) : null,
    activeKcal: covered && burned > 0 ? burned : null,
  };
}
