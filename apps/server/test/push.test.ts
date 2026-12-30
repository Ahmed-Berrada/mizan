import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify } from 'node:crypto';
import { chmodSync, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { isPushAddress, postPush, type PushAnswer } from '../src/outbound';
import { Push } from '../src/push';
import { Vault } from '../src/vault';
import { PASS, setup } from './helpers';

const ZONE = 'Europe/Paris';
const MINUTE = 60_000;

/** What a browser gives, with the private half kept to read what arrives. */
function browser(name: string) {
  const ecdh = createECDH('prime256v1');
  const publicKey = ecdh.generateKeys();
  const auth = randomBytes(16);
  return {
    subscription: { endpoint: `https://web.push.apple.com/${name}`, keys: { p256dh: publicKey.toString('base64url'), auth: auth.toString('base64url') } },
    /** RFC 8291, from the receiving side. */
    read(body: Buffer): unknown {
      const salt = body.subarray(0, 16);
      const senderKey = body.subarray(21, 21 + body[20]!);
      const content = body.subarray(21 + body[20]!);
      const derive = (secret: Buffer, saltOf: Buffer, info: Buffer, length: number) => Buffer.from(hkdfSync('sha256', secret, saltOf, info, length));
      const ikm = derive(ecdh.computeSecret(senderKey), auth, Buffer.concat([Buffer.from('WebPush: info\0'), publicKey, senderKey]), 32);
      const decipher = createDecipheriv('aes-128-gcm', derive(ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16), derive(ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
      decipher.setAuthTag(content.subarray(-16));
      const plain = Buffer.concat([decipher.update(content.subarray(0, -16)), decipher.final()]);
      return JSON.parse(plain.subarray(0, plain.lastIndexOf(2)).toString());
    },
  };
}

interface Sent {
  to: string;
  question: string;
  headers: Record<string, string>;
  body: Buffer;
}

/** A server whose clock and push service are made up. `at` is a time in Paris on 30 December, or a full one. */
async function start(at = '08:00') {
  const clock = { now: 0 };
  const go = (when: string) => (clock.now = Date.parse(when.includes('T') ? when : `2026-12-30T${when}:00+01:00`));
  go(at);
  const sent: Sent[] = [];
  const service = { answer: (_to: string): PushAnswer | Promise<PushAnswer> => 201 };
  const make = (dataDir: string, vault: Vault) =>
    new Push({
      dataDir,
      vault,
      contact: 'mailto:push@example.com',
      now: () => clock.now,
      post: async (to, headers, body) => {
        sent.push({ to: to.split('/').at(-1)!, question: headers.Topic!, headers, body: Buffer.from(body) });
        return service.answer(to);
      },
    });
  let push!: Push;
  const t = setup(undefined, { push: (dataDir, vault) => (push = make(dataDir, vault)) });
  const token = await t.pair();
  const file = join(t.dir, 'data', 'push', 'state.json');
  const call = (path: string, method: string, body?: unknown, as = token) => (body === undefined ? t.request(path, { method, token: as }) : t.json(path, method, body, { token: as }));
  return {
    ...t,
    token,
    file,
    sent,
    service,
    go,
    clock,
    call,
    tick: () => push.tick(),
    /** The server stops and starts: the vault is locked, only the files remain. */
    restart: () => {
      t.vault.lock();
      push = make(join(t.dir, 'data'), new Vault({ dataDir: join(t.dir, 'data'), memoryKib: 1024 }));
    },
    pairAnother: async () => ((await (await t.json('/api/devices', 'POST', { passphrase: PASS, name: 'other' })).json()) as { token: string; device: { id: string } }),
    subscribe: async (name = 'phone', as = token, zone = ZONE) => {
      const b = browser(name);
      expect((await call('/api/push/address', 'PUT', { ...b.subscription, zone }, as)).status).toBe(200);
      return b;
    },
    set: (question: string, time: string, on = true, zone = ZONE) => call(`/api/push/questions/${question}`, 'PUT', { on, time, zone }),
    settings: async (as = token) => (await (await call('/api/push', 'GET', undefined, as)).json()) as { key: string; zone: string; questions: Record<string, { on: boolean; time: string }>; address: string | null; refused: number | null },
    asked: () => sent.map((s) => `${s.to} ${s.question}`),
    log: (type: string, payload: unknown, occurredAt: string) => call('/api/events', 'POST', { events: [{ id: crypto.randomUUID(), occurredAt, type, payload }] }),
  };
}

const food = { code: null, name: 'Rice', brand: null, per100g: { kcal: 130, protein: 3, carbs: 28, fat: 0, fiber: null, sugars: null, satFat: null, salt: null }, nova: null, score: null };
const meal = (name: string, date = '2026-12-30', entryId: string = crypto.randomUUID()) => ({ entryId, date, meal: name, grams: 100, food });

afterEach(() => vi.restoreAllMocks());

describe('questions by notification', () => {
  it('asks once at the time chosen, and again the next day', async () => {
    const t = await start();
    await t.subscribe();
    await t.set('lunch', '12:30');
    for (const at of ['08:59', '12:29']) {
      t.go(at);
      await t.tick();
    }
    expect(t.asked()).toEqual([]);
    for (const at of ['12:30', '12:31', '12:59', '13:30', '16:00']) {
      t.go(at);
      await t.tick();
    }
    expect(t.asked()).toEqual(['phone lunch']);
    t.go('2026-12-31T12:30:00+01:00');
    await t.tick();
    expect(t.asked()).toEqual(['phone lunch', 'phone lunch']);
  });

  it('sends the question and the day, readable by that phone only, signed by this server', async () => {
    const t = await start();
    const phone = await t.subscribe();
    t.go('09:00');
    await t.tick();
    const [message] = t.sent;
    expect(phone.read(message!.body)).toEqual({ question: 'breakfast', date: '2026-12-30' });
    expect(() => browser('phone').read(message!.body)).toThrow();
    expect(message!.headers).toMatchObject({ TTL: '3600', Urgency: 'high', 'Content-Encoding': 'aes128gcm' });
    const [, jwt = '', key = ''] = /^vapid t=([^,]+), k=(.+)$/.exec(message!.headers.Authorization!) ?? [];
    expect(key).toBe((await t.settings()).key);
    const [head = '', claims = '', signature = ''] = jwt.split('.');
    expect(JSON.parse(Buffer.from(claims, 'base64url').toString())).toMatchObject({ aud: 'https://web.push.apple.com', sub: 'mailto:push@example.com' });
    const point = Buffer.from(key, 'base64url');
    const jwk = { kty: 'EC', crv: 'P-256', x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33).toString('base64url') };
    expect(verify('sha256', Buffer.from(`${head}.${claims}`), { key: createPublicKey({ format: 'jwk', key: jwk }), dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url'))).toBe(true);
  });

  it('leaves out a meal already logged, or a session already done, while the vault is open', async () => {
    const t = await start();
    await t.subscribe();
    await t.log('food_entry', meal('breakfast'), '2026-12-30T07:30:00Z');
    // Logged for another meal and another day: lunch is still asked.
    await t.log('food_entry', meal('dinner'), '2026-12-30T07:31:00Z');
    await t.log('food_entry', meal('lunch', '2026-12-29'), '2026-12-30T07:32:00Z');
    await t.log('workout_set', { workoutId: crypto.randomUUID(), setId: crypto.randomUUID(), exerciseId: 'Squat', weightKg: 60, reps: 8, rir: null, warmup: false }, '2026-12-30T09:00:00Z');
    for (const at of ['09:00', '13:00', '18:00', '20:30']) {
      t.go(at);
      await t.tick();
    }
    expect(t.asked()).toEqual(['phone lunch']);
  });

  it('asks about a meal whose only food was deleted', async () => {
    const t = await start();
    await t.subscribe();
    const entryId = crypto.randomUUID();
    await t.log('food_entry', meal('breakfast', '2026-12-30', entryId), '2026-12-30T07:30:00Z');
    await t.log('food_entry_delete', { entryId }, '2026-12-30T07:31:00Z');
    t.go('09:00');
    await t.tick();
    expect(t.asked()).toEqual(['phone breakfast']);
  });

  it('asks while the vault is locked, without knowing the journal', async () => {
    const t = await start();
    await t.subscribe();
    await t.log('food_entry', meal('breakfast'), '2026-12-30T07:30:00Z');
    t.restart();
    t.go('09:00');
    await t.tick();
    expect(t.asked()).toEqual(['phone breakfast']);
  });

  it('does not ask again after a restart, even one that comes before the answer of the push service', async () => {
    const t = await start();
    await t.subscribe();
    t.go('09:00');
    t.service.answer = () => new Promise(() => undefined);
    void t.tick();
    await vi.waitFor(() => expect(t.sent).toHaveLength(1));
    t.restart();
    t.go('09:01');
    await t.tick();
    expect(t.sent).toHaveLength(1);
  });

  it('back within the hour it still asks, later it does not', async () => {
    const t = await start();
    await t.subscribe();
    t.go('09:50');
    t.restart();
    await t.tick();
    expect(t.asked()).toEqual(['phone breakfast']);
    // The push service drops it at the same moment.
    expect(t.sent[0]!.headers.TTL).toBe('600');
    t.go('14:30');
    t.restart();
    await t.tick();
    expect(t.sent).toHaveLength(1);
  });

  it('follows a time changed during the day', async () => {
    const t = await start();
    await t.subscribe();
    t.go('12:10');
    // Earlier than now: today's moment has passed, nothing jumps out.
    await t.set('lunch', '12:00');
    await t.tick();
    expect(t.asked()).toEqual([]);
    // Then later: that moment is still to come, and the old one is forgotten.
    await t.set('lunch', '14:00');
    t.go('13:00');
    await t.tick();
    expect(t.asked()).toEqual([]);
    t.go('14:00');
    await t.tick();
    expect(t.asked()).toEqual(['phone lunch']);
    // Already asked today: a new time counts from tomorrow.
    await t.set('lunch', '14:30');
    t.go('14:30');
    await t.tick();
    expect(t.sent).toHaveLength(1);
  });

  it('asks at once when the time chosen is this very minute', async () => {
    const t = await start();
    await t.subscribe();
    t.clock.now += 40_000;
    await t.set('lunch', '08:00');
    await t.tick();
    expect(t.asked()).toEqual(['phone lunch']);
  });

  it('turned off asks nothing; turned on or subscribed late waits for the next time', async () => {
    const t = await start('09:10');
    await t.subscribe();
    await t.tick();
    expect(t.asked()).toEqual([]);
    await t.set('lunch', '13:00', false);
    t.go('13:00');
    await t.tick();
    t.go('13:05');
    await t.set('lunch', '13:00', true);
    await t.tick();
    expect(t.asked()).toEqual([]);
  });

  it.each([
    ['the day clocks go forward', '2027-03-28T08:59:00+02:00', '2027-03-28T09:00:00+02:00'],
    ['the day they go back', '2027-10-31T08:59:00+01:00', '2027-10-31T09:00:00+01:00'],
  ])('keeps the time of the wall clock %s', async (_name, before, at) => {
    const t = await start();
    await t.subscribe();
    t.go(before);
    await t.tick();
    expect(t.asked()).toEqual([]);
    t.go(at);
    await t.tick();
    expect(t.asked()).toEqual(['phone breakfast']);
  });

  it('asks once for a time that does not exist, or exists twice', async () => {
    const t = await start();
    await t.subscribe();
    await t.set('training', '02:30');
    for (const at of ['2027-03-28T01:59:00+01:00', '2027-03-28T03:00:00+02:00', '2027-03-28T03:20:00+02:00', '2027-03-28T04:00:00+02:00']) {
      t.go(at);
      await t.tick();
    }
    expect(t.asked()).toEqual(['phone training']);
    for (const at of ['2027-10-31T02:30:00+02:00', '2027-10-31T02:30:00+01:00', '2027-10-31T03:30:00+01:00']) {
      t.go(at);
      await t.tick();
    }
    expect(t.sent).toHaveLength(2);
  });

  it('follows the phone to another time zone', async () => {
    const t = await start('12:00');
    const { subscription } = await t.subscribe();
    await t.call('/api/push/address', 'PUT', { ...subscription, zone: 'America/New_York' });
    t.go('13:00');
    await t.tick();
    expect(t.asked()).toEqual([]);
    t.go('2026-12-30T13:00:00-05:00');
    await t.tick();
    expect(t.asked()).toEqual(['phone lunch']);
    expect((await t.settings()).zone).toBe('America/New_York');
  });

  it('asks each phone once; one that is hard to reach is tried again until I answer on the other', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const t = await start();
    const other = await t.pairAnother();
    await t.subscribe();
    await t.subscribe('other', other.token);
    let down: PushAnswer = 'unsent';
    t.service.answer = (to) => (to.endsWith('other') ? down : 201);
    t.go('09:00');
    await t.tick();
    expect(t.asked()).toEqual(['phone breakfast', 'other breakfast']);
    // Not at every tick.
    t.go('09:01');
    await t.tick();
    expect(t.sent).toHaveLength(2);
    down = 503;
    t.go('09:05');
    await t.tick();
    expect(t.asked().slice(2)).toEqual(['other breakfast']);
    expect((await t.call('/api/push/answer', 'POST', { question: 'breakfast', date: '2026-12-30' })).status).toBe(200);
    t.go('09:10');
    await t.tick();
    expect(t.sent).toHaveLength(3);
    // The next question reaches both.
    down = 201;
    t.go('13:00');
    await t.tick();
    expect(t.asked().slice(3)).toEqual(['phone lunch', 'other lunch']);
  });

  it('an answer that arrives while the question is on its way stops the next try', async () => {
    const t = await start();
    await t.subscribe();
    let settle!: (answer: PushAnswer) => void;
    t.service.answer = () => new Promise((resolve) => (settle = resolve));
    t.go('09:00');
    const ticking = t.tick();
    await vi.waitFor(() => expect(t.sent).toHaveLength(1));
    await t.call('/api/push/answer', 'POST', { question: 'breakfast', date: '2026-12-30' });
    settle(500);
    await ticking;
    t.go('09:10');
    await t.tick();
    expect(t.sent).toHaveLength(1);
  });

  it('keeps the hour of an evening question after midnight, and takes its answer', async () => {
    const t = await start('22:00');
    await t.subscribe();
    await t.set('dinner', '23:50');
    t.service.answer = () => 503;
    t.go('23:50');
    await t.tick();
    t.service.answer = () => 201;
    t.go('2026-12-31T00:20:00+01:00');
    await t.tick();
    await t.tick();
    expect(t.asked()).toEqual(['phone dinner', 'phone dinner']);
    t.go('2026-12-31T23:50:00+01:00');
    await t.tick();
    expect(t.asked()).toEqual(['phone dinner', 'phone dinner', 'phone dinner']);
  });

  it('drops an evening question answered after midnight', async () => {
    const t = await start('22:00');
    await t.subscribe();
    await t.set('dinner', '23:50');
    t.service.answer = () => 503;
    t.go('23:50');
    await t.tick();
    t.go('2026-12-31T00:20:00+01:00');
    await t.call('/api/push/answer', 'POST', { question: 'dinner', date: '2026-12-30' });
    await t.tick();
    expect(t.asked()).toEqual(['phone dinner']);
  });

  it('asks a minute later when its file could not be written', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const t = await start();
    await t.subscribe();
    const dir = join(t.dir, 'data', 'push');
    chmodSync(dir, 0o500);
    t.go('09:00');
    await t.tick();
    expect(t.asked()).toEqual([]);
    chmodSync(dir, 0o700);
    t.go('09:01');
    await t.tick();
    expect(t.asked()).toEqual(['phone breakfast']);
  });

  it('tries again a phone that registered while its question was failing', async () => {
    const t = await start();
    const phone = await t.subscribe();
    t.service.answer = async () => {
      await t.call('/api/push/address', 'PUT', { ...phone.subscription, zone: ZONE });
      return 503;
    };
    t.go('09:00');
    await t.tick();
    t.service.answer = () => 201;
    t.go('09:10');
    await t.tick();
    expect(t.asked()).toEqual(['phone breakfast', 'phone breakfast']);
  });

  it('never tries again when the question may have arrived', async () => {
    const t = await start();
    await t.subscribe();
    t.service.answer = () => 'unknown';
    t.go('09:00');
    await t.tick();
    t.go('09:10');
    await t.tick();
    expect(t.sent).toHaveLength(1);
  });

  it.each([404, 410])('deletes an address refused for good (%i)', async (status) => {
    const t = await start();
    await t.subscribe();
    t.service.answer = () => status;
    t.go('09:00');
    await t.tick();
    expect((await t.settings()).address).toBeNull();
    expect(readFileSync(t.file, 'utf8')).not.toContain('web.push.apple.com');
  });

  it('keeps an address refused for another reason, and says so', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const t = await start();
    await t.subscribe();
    t.service.answer = () => 403;
    t.go('09:00');
    await t.tick();
    expect(await t.settings()).toMatchObject({ address: 'https://web.push.apple.com/phone', refused: 403 });
    t.service.answer = () => 201;
    t.go('13:00');
    await t.tick();
    expect((await t.settings()).refused).toBeNull();
  });

  it('stops asking a phone that was unpaired or turned them off', async () => {
    const t = await start();
    const other = await t.pairAnother();
    await t.subscribe();
    await t.subscribe('other', other.token);
    expect((await t.json(`/api/devices/${other.device.id}`, 'DELETE', { passphrase: PASS })).status).toBe(200);
    t.go('09:00');
    await t.tick();
    expect(t.asked()).toEqual(['phone breakfast']);
    await t.call('/api/push/address', 'DELETE');
    t.go('13:00');
    await t.tick();
    expect(t.sent).toHaveLength(1);
  });

  it('a phone with a new address is not asked again what it was asked today', async () => {
    const t = await start();
    await t.subscribe('old');
    t.go('09:00');
    await t.tick();
    await t.subscribe('new');
    await t.tick();
    expect(t.asked()).toEqual(['old breakfast']);
    t.go('13:00');
    await t.tick();
    expect(t.asked()).toEqual(['old breakfast', 'new lunch']);
  });
});

describe('what is kept outside the vault', () => {
  it('is only times, days and addresses, in a file nobody else can read', async () => {
    const t = await start();
    await t.subscribe();
    await t.log('food_entry', meal('breakfast'), '2026-12-30T07:30:00Z');
    t.go('09:00');
    await t.tick();
    expect(statSync(t.file).mode & 0o777).toBe(0o600);
    expect(statSync(join(t.file, '..')).mode & 0o777).toBe(0o700);
    const state = JSON.parse(readFileSync(t.file, 'utf8')) as Record<string, unknown> & { addresses: object[]; questions: Record<string, object> };
    expect(Object.keys(state).sort()).toEqual(['addresses', 'format', 'keys', 'questions', 'zone']);
    expect(Object.keys(state.addresses[0]!).sort()).toEqual(['auth', 'deviceId', 'endpoint', 'p256dh', 'refused', 'settled', 'since']);
    expect(Object.keys(state.questions.lunch!).sort()).toEqual(['on', 'since', 'time']);
  });

  it('makes the keys the first time they are asked for, and keeps them', async () => {
    const t = await start();
    expect(existsSync(t.file)).toBe(false);
    const { key } = await t.settings();
    expect(key).toMatch(/^[\w-]{87}$/);
    expect(JSON.parse(readFileSync(t.file, 'utf8'))).toMatchObject({ keys: { publicKey: key } });
    expect(JSON.stringify(await t.settings())).not.toContain((JSON.parse(readFileSync(t.file, 'utf8')) as { keys: { privateKey: string } }).keys.privateKey);
    expect((await t.settings()).key).toBe(key);
  });

  it('starts without asking anything, and keeps its keys, when its file cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const t = await start();
    await t.subscribe();
    const kept = readFileSync(t.file, 'utf8');
    chmodSync(t.file, 0o000);
    t.restart();
    t.go('09:00');
    await t.tick();
    expect(t.asked()).toEqual([]);
    chmodSync(t.file, 0o600);
    expect(readFileSync(t.file, 'utf8')).toBe(kept);
    t.restart();
    await t.tick();
    expect(t.asked()).toEqual(['phone breakfast']);
  });

  it('starts afresh when its file is damaged', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const t = await start();
    await t.subscribe();
    writeFileSync(t.file, '{"format":1');
    t.restart();
    t.go('09:00');
    await t.tick();
    expect(t.sent).toEqual([]);
    expect(existsSync(`${t.file}.bad`)).toBe(true);
  });
});

describe('push addresses', () => {
  it.each([
    'https://web.push.apple.com/QGrz',
    'https://fcm.googleapis.com/fcm/send/abc:def',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://wns2-par02p.notify.windows.com/w/?token=abc',
  ])('takes %s', (address) => expect(isPushAddress(address)).toBe(true));

  const REFUSED = [
    'http://web.push.apple.com/a',
    'https://web.push.apple.com:8443/a',
    'https://me:pass@web.push.apple.com/a',
    'https://127.0.0.1/a',
    'https://[::1]/a',
    'https://192.168.1.1/a',
    'https://169.254.169.254/latest',
    'https://localhost/a',
    'https://speech:8796/a',
    'https://push.apple.com.example.com/a',
    'https://evilpush.apple.com/a',
    'https://notify.windows.com.example.com/a',
    'https://example.com/web.push.apple.com',
    'https://web.push.apple.com./a',
    'file:///etc/passwd',
    'not an address',
    `https://web.push.apple.com/${'a'.repeat(1000)}`,
  ];
  it.each(REFUSED)('refuses %s', (address) => expect(isPushAddress(address)).toBe(false));

  it('refuses them from a phone and before calling them', async () => {
    const t = await start();
    const { subscription } = browser('x');
    for (const endpoint of REFUSED) expect((await t.call('/api/push/address', 'PUT', { ...subscription, endpoint, zone: ZONE })).status).toBe(400);
    const calls = vi.spyOn(globalThis, 'fetch');
    await expect(postPush('https://127.0.0.1/a', {}, new Uint8Array())).rejects.toThrow('not allowed');
    expect(calls).not.toHaveBeenCalled();
  });

  it('never follows a redirect, and tells a service never reached from one that went silent', async () => {
    const address = 'https://web.push.apple.com/a';
    const calls = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/' } }));
    expect(await postPush(address, {}, new Uint8Array(1))).toBe(302);
    expect(calls).toHaveBeenCalledTimes(1);
    expect(calls.mock.calls[0]![1]).toMatchObject({ redirect: 'manual' });
    calls.mockRejectedValueOnce(new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } }));
    expect(await postPush(address, {}, new Uint8Array(1))).toBe('unsent');
    calls.mockRejectedValueOnce(new DOMException('late', 'TimeoutError'));
    expect(await postPush(address, {}, new Uint8Array(1))).toBe('unknown');
  });

  it('refuses keys, times and zones that make no sense', async () => {
    const t = await start();
    const { subscription } = browser('x');
    const offCurve = Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 1)]).toString('base64url');
    for (const keys of [{ ...subscription.keys, p256dh: offCurve }, { ...subscription.keys, p256dh: 'abc' }, { ...subscription.keys, auth: 'abc' }]) {
      expect((await t.call('/api/push/address', 'PUT', { ...subscription, keys, zone: ZONE })).status).toBe(400);
    }
    expect((await t.call('/api/push/address', 'PUT', { ...subscription, zone: 'Mars/Base' })).status).toBe(400);
    for (const [question, time] of [['lunch', '24:00'], ['lunch', '9:00'], ['snack', '12:00']]) expect((await t.set(question!, time!)).status).toBe(400);
    expect((await t.call('/api/push/answer', 'POST', { question: 'lunch', date: 'today' })).status).toBe(400);
  });

  it('needs a paired phone and an open vault', async () => {
    const t = await start();
    expect((await t.call('/api/push', 'GET', undefined, 'mzn_wrong')).status).toBe(401);
    t.vault.lock();
    expect((await t.call('/api/push', 'GET')).status).toBe(423);
  });
});
