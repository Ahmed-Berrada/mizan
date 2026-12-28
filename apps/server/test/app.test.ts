import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { PASS, setup } from './helpers';

const scan = (id: string, code = '3017620422003') => ({
  id,
  occurredAt: '2026-11-30T09:00:00+01:00',
  type: 'scan',
  payload: { code, source: 'camera' },
});
const ID1 = '0f8fad5b-d9cb-469f-a165-70867728950e';
const ID2 = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

describe('identity layer', () => {
  it('rejects requests without an allowlisted Tailscale login', async () => {
    const t = setup();
    expect((await t.request('/api/status', { login: null })).status).toBe(403);
    expect((await t.request('/api/status', { login: 'intruder@example.com' })).status).toBe(403);
    expect((await t.request('/api/status')).status).toBe(200);
  });

  it('matches logins case-insensitively', async () => {
    const t = setup();
    expect((await t.request('/api/status', { login: 'ME@Example.com' })).status).toBe(200);
  });
});

describe('vault', () => {
  it('starts uninitialized, inits once, and refuses a second init', async () => {
    const t = setup();
    expect(await (await t.request('/api/status')).json()).toMatchObject({ initialized: false, unlocked: false });
    expect((await t.json('/api/init', 'POST', { passphrase: PASS })).status).toBe(201);
    expect((await t.json('/api/init', 'POST', { passphrase: PASS })).status).toBe(409);
  });

  it('serialises concurrent inits: exactly one wins and the vault stays usable', async () => {
    const t = setup();
    const [a, b] = await Promise.all([
      t.json('/api/init', 'POST', { passphrase: PASS }),
      t.json('/api/init', 'POST', { passphrase: 'attacker passphrase 123' }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    t.vault.lock();
    expect((await t.json('/api/unlock', 'POST', { passphrase: PASS })).status).toBe(200);
  });

  it('serialises concurrent unlock guesses behind the lockout', async () => {
    const t = setup();
    await t.pair();
    t.vault.lock();
    const guesses = await Promise.all(
      Array.from({ length: 5 }, (_, i) => t.json('/api/unlock', 'POST', { passphrase: `wrong passphrase ${i}` })),
    );
    expect(guesses.map((r) => r.status)).toEqual([401, 429, 429, 429, 429]);
  });

  it('rejects short passphrases', async () => {
    const t = setup();
    expect((await t.json('/api/init', 'POST', { passphrase: 'short' })).status).toBe(400);
  });

  it('encrypts the database file (no plaintext SQLite header, no product codes)', async () => {
    const t = setup();
    const token = await t.pair();
    await t.json('/api/events', 'POST', { events: [scan(ID1)] }, { token });
    t.vault.lock();
    const bytes = readFileSync(join(t.dir, 'data', 'mizan.db'));
    expect(bytes.subarray(0, 15).toString()).not.toBe('SQLite format 3');
    expect(bytes.includes(Buffer.from('3017620422003'))).toBe(false);
  });

  it('is locked after a restart and data routes answer 423 until unlocked', async () => {
    const t = setup();
    const token = await t.pair();
    t.vault.lock();
    expect((await t.request('/api/me', { token })).status).toBe(423);
    expect((await t.json('/api/unlock', 'POST', { passphrase: PASS })).status).toBe(200);
    expect((await t.request('/api/me', { token })).status).toBe(200);
  });

  it('locks out wrong passphrases with a doubling wait', async () => {
    const t = setup();
    await t.pair();
    t.vault.lock();
    const wrong = { passphrase: 'definitely not the passphrase' };
    expect((await t.json('/api/unlock', 'POST', wrong)).status).toBe(401);
    const blocked = await t.json('/api/unlock', 'POST', { passphrase: PASS });
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('retry-after')).toBe('1');
    t.advance(1_000);
    expect((await t.json('/api/unlock', 'POST', wrong)).status).toBe(401);
    t.advance(1_000);
    expect((await t.json('/api/unlock', 'POST', { passphrase: PASS })).status).toBe(429);
    t.advance(1_000);
    expect((await t.json('/api/unlock', 'POST', { passphrase: PASS })).status).toBe(200);
  });
});

describe('device layer', () => {
  it('needs a valid bearer token for data routes', async () => {
    const t = setup();
    await t.pair();
    expect((await t.request('/api/me')).status).toBe(401);
    expect((await t.request('/api/me', { token: 'mzn_forged' })).status).toBe(401);
  });

  it('pairing needs the passphrase', async () => {
    const t = setup();
    await t.pair();
    const res = await t.json('/api/devices', 'POST', { passphrase: 'wrong passphrase here', name: 'x' });
    expect(res.status).toBe(401);
  });

  it('revoked tokens stop working', async () => {
    const t = setup();
    const token = await t.pair();
    const me = (await (await t.request('/api/me', { token })).json()) as { device: { id: string } };
    expect((await t.json(`/api/devices/${me.device.id}`, 'DELETE', { passphrase: PASS })).status).toBe(200);
    expect((await t.request('/api/me', { token })).status).toBe(401);
  });

  it('stores only a hash of the token', async () => {
    const t = setup();
    const token = await t.pair();
    const rows = t.vault.database.prepare('SELECT token_hash FROM devices').all() as { token_hash: string }[];
    expect(rows[0]?.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0]?.token_hash).not.toContain(token);
  });
});

describe('input hardening', () => {
  it('rejects bodies over 256 KB', async () => {
    const t = setup();
    const res = await t.request('/api/init', {
      method: 'POST',
      body: JSON.stringify({ passphrase: 'x'.repeat(300 * 1024) }),
      headers: { 'content-length': String(300 * 1024 + 20) },
    });
    expect(res.status).toBe(413);
  });

  it('rejects malformed JSON and invalid events', async () => {
    const t = setup();
    const token = await t.pair();
    expect((await t.request('/api/events', { method: 'POST', body: '{nope', token })).status).toBe(400);
    const bad = { events: [{ ...scan(ID1), payload: { code: "1'; DROP TABLE events;--", source: 'camera' } }, scan(ID2)] };
    const res = await t.json('/api/events', 'POST', bad, { token });
    // The invalid event is rejected by id; the valid one is still stored.
    expect(await res.json()).toMatchObject({ received: 2, added: 1, rejected: [ID1] });
    expect((await t.json('/api/events', 'POST', { events: 'nope' }, { token })).status).toBe(400);
  });

  it('treats FTS operators in search as plain text', async () => {
    const t = setup();
    const token = await t.pair();
    for (const q of ['skyr OR nutella', 'name:skyr', '"unbalanced', 'NEAR(a b)', '*', ')(']) {
      expect((await t.request(`/api/search?q=${encodeURIComponent(q)}`, { token })).status).toBe(200);
    }
  });

  it('rate-limits passphrase routes', async () => {
    const t = setup();
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) statuses.push((await t.json('/api/unlock', 'POST', { passphrase: 'x' })).status);
    expect(statuses.slice(0, 10).every((s) => s === 400)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
  });

  it('sends security headers', async () => {
    const t = setup();
    const res = await t.request('/api/status');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  });
});

describe('food data', () => {
  it('looks up a product by barcode', async () => {
    const t = setup();
    const token = await t.pair();
    const res = await t.request('/api/products/3017620422003', { token });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      product: { name: 'Nutella', nutriscore: { grade: 'e' }, stores: ['carrefour', 'auchan'], additives: ['e322'] },
      health: { label: 'bad', parts: expect.any(Array) },
    });
    expect((await t.request('/api/products/0000000000000', { token })).status).toBe(404);
    expect((await t.request('/api/products/abc', { token })).status).toBe(400);
  });

  it('searches accent-insensitively with prefixes', async () => {
    const t = setup();
    const token = await t.pair();
    const res = await t.request('/api/search?q=fraise%20sky', { token });
    const { products } = (await res.json()) as { products: { product: { name: string } }[] };
    expect(products.map((p) => p.product.name)).toEqual(['Skyr à la fraise']);
  });
});

describe('corrections', () => {
  it('applies my label values over the source data and trusts them', async () => {
    const t = setup();
    const token = await t.pair();
    const correction = {
      id: '9b2f4f4e-1c1a-4c43-9d6e-2f6b1d5a7c11',
      occurredAt: '2026-11-30T10:00:00Z',
      type: 'correction',
      payload: { code: '3017620422003', note: 'label says 31 g fat', values: { fat: 31, satFat: 10.6 } },
    };
    expect((await t.json('/api/events', 'POST', { events: [correction] }, { token })).status).toBe(200);
    const body = (await (await t.request('/api/products/3017620422003', { token })).json()) as {
      product: { per100g: { fat: number }; corrected: string[] };
    };
    expect(body.product.per100g.fat).toBe(31);
    expect(body.product.corrected).toEqual(['fat', 'satFat']);
  });
});

describe('barcode forms', () => {
  it('finds a product from any way of writing its code', async () => {
    const t = setup();
    const token = await t.pair();
    const found = async (code: string) => {
      const res = await t.request(`/api/products/${code}`, { token });
      return res.status === 200 ? ((await res.json()) as { product: { code: string } }).product.code : res.status;
    };
    expect(await found('0013000006408')).toBe('0013000006408');
    expect(await found('013000006408')).toBe('0013000006408'); // UPC-A
    expect(await found('00013000006408')).toBe('0013000006408'); // GTIN-14
    expect(await found('04252614')).toBe('0042100005264'); // UPC-E
    expect(await found('04252615')).toBe(404); // UPC-E with a wrong check digit
    expect(await found('20000001')).toBe('20000001'); // plain EAN-8
    // An exact match wins over any rewriting.
    expect(await found('01234565')).toBe('01234565');
    expect((await t.request('/api/products/013000006408/alternatives', { token })).status).toBe(200);
  });
});

describe('search results', () => {
  it('carry the same corrections, consensus and score as the product page', async () => {
    const t = setup();
    const token = await t.pair();
    const code = '3017620422003';
    const correction = {
      id: '9b2f4f4e-1c1a-4c43-9d6e-2f6b1d5a7c11',
      occurredAt: '2026-11-30T10:00:00Z',
      type: 'correction',
      payload: { code, note: 'label', values: { sugars: 1, carbs: 2 } },
    };
    await t.json('/api/events', 'POST', { events: [correction] }, { token });
    type Hit = { product: { corrected?: string[]; consensus: { n: number } | null }; health: { score: number } };
    const { products } = (await (await t.request('/api/search?q=nutella', { token })).json()) as { products: Hit[] };
    const page = (await (await t.request(`/api/products/${code}`, { token })).json()) as Hit;
    expect(products[0]?.product).toEqual(page.product);
    expect(products[0]?.product.corrected).toEqual(['carbs', 'sugars']);
    expect(products[0]?.product.consensus?.n).toBe(4);
    expect(products[0]?.health.score).toBe(page.health.score);
  });
});

describe('alternatives', () => {
  it('suggests better products from the same category, optionally per store', async () => {
    const t = setup();
    const token = await t.pair();
    // The two skyrs share a category; the plain one (A, NOVA 1) beats the strawberry one (B, NOVA 3, additive).
    const res = await t.request('/api/products/2000000000001/alternatives', { token });
    const body = (await res.json()) as { alternatives: { product: { code: string }; reasons: string[] }[] };
    expect(body.alternatives.map((a) => a.product.code)).toEqual(['3033490004743']);
    const atAldi = await t.request('/api/products/2000000000001/alternatives?store=aldi', { token });
    expect(((await atAldi.json()) as { alternatives: unknown[] }).alternatives).toEqual([]);
    expect((await t.request("/api/products/2000000000001/alternatives?store=x'%20OR", { token })).status).toBe(400);
  });
});

describe('events sync', () => {
  it('is idempotent and pages by sequence', async () => {
    const t = setup();
    const token = await t.pair();
    const first = await t.json('/api/events', 'POST', { events: [scan(ID1), scan(ID2)] }, { token });
    expect(await first.json()).toMatchObject({ received: 2, added: 2, rejected: [] });
    const again = await t.json('/api/events', 'POST', { events: [scan(ID1)] }, { token });
    expect(await again.json()).toMatchObject({ received: 1, added: 0, rejected: [] });

    const page = (await (await t.request('/api/events?since=0&limit=1', { token })).json()) as {
      events: { id: string }[];
      next: number;
    };
    expect(page.events.map((e) => e.id)).toEqual([ID1]);
    const rest = (await (await t.request(`/api/events?since=${page.next}`, { token })).json()) as {
      events: { id: string }[];
    };
    expect(rest.events.map((e) => e.id)).toEqual([ID2]);
  });
  it('tells phones which database and which server version they talk to', async () => {
    const t = setup();
    const token = await t.pair();
    const body = async (res: Response | Promise<Response>) =>
      (await (await res).json()) as { dbId: string; version: string };
    const me = await body(t.request('/api/me', { token }));
    expect(me.dbId).toMatch(/^[0-9a-f]{32}$/);
    expect(me.version).toMatch(/^\d+\.\d+\.\d+\+[0-9a-f]{8}$/);
    const both = { dbId: me.dbId, version: me.version };
    expect(await body(t.request('/api/events', { token }))).toMatchObject(both);
    expect(await body(t.json('/api/events', 'POST', { events: [scan(ID1)] }, { token }))).toMatchObject(both);
    const status = await body(t.request('/api/status'));
    expect(status.version).toBe(me.version);
    // Reachable before unlocking: it must not say anything about the encrypted database.
    expect(status).not.toHaveProperty('dbId');
  });
});
