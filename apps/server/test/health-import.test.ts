import { healthDays, weighIns, workoutHealthOf, type MizanEvent } from '@mizan/core';
import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { healthTokenRow, importHealth } from '../src/health';
import { eventsSince } from '../src/userdb';
import { PASS, setup } from './helpers';

const DAY = 86_400_000;
/** A date `n` days ago in Paris, as the Shortcut writes it. */
const at = (n: number, time: string) => `${new Date(Date.now() - n * DAY).toLocaleDateString('en-CA', { timeZone: 'UTC' })}T${time}Z`;
const date = (n: number) => at(n, '00:00:00').slice(0, 10);

async function linked() {
  const t = setup();
  const phone = await t.pair();
  const res = await t.json('/api/health-token', 'POST', { zone: 'UTC' }, { token: phone });
  expect(res.status).toBe(201);
  const { token } = (await res.json()) as { token: string };
  const send = (body: unknown, as = token) => t.json('/api/health-import', 'POST', body, { token: as });
  const events = () => eventsSince(t.vault.database, 0, 1000) as unknown as MizanEvent[];
  return { ...t, phone, token, send, events };
}

const night = (n: number, wake = '06:30:00') => `${at(n + 1, '23:00:00')};${at(n, wake)};Core;Watch`;
const steps = (n: number, count: number) => `${at(n, '00:00:00')};${at(n, '23:59:59')};${count};Watch`;

describe('health import', () => {
  it('stores a night, steps, heart rate and weight, and answers with a sentence', async () => {
    const t = await linked();
    const res = await t.send({ sleep: [night(1), night(2)], steps: [steps(1, 8000), steps(2, 9000)], heart: `${at(1, '08:00:00')};;52 bpm;Watch`, weight: `${at(1, '07:00:00')};;72,4 kg;Scale` });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, days: 2, nights: 2, weights: 1, changed: 3, message: 'Milon is up to date. No sleep for last night yet.' });
    expect(healthDays(t.events()).get(date(1))).toMatchObject({ steps: 8000, sleepMinutes: 450, restingHr: 52, sleepEnd: `${date(1)}T06:30:00+00:00` });
    // The phone gets them with its usual sync.
    const pulled = (await (await t.request('/api/events', { token: t.phone })).json()) as { events: unknown[] };
    expect(pulled.events).toHaveLength(3);
    const link = (await (await t.request('/api/health-token', { token: t.phone })).json()) as { link: { last: { nights: number } } };
    expect(link.link.last.nights).toBe(2);
  });

  it('counts the same data once, replaces a corrected value, and can go back to the first one', async () => {
    const t = await linked();
    const send = async (count: number) => ((await (await t.send({ steps: [steps(2, 100), steps(1, count)] })).json()) as { changed: number }).changed;
    const stored = () => healthDays(t.events()).get(date(1))?.steps;
    expect(await send(8000)).toBe(2);
    expect(await send(8000)).toBe(0);
    expect(await send(7500)).toBe(1);
    expect(stored()).toBe(7500);
    expect(await send(8000)).toBe(1);
    expect(stored()).toBe(8000);
    expect(await send(8000)).toBe(0);
  });

  it('a list that is not sent keeps what was stored', async () => {
    const t = await linked();
    await t.send({ sleep: [night(2), night(1)] });
    await t.send({ steps: [steps(2, 100), steps(1, 8000)] });
    expect(healthDays(t.events()).get(date(1))).toMatchObject({ steps: 8000, sleepMinutes: 450 });
  });

  it('corrects an imported weigh-in, and never beats one typed by hand', async () => {
    const t = await linked();
    const send = (kg: string) => t.send({ weight: [`${at(2, '07:00:00')};;70;Scale`, `${at(1, '07:00:00')};;${kg};Scale`] });
    await send('92,4');
    await send('72,4');
    await send('72,4');
    const today = () => weighIns(t.events()).at(-1)?.kg;
    expect(today()).toBe(72.4);
    expect(t.events().filter((e) => e.type === 'weight')).toHaveLength(3);
    const typed = { id: crypto.randomUUID(), type: 'weight', occurredAt: at(1, '09:00:00'), payload: { kg: 72.1 } };
    await t.json('/api/events', 'POST', { events: [typed] }, { token: t.phone });
    await send('73');
    expect(today()).toBe(72.1);
  });

  it('corrects the only weigh-in sent', async () => {
    const t = await linked();
    const send = async (kg: string) => ((await (await t.send({ weight: `${at(1, '07:00:00')};;${kg};Scale` })).json()) as { changed: number }).changed;
    expect([await send('85'), await send('58'), await send('58')]).toEqual([1, 1, 0]);
    expect(weighIns(t.events()).at(-1)?.kg).toBe(58);
  });

  it('reads localised dates in the time zone of the phone', () => {
    const t = setup();
    return t.pair().then(async (phone) => {
      const { token } = (await (await t.json('/api/health-token', 'POST', { zone: 'Europe/Paris' }, { token: phone })).json()) as { token: string };
      const row = healthTokenRow(t.vault.database, token);
      if (!row) throw new Error('no token');
      const r = importHealth(t.vault.database, row, { sleep: '27 déc. 2026 à 23:10;28 déc. 2026 à 06:40;Sommeil profond;Montre' }, new Date('2026-12-28T07:00:00Z'));
      expect(r).toMatchObject({ nights: 1, lastNight: 450 });
      const e = eventsSince(t.vault.database, 0, 10)[0];
      expect(e?.payload).toMatchObject({ date: '2026-12-28', sleepStart: '2026-12-27T23:10:00+01:00' });
    });
  });

  it('accepts plain text, and says when nothing could be read', async () => {
    const t = await linked();
    const text = await t.request('/api/health-import', { method: 'POST', token: t.token, body: `sleep;${night(1)}`, headers: { 'content-type': 'text/plain' } });
    expect(await text.json()).toMatchObject({ ok: true, nights: 1 });
    const empty = await t.send({ sleep: '', steps: 'abc' });
    expect(empty.status).toBe(400);
    expect(await empty.json()).toMatchObject({ error: 'nothing_read', ignored: ['abc'] });
  });

  it('waits while the vault is locked, and the next send catches up', async () => {
    const t = await linked();
    t.vault.lock();
    const res = await t.send({ sleep: [night(1)] });
    expect(res.status).toBe(423);
    expect(await res.json()).toMatchObject({ error: 'locked' });
    await t.json('/api/unlock', 'POST', { passphrase: PASS });
    expect(await (await t.send({ sleep: [night(2), night(1)] })).json()).toMatchObject({ nights: 2 });
  });

  it('refuses big bodies and too many sends', async () => {
    const t = await linked();
    // Just over its own limit, and over the general one of 256 KB: the same helpful answer.
    for (const kb of [260, 600]) {
      const res = await t.send({ steps: 'x'.repeat(kb * 1024) });
      expect([res.status, await res.json()]).toEqual([413, { error: 'body_too_large', message: 'Too much data at once. Group the steps by day.' }]);
    }
    let last = 0;
    for (let i = 0; i < 10; i++) last = (await t.send({ sleep: [night(1)] })).status;
    expect(last).toBe(429);
    // The phone itself isn't slowed down.
    expect((await t.request('/api/me', { token: t.phone })).status).toBe(200);
  });
});

describe('health token', () => {
  it('opens no other route', async () => {
    const t = await linked();
    // Every route of the server, so a new one is covered the day it's added.
    const routes = [...new Set(t.app.routes.filter((r) => r.method !== 'ALL' && r.path.startsWith('/api/')).map((r) => `${r.method} ${r.path}`))];
    /** No token at all is needed for these: the identity, then the passphrase, protect them. */
    const byPassphrase = ['GET /api/status', 'POST /api/init', 'POST /api/unlock', 'POST /api/devices', 'DELETE /api/devices/:id'];
    const others = routes.filter((r) => !byPassphrase.includes(r) && r !== 'POST /api/health-import');
    expect(others.length).toBeGreaterThanOrEqual(13);
    for (const route of others) {
      const [method = '', path = ''] = route.split(' ');
      const url = path.replace(':id', crypto.randomUUID()).replace(':code', '3017620422003');
      const res = await t.request(url, { method, token: t.token, ...(method === 'GET' || method === 'DELETE' ? {} : { body: '{}' }) });
      expect([route, res.status]).toEqual([route, 401]);
    }
    for (const route of byPassphrase.slice(2)) {
      const [method = '', path = ''] = route.split(' ');
      const res = await t.json(path.replace(':id', 'x'), method, { passphrase: 'not the passphrase', name: 'x' }, { token: t.token });
      expect([401, 429]).toContain(res.status);
    }
  });

  it('is the only one accepted for the import, from my identity only', async () => {
    const t = await linked();
    expect((await t.send({ sleep: [night(1)] }, t.phone)).status).toBe(401);
    expect((await t.request('/api/health-import', { method: 'POST', body: '{}' })).status).toBe(401);
    expect((await t.json('/api/health-import', 'POST', { sleep: night(1) }, { token: t.token, login: 'other@example.com' })).status).toBe(403);
    expect(t.events()).toHaveLength(0);
  });

  it('is stored hashed, replaced by a new one, revoked, and dies with its phone', async () => {
    const t = await linked();
    const all = JSON.stringify(t.vault.database.prepare('SELECT * FROM health_tokens').all());
    expect(all).not.toContain(t.token);
    const make = async () => ((await (await t.json('/api/health-token', 'POST', { zone: 'UTC' }, { token: t.phone })).json()) as { token: string }).token;
    const second = await make();
    expect((await t.send({}, t.token)).status).toBe(401);
    expect((await t.send({ sleep: [night(1)] }, second)).status).toBe(200);
    expect((await t.request('/api/health-token', { method: 'DELETE', token: t.phone })).status).toBe(200);
    expect((await t.send({}, second)).status).toBe(401);
    expect(await (await t.request('/api/health-token', { token: t.phone })).json()).toEqual({ link: null });
    const third = await make();
    t.vault.database.prepare('UPDATE devices SET revoked_at = ?').run(new Date().toISOString());
    expect((await t.send({}, third)).status).toBe(401);
  });

  it('needs a real time zone', async () => {
    const t = await linked();
    expect((await t.json('/api/health-token', 'POST', { zone: 'Mars/Base' }, { token: t.phone })).status).toBe(400);
  });

  it('gives a workout the heart rate and energy measured during it, once', async () => {
    const t = await linked();
    const start = Date.now() - 60 * 60_000;
    const iso = (minute: number) => new Date(start + minute * 60_000).toISOString();
    const workoutId = randomUUID();
    const set = (minute: number) => ({ id: randomUUID(), occurredAt: iso(minute), type: 'workout_set', payload: { workoutId, setId: randomUUID(), exerciseId: 'Pushups', weightKg: 0, reps: 10, rir: null, warmup: false } });
    const pulse = [0, 5, 10, 20, 30].map((m) => `${iso(m)};;${120 + m};Watch`);
    const none = await t.send({ pulse });
    expect(none.status).toBe(200);
    expect(await none.json()).toMatchObject({ workouts: 0, changed: 0 });
    await t.json('/api/events', 'POST', { events: [set(0), set(30)] }, { token: t.phone });
    const energy = `${iso(0)};${iso(30)};210 kcal;Watch`;
    expect(await (await t.send({ pulse, energy })).json()).toMatchObject({ workouts: 1, changed: 1, message: 'Milon has the heart rate and energy of your workout.' });
    expect(await (await t.send({ pulse, energy })).json()).toMatchObject({ workouts: 1, changed: 0 });
    expect(workoutHealthOf(t.events(), workoutId)).toEqual({ averageHr: 133, maxHr: 150, activeKcal: 210 });
  });
});
