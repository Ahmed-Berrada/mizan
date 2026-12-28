import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { MizanEvent } from '@mizan/core';

import { writeSnapshot } from '../src/snapshots';
import { dbId, insertEvents } from '../src/userdb';
import { Vault } from '../src/vault';
import { PASS, setup } from './helpers';

const WRONG = 'a completely different phrase';
const DB_FILES = ['mizan.db', 'mizan.db-wal', 'mizan.db-shm'];
const open = (dataDir: string) => new Vault({ dataDir, memoryKib: 1024, now: () => 1 });
const weight = (): MizanEvent => ({ id: randomUUID(), type: 'weight', occurredAt: new Date().toISOString(), payload: { kg: 70 } });
const eventCount = (v: Vault) => (v.database.prepare('SELECT count(*) AS n FROM events').get() as { n: number }).n;
const integrity = (v: Vault) => v.database.pragma('integrity_check', { simple: true });

async function paired() {
  const t = setup();
  await t.pair();
  const dataDir = join(t.dir, 'data');
  const device = (t.vault.database.prepare('SELECT id FROM devices').get() as { id: string }).id;
  return { ...t, dataDir, device };
}

let logged: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  logged.mockRestore();
});

describe('missing files', () => {
  it('never creates an empty database when mizan.db is gone', async () => {
    const t = await paired();
    t.vault.lock();
    for (const f of DB_FILES) rmSync(join(t.dataDir, f), { force: true });
    for (const phrase of [WRONG, PASS]) {
      const res = await t.json('/api/unlock', 'POST', { passphrase: phrase });
      expect([res.status, await res.json()]).toEqual([500, { error: 'vault_damaged' }]);
    }
    expect(existsSync(join(t.dataDir, 'mizan.db'))).toBe(false);
    expect(await (await t.request('/api/status')).json()).toMatchObject({ unlocked: false, damaged: true });
  });

  it('refuses an empty or truncated mizan.db', async () => {
    const t = await paired();
    t.vault.lock();
    for (const f of DB_FILES) rmSync(join(t.dataDir, f), { force: true });
    writeFileSync(join(t.dataDir, 'mizan.db'), '');
    expect(await open(t.dataDir).unlock(WRONG)).toEqual({ ok: false, reason: 'vault_damaged' });
    expect(statSync(join(t.dataDir, 'mizan.db')).size).toBe(0);
  });

  it('refuses to init over a database or snapshots without vault.json, and deletes nothing', async () => {
    const t = await paired();
    const settings = readFileSync(join(t.dataDir, 'vault.json'));
    writeSnapshot(t.vault, t.dataDir);
    t.vault.lock();
    rmSync(join(t.dataDir, 'vault.json'));
    const before = readFileSync(join(t.dataDir, 'mizan.db'));
    const res = await t.json('/api/init', 'POST', { passphrase: PASS });
    expect([res.status, await res.json()]).toEqual([500, { error: 'vault_damaged' }]);
    expect(readFileSync(join(t.dataDir, 'mizan.db')).equals(before)).toBe(true);

    // Snapshots alone are enough to refuse.
    for (const f of DB_FILES) rmSync(join(t.dataDir, f), { force: true });
    await expect(open(t.dataDir).init(PASS)).rejects.toMatchObject({ reason: 'vault_damaged' });
    expect(readdirSync(join(t.dataDir, 'snapshots')).filter((f) => f.endsWith('.db'))).toHaveLength(1);

    writeFileSync(join(t.dataDir, 'mizan.db'), before);
    writeFileSync(join(t.dataDir, 'vault.json'), settings);
    expect(await open(t.dataDir).unlock(PASS)).toEqual({ ok: true });
  });

  it('recovers from an init interrupted before anything was stored', async () => {
    const t = setup();
    const dataDir = join(t.dir, 'data');
    writeFileSync(join(dataDir, 'vault.json.tmp'), '{');
    writeFileSync(join(dataDir, 'mizan.db.init'), 'partial');
    expect((await t.json('/api/init', 'POST', { passphrase: PASS })).status).toBe(201);
    t.vault.lock();
    expect(await open(dataDir).unlock(PASS)).toEqual({ ok: true });
  });
});

describe('file errors are not wrong passphrases', () => {
  it.skipIf(process.getuid?.() === 0)('reports unreadable files as storage_error, without a lockout, and logs it', async () => {
    const t = await paired();
    t.vault.lock();
    for (const file of ['mizan.db', 'vault.json']) {
      chmodSync(join(t.dataDir, file), 0o000);
      for (let i = 0; i < 2; i++) {
        const res = await t.json('/api/unlock', 'POST', { passphrase: PASS });
        expect([res.status, await res.json()]).toEqual([503, { error: 'storage_error' }]);
      }
      chmodSync(join(t.dataDir, file), 0o600);
    }
    expect(logged).toHaveBeenCalled();
    expect(existsSync(join(t.dataDir, 'lockout.json'))).toBe(false);
    expect((await t.json('/api/unlock', 'POST', { passphrase: PASS })).status).toBe(200);
  });

  it.skipIf(process.getuid?.() === 0)('refuses a read-only database', async () => {
    const t = await paired();
    t.vault.lock();
    chmodSync(join(t.dataDir, 'mizan.db'), 0o400);
    expect(await open(t.dataDir).unlock(PASS)).toEqual({ ok: false, reason: 'storage_error' });
  });

  it('reports a broken vault.json as damaged', async () => {
    const t = await paired();
    t.vault.lock();
    writeFileSync(join(t.dataDir, 'vault.json'), '{"version":1');
    expect(await open(t.dataDir).unlock(PASS)).toEqual({ ok: false, reason: 'vault_damaged' });
  });

  it('still counts a real wrong key', async () => {
    const t = await paired();
    t.vault.lock();
    const v = open(t.dataDir);
    expect(await v.unlock(WRONG)).toEqual({ ok: false, reason: 'wrong_passphrase' });
    expect(await v.unlock(PASS)).toMatchObject({ ok: false, reason: 'locked_out' });
  });
});

describe('write-ahead log', () => {
  /** A data folder as left by a crash: database, its -wal and vault.json. */
  async function crashed() {
    const t = await paired();
    for (let i = 0; i < 30; i++) insertEvents(t.vault.database, t.device, Array.from({ length: 100 }, weight));
    const snapshot = writeSnapshot(t.vault, t.dataDir) as string;
    const atSnapshot = eventCount(t.vault);
    t.vault.database.pragma('wal_checkpoint(RESTART)');
    for (let i = 0; i < 30; i++) insertEvents(t.vault.database, t.device, [weight()]);
    const dir = join(t.dir, 'crash');
    mkdirSync(dir);
    for (const f of ['mizan.db', 'mizan.db-wal', 'vault.json']) copyFileSync(join(t.dataDir, f), join(dir, f));
    return { dir, snapshot, atSnapshot, atCrash: eventCount(t.vault), id: dbId(t.vault.database) };
  }

  it('replays its own -wal after a crash', async () => {
    const c = await crashed();
    const v = open(c.dir);
    expect(await v.unlock(PASS)).toEqual({ ok: true });
    expect([eventCount(v), integrity(v), dbId(v.database)]).toEqual([c.atCrash, 'ok', c.id]);
  });

  it('sets aside a -wal left over from the database a snapshot replaced', async () => {
    const c = await crashed();
    copyFileSync(c.snapshot, join(c.dir, 'mizan.db'));
    const v = open(c.dir);
    expect(await v.unlock(PASS)).toEqual({ ok: true });
    expect([eventCount(v), integrity(v)]).toEqual([c.atSnapshot, 'ok']);
    expect(readdirSync(join(c.dir, 'set-aside')).length).toBe(1);
  });

  it('a wrong passphrase leaves the -wal alone', async () => {
    const c = await crashed();
    copyFileSync(c.snapshot, join(c.dir, 'mizan.db'));
    expect(await open(c.dir).unlock(WRONG)).toEqual({ ok: false, reason: 'wrong_passphrase' });
    expect(existsSync(join(c.dir, 'mizan.db-wal'))).toBe(true);
    expect(existsSync(join(c.dir, 'set-aside'))).toBe(false);
  });

  it('gives a restored snapshot a new database id, once', async () => {
    const c = await crashed();
    copyFileSync(c.snapshot, join(c.dir, 'mizan.db'));
    const v = open(c.dir);
    await v.unlock(PASS);
    const restored = dbId(v.database);
    expect(restored).toMatch(/^[0-9a-f]{32}$/);
    expect(restored).not.toBe(c.id);
    v.lock();
    await v.unlock(PASS);
    expect(dbId(v.database)).toBe(restored);
  });
});

describe('crash and restore', () => {
  it('opens after a crash at any point of a checkpoint', async () => {
    const t = await paired();
    const at = (f: string) => join(t.dataDir, f);
    t.vault.database.pragma('wal_checkpoint(TRUNCATE)');
    const before = readFileSync(at('mizan.db'));
    for (let i = 0; i < 10; i++) insertEvents(t.vault.database, t.device, Array.from({ length: 60 }, weight));
    const log = readFileSync(at('mizan.db-wal'));
    t.vault.database.pragma('wal_checkpoint(TRUNCATE)');
    t.vault.lock();
    const after = readFileSync(at('mizan.db'));
    expect(after.length).toBeGreaterThan(before.length);

    const PAGE = 4096;
    const pages = after.length / PAGE;
    for (const done of [0, 1, 2, Math.floor(pages / 3), Math.floor(pages / 2), pages - 1, pages]) {
      // The first `done` pages reached the disk, the others are still the old ones.
      const half = Buffer.concat([after.subarray(0, done * PAGE), before.subarray(done * PAGE)]);
      for (const f of DB_FILES) rmSync(at(f), { force: true });
      writeFileSync(at('mizan.db'), half);
      writeFileSync(at('mizan.db-wal'), log);
      const v = open(t.dataDir);
      expect([done, await v.unlock(PASS)]).toEqual([done, { ok: true }]);
      expect([done, eventCount(v), integrity(v)]).toEqual([done, 600, 'ok']);
      v.lock();
    }
    expect(existsSync(at('set-aside'))).toBe(false);
  });

  it('asks every phone to pair again after a restore', async () => {
    const t = await paired();
    writeSnapshot(t.vault, t.dataDir);
    const id = dbId(t.vault.database);
    t.vault.lock();
    const [snapshot] = readdirSync(join(t.dataDir, 'snapshots')).filter((f) => f.endsWith('.db'));
    for (const f of DB_FILES) rmSync(join(t.dataDir, f), { force: true });
    copyFileSync(join(t.dataDir, 'snapshots', snapshot as string), join(t.dataDir, 'mizan.db'));
    const v = open(t.dataDir);
    expect(await v.unlock(PASS)).toEqual({ ok: true });
    expect(dbId(v.database)).not.toBe(id);
    expect(v.database.prepare('SELECT count(*) AS n FROM devices WHERE revoked_at IS NULL').get()).toEqual({ n: 0 });
  });
});
