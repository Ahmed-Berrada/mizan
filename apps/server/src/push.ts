import { buildDays, buildWorkouts, isTimeZone, QUESTION_TIME, QUESTIONS, wallClock, type MizanEvent, type PushSettings, type Question, type QuestionSetting } from '@mizan/core';
import { Hono, type Context } from 'hono';
import { createPublicKey } from 'node:crypto';
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { generateRequestDetails, generateVAPIDKeys } from 'web-push';
import { z } from 'zod';

import { isPushAddress, type PostPush, type PushAnswer } from './outbound';
import { eventsOfTypes, listDevices, type Device } from './userdb';
import type { Vault } from './vault';

/**
 * Milon's questions, sent as Web Push notifications. They must leave while the vault is locked, so
 * what they need lives beside it in clear: the times, the phones' push addresses, the day each
 * question was last settled, and the keys of this server. Never what I ate or did.
 */

const MINUTE = 60_000;
/** A question later than this (server off, no network) is dropped: it would no longer make sense. */
const GRACE_MINUTES = 60;
const RETRY_MS = 5 * MINUTE;

const question = z.enum(QUESTIONS);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const time = z.string().regex(QUESTION_TIME);
const zone = z.string().min(1).max(60).refine(isTimeZone);

const addressSchema = z.object({
  deviceId: z.string(),
  endpoint: z.string(),
  p256dh: z.string(),
  auth: z.string(),
  /** Nothing planned before this moment is asked. */
  since: z.number(),
  /** The last day each question was settled for this phone: sent, or not needed. */
  settled: z.partialRecord(question, day),
  refused: z.number().nullable(),
});
type Address = z.infer<typeof addressSchema>;

const stateSchema = z.object({
  format: z.literal(1),
  keys: z.object({ publicKey: z.string(), privateKey: z.string() }),
  zone,
  /** `since`: when the time was chosen. One already past that day waits for the next. */
  questions: z.record(question, z.object({ on: z.boolean(), time, since: z.number() })),
  addresses: z.array(addressSchema),
});
type State = z.infer<typeof stateSchema>;

const USUAL: Record<Question, string> = { breakfast: '09:00', lunch: '13:00', dinner: '20:30', training: '18:00' };

const toMinute = (ms: number) => Math.floor(ms / MINUTE) * MINUTE;
const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

export interface Subscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface PushOptions {
  dataDir: string;
  vault: Vault;
  post: PostPush;
  contact: string;
  now?: () => number;
}

export class Push {
  private readonly dir: string;
  private readonly file: string;
  private readonly now: () => number;
  /** null until a phone first asks for the settings. */
  private state: State | null;
  /** The file is there but can't be read: nothing is asked, and nothing is written over it. */
  private broken = false;
  /** Questions on their way: one answered meanwhile is not tried again. */
  private readonly sending = new Set<string>();
  /** When a phone whose question didn't go through may be tried again. */
  private readonly waits = new Map<string, number>();

  constructor(private readonly options: PushOptions) {
    this.dir = join(options.dataDir, 'push');
    this.file = join(this.dir, 'state.json');
    this.now = options.now ?? Date.now;
    this.state = this.load();
  }

  private load(): State | null {
    if (!existsSync(this.file)) return null;
    try {
      const parsed = stateSchema.safeParse(parseJson(readFileSync(this.file, 'utf8')));
      if (parsed.success) return parsed.data;
      // Phones subscribe again by themselves to the new keys when the app opens.
      console.error('push: state.json is damaged, set aside as state.json.bad');
      renameSync(this.file, `${this.file}.bad`);
    } catch (error) {
      // Permissions, disk: the keys in it may be good, and Milon must start all the same.
      console.error('push: state.json could not be read, no question is asked', error);
      this.broken = true;
    }
    return null;
  }

  private save(): void {
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    const draft = `${this.file}.tmp`;
    // A leftover draft would keep its own permissions.
    rmSync(draft, { force: true });
    writeFileSync(draft, JSON.stringify(this.state), { mode: 0o600 });
    const fd = openSync(draft, 'r');
    try {
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(draft, this.file);
  }

  /** The state, made with new keys the first time. */
  private ready(phoneZone: string): State {
    if (this.broken) throw new Error('push: state.json could not be read');
    if (!this.state) {
      const since = toMinute(this.now());
      const questions = Object.fromEntries(QUESTIONS.map((q) => [q, { on: true, time: USUAL[q], since }])) as State['questions'];
      this.state = { format: 1, keys: generateVAPIDKeys(), zone: phoneZone, questions, addresses: [] };
      this.save();
    }
    return this.state;
  }

  settings(deviceId: string): PushSettings {
    const { keys, zone, questions, addresses } = this.ready('UTC');
    const address = addresses.find((a) => a.deviceId === deviceId);
    const shown = Object.fromEntries(QUESTIONS.map((q) => [q, { on: questions[q].on, time: questions[q].time }])) as PushSettings['questions'];
    return { key: keys.publicKey, zone, questions: shown, address: address?.endpoint ?? null, refused: address?.refused ?? null };
  }

  /** One address per phone. A new one takes over what was already asked today. */
  register(deviceId: string, { endpoint, keys }: Subscription, phoneZone: string): void {
    const state = this.ready(phoneZone);
    const before = state.addresses.find((a) => a.deviceId === deviceId);
    const same = before?.endpoint === endpoint;
    state.addresses = state.addresses.filter((a) => a.deviceId !== deviceId && a.endpoint !== endpoint);
    state.addresses.push({
      deviceId,
      endpoint,
      ...keys,
      since: before?.since ?? toMinute(this.now()),
      settled: { ...before?.settled },
      refused: same ? before.refused : null,
    });
    this.follow(state, phoneZone);
    this.save();
  }

  forget(deviceId: string): void {
    if (!this.state?.addresses.some((a) => a.deviceId === deviceId)) return;
    this.state.addresses = this.state.addresses.filter((a) => a.deviceId !== deviceId);
    this.save();
  }

  change(q: Question, next: QuestionSetting, phoneZone: string): void {
    const state = this.ready(phoneZone);
    const { on, time } = state.questions[q];
    if (on !== next.on || time !== next.time) state.questions[q] = { on: next.on, time: next.time, since: toMinute(this.now()) };
    this.follow(state, phoneZone);
    this.save();
  }

  /** The times are those of the phone that spoke last, wherever it is. */
  private follow(state: State, phoneZone: string): void {
    if (state.zone === phoneZone) return;
    state.zone = phoneZone;
    for (const q of QUESTIONS) state.questions[q].since = toMinute(this.now());
  }

  /** I answered on one phone: another one that couldn't be reached is left alone. */
  answer(q: Question, date: string): void {
    if (!this.state) return;
    const today = wallClock(this.state.zone, this.now()).date;
    // The day before too: a dinner asked at 23:50 is answered after midnight.
    if (date !== today && date !== dayBefore(today)) return;
    for (const a of this.state.addresses) {
      if (!settledBy(a, q, date)) a.settled[q] = date;
      this.sending.delete(`${a.endpoint} ${q}`);
    }
    this.save();
  }

  /** Sends what is due. Called several times a minute; never rejects. */
  async tick(): Promise<void> {
    try {
      const { state } = this;
      if (!state) return;
      this.forgetUnpaired(state);
      const now = this.now();
      const today = wallClock(state.zone, now);
      const days = [
        { date: today.date, minutes: today.minutes },
        // A question of the evening keeps its hour after midnight.
        { date: dayBefore(today.date), minutes: today.minutes + 24 * 60 },
      ];
      const sends: (() => Promise<void>)[] = [];
      const undo: (() => void)[] = [];
      for (const { date, minutes } of days) for (const q of QUESTIONS) {
        const { on, time, since } = state.questions[q];
        const late = minutes - minutesOf(time);
        if (!on || late < 0 || late > GRACE_MINUTES) continue;
        const planned = toMinute(now) - late * MINUTE;
        if (planned < since) continue;
        const due = state.addresses.filter((a) => !settledBy(a, q, date) && planned >= a.since && now >= (this.waits.get(a.endpoint) ?? 0));
        if (due.length === 0) continue;
        const known = this.alreadyLogged(q, date, state.zone);
        for (const address of due) {
          const before = address.settled[q];
          undo.push(() => (address.settled[q] = before));
          address.settled[q] = date;
          if (!known) sends.push(() => this.send(state, address, q, date, GRACE_MINUTES - late));
        }
      }
      // Written before anything leaves: a server stopped just after sending must not ask again.
      try {
        if (undo.length > 0) this.save();
      } catch (error) {
        // Not written, so not sent: tried again at the next tick.
        for (const back of undo.reverse()) back();
        throw error;
      }
      await Promise.all(sends.map((send) => send()));
    } catch (error) {
      console.error('push: questions not sent', error);
    }
  }

  private async send(state: State, address: Address, q: Question, date: string, minutesLeft: number): Promise<void> {
    const key = `${address.endpoint} ${q}`;
    this.sending.add(key);
    let answer: PushAnswer = 'unknown';
    try {
      const { endpoint, p256dh, auth } = address;
      const request = generateRequestDetails({ endpoint, keys: { p256dh, auth } }, JSON.stringify({ question: q, date }), {
        // The push service drops it too once it is stale, and keeps one per question.
        TTL: Math.max(1, minutesLeft) * 60,
        topic: q,
        urgency: 'high',
        vapidDetails: { subject: this.options.contact, ...state.keys },
      });
      const headers = Object.fromEntries(Object.entries(request.headers).filter(([name]) => name !== 'Content-Length').map(([name, value]) => [name, String(value)]));
      answer = await this.options.post(endpoint, headers, request.body);
    } catch (error) {
      console.error('push: could not send', error);
    }
    const unanswered = this.sending.delete(key);
    // The phone may have registered again meanwhile, which made a new record of the same address.
    const current = state.addresses.find((a) => a.endpoint === address.endpoint);
    if (!current) return;
    if (answer === 404 || answer === 410) {
      state.addresses = state.addresses.filter((a) => a !== current);
    } else if (answer === 'unsent' || answer === 429 || (typeof answer === 'number' && answer >= 500)) {
      // Nothing was delivered: tried again as long as the question makes sense.
      this.waits.set(address.endpoint, this.now() + RETRY_MS);
      if (unanswered && current.settled[q] === date) delete current.settled[q];
    } else {
      current.refused = typeof answer === 'number' && answer >= 300 ? answer : null;
      if (current.refused) console.error(`push: refused with ${answer}`);
    }
    this.save();
  }

  /** Phones unpaired here or by a restore are no longer asked anything. Only known while the vault is open. */
  private forgetUnpaired(state: State): void {
    const { vault } = this.options;
    if (!vault.unlocked || state.addresses.length === 0) return;
    const paired = new Set(listDevices(vault.database).filter((d) => !d.revokedAt).map((d) => d.id));
    const left = state.addresses.filter((a) => paired.has(a.deviceId));
    if (left.length === state.addresses.length) return;
    state.addresses = left;
    this.save();
  }

  /** The journal has the answer. While the vault is locked it can't be read, and the question is asked. */
  private alreadyLogged(q: Question, date: string, zone: string): boolean {
    const { vault } = this.options;
    if (!vault.unlocked) return false;
    try {
      if (q === 'training') {
        const events = eventsOfTypes(vault.database, ['workout_set', 'set_delete', 'workout_finish']) as MizanEvent[];
        return buildWorkouts(events).some((w) => wallClock(zone, Date.parse(w.startedAt)).date === date);
      }
      const events = eventsOfTypes(vault.database, ['food_entry', 'food_entry_delete']) as MizanEvent[];
      return buildDays(events).get(date)?.entries.some((e) => e.meal === q) ?? false;
    } catch (error) {
      console.error('push: journal not read', error);
      return false;
    }
  }
}

const dayBefore = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) - 24 * 60 * MINUTE).toISOString().slice(0, 10);
/** Days are written so that they sort as text. */
const settledBy = (a: Address, q: Question, date: string) => (a.settled[q] ?? '') >= date;

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** A point of the right curve, as browsers give it. */
function isPublicKey(text: string): boolean {
  const bytes = Buffer.from(text, 'base64url');
  if (bytes.length !== 65 || bytes[0] !== 4) return false;
  try {
    createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: bytes.subarray(1, 33).toString('base64url'), y: bytes.subarray(33).toString('base64url') } });
    return true;
  } catch {
    return false;
  }
}

const base64url = z.string().max(100).regex(/^[\w-]+$/);
const registerSchema = z.object({
  endpoint: z.string().refine(isPushAddress),
  keys: z.object({ p256dh: base64url.refine(isPublicKey), auth: base64url.refine((k) => Buffer.from(k, 'base64url').length === 16) }),
  zone,
});
const changeSchema = z.object({ on: z.boolean(), time, zone });
const answerSchema = z.object({ question, date: day });

/** Mounted on /api/push behind the identity and device checks. */
export function pushRoutes(push: Push): Hono<{ Variables: { device: Device } }> {
  const app = new Hono<{ Variables: { device: Device } }>();
  const body = async <T>(c: Context, schema: z.ZodType<T>) => schema.safeParse(await c.req.json().catch(() => undefined));

  app.get('/', (c) => c.json(push.settings(c.get('device').id)));

  app.put('/address', async (c) => {
    const parsed = await body(c, registerSchema);
    if (!parsed.success) return c.json({ error: 'invalid_body' }, 400);
    const { zone, ...subscription } = parsed.data;
    push.register(c.get('device').id, subscription, zone);
    return c.json({ ok: true });
  });

  app.delete('/address', (c) => {
    push.forget(c.get('device').id);
    return c.json({ ok: true });
  });

  app.put('/questions/:question', async (c) => {
    const q = question.safeParse(c.req.param('question'));
    const parsed = await body(c, changeSchema);
    if (!q.success || !parsed.success) return c.json({ error: 'invalid_body' }, 400);
    const { zone, ...next } = parsed.data;
    push.change(q.data, next, zone);
    return c.json({ ok: true });
  });

  app.post('/answer', async (c) => {
    const parsed = await body(c, answerSchema);
    if (!parsed.success) return c.json({ error: 'invalid_body' }, 400);
    push.answer(parsed.data.question, parsed.data.date);
    return c.json({ ok: true });
  });

  return app;
}
