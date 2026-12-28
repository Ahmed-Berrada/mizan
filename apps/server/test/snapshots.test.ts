import { randomUUID } from 'node:crypto';
import { copyFileSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { insertEvents } from '../src/userdb';
import { snapshotsToKeep, writeSnapshot } from '../src/snapshots';
import { Vault } from '../src/vault';
import { PASS, setup } from './helpers';

const HOUR = 3_600_000;
const START = Date.UTC(2026, 0, 5); // a Monday
const nameAt = (ms: number) => `mizan-${new Date(ms).toISOString().replace(/[:.]/g, '-')}.db`;
const dbFiles = (dataDir: string) => readdirSync(join(dataDir, 'snapshots')).filter((f) => f.endsWith('.db')).sort();

async function paired() {
  const t = setup();
  await t.pair();
  const device = (t.vault.database.prepare('SELECT id FROM devices').get() as { id: string }).id;
  const change = () =>
    insertEvents(t.vault.database, device, [
      { id: randomUUID(), type: 'weight', occurredAt: new Date().toISOString(), payload: { kg: 70 } },
    ]);
  return { ...t, dataDir: join(t.dir, 'data'), change };
}

describe('snapshotsToKeep', () => {
  it('keeps the last 3, one per day for 14 days and one per week for 8 weeks', () => {
    // Four a day for 100 days.
    const names = Array.from({ length: 400 }, (_, i) => nameAt(START + i * 6 * HOUR));
    const keep = snapshotsToKeep(names);
    expect(names.slice(-3).every((n) => keep.has(n))).toBe(true);
    // 14 days (the newest day holds the last 3 too: 2 more), then the 5 weeks (of 8) those days don't touch.
    expect(keep.size).toBe(14 + 2 + 5);
    // The oldest is the last one of the week that started 49 days before this one: day 55, 18:00.
    expect(names.findIndex((n) => keep.has(n))).toBe(55 * 4 + 3);
  });

  it('a burst of restarts does not push out older days', () => {
    const old = [nameAt(START), nameAt(START + 24 * HOUR)];
    const burst = Array.from({ length: 10 }, (_, i) => nameAt(START + 48 * HOUR + i * 60_000));
    expect([...snapshotsToKeep([...old, ...burst])].sort()).toEqual([...old, ...burst.slice(-3)]);
  });

  it('leaves files it did not name alone', () => {
    expect(snapshotsToKeep(['mizan-before-trip.db']).has('mizan-before-trip.db')).toBe(true);
  });
});

describe('writeSnapshot', () => {
  it('does nothing while locked', async () => {
    const t = await paired();
    t.vault.lock();
    expect(writeSnapshot(t.vault, t.dataDir)).toBeNull();
  });

  it('writes encrypted copies and prunes old ones', async () => {
    const t = await paired();
    for (let i = 0; i < 6; i++) {
      t.change();
      writeSnapshot(t.vault, t.dataDir, new Date(START + i * HOUR));
    }
    const files = dbFiles(t.dataDir);
    expect(files).toEqual([3, 4, 5].map((i) => nameAt(START + i * HOUR)));
    const bytes = readFileSync(join(t.dataDir, 'snapshots', files[2] as string));
    expect(bytes.subarray(0, 15).toString()).not.toBe('SQLite format 3');
  });

  it('writes nothing new when nothing changed, even after a restart', async () => {
    const t = await paired();
    expect(writeSnapshot(t.vault, t.dataDir, new Date(START))).not.toBeNull();
    // Reading (which updates last_seen_at) is not a change.
    t.vault.database.prepare('UPDATE devices SET last_seen_at = ?').run('2026-12-01');
    expect(writeSnapshot(t.vault, t.dataDir, new Date(START + HOUR))).toBeNull();
    t.vault.lock();
    const again = new Vault({ dataDir: t.dataDir, memoryKib: 1024 });
    await again.unlock(PASS);
    expect(writeSnapshot(again, t.dataDir, new Date(START + 2 * HOUR))).toBeNull();
    expect(dbFiles(t.dataDir)).toHaveLength(1);
    again.lock();
    await t.vault.unlock(PASS);
    t.change();
    expect(writeSnapshot(t.vault, t.dataDir, new Date(START + 3 * HOUR))).not.toBeNull();
  });

  it('writes again if the last snapshot disappeared or the record is unreadable', async () => {
    const t = await paired();
    rmSync(writeSnapshot(t.vault, t.dataDir, new Date(START)) as string);
    expect(writeSnapshot(t.vault, t.dataDir, new Date(START + HOUR))).not.toBeNull();
    writeFileSync(join(t.dataDir, 'snapshots', 'last.json'), '{');
    expect(writeSnapshot(t.vault, t.dataDir, new Date(START + 2 * HOUR))).not.toBeNull();
  });

  it('a snapshot + vault.json unlock with the passphrase and keep the data', async () => {
    const t = await paired();
    const snap = writeSnapshot(t.vault, t.dataDir) as string;
    t.vault.lock();
    for (const f of ['mizan.db', 'mizan.db-wal', 'mizan.db-shm']) rmSync(join(t.dataDir, f), { force: true });
    copyFileSync(snap, join(t.dataDir, 'mizan.db'));

    const restored = new Vault({ dataDir: t.dataDir, memoryKib: 1024 });
    expect(await restored.unlock(PASS)).toEqual({ ok: true });
    const devices = restored.database.prepare('SELECT name FROM devices').all();
    expect(devices).toEqual([{ name: 'phone' }]);
  });
});
