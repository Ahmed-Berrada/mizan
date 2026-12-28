import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { lockDataDir } from '../src/datalock';
import { listSnapshots, restoreSnapshot } from '../src/restore';
import { writeSnapshot } from '../src/snapshots';
import { dbId, insertEvents } from '../src/userdb';
import { Vault } from '../src/vault';
import { PASS, setup } from './helpers';

const weights = (n: number) =>
  Array.from({ length: n }, () => ({
    id: randomUUID(),
    type: 'weight' as const,
    occurredAt: new Date().toISOString(),
    payload: { kg: 70 },
  }));

/** A data folder after a crash (-wal and -shm present), with a snapshot of 200 of its 230 events. */
async function crashed() {
  const t = setup();
  await t.pair();
  const live = join(t.dir, 'data');
  const db = t.vault.database;
  const device = (db.prepare('SELECT id FROM devices').get() as { id: string }).id;
  insertEvents(db, device, weights(200));
  const snapshot = writeSnapshot(t.vault, live) as string;
  db.pragma('wal_checkpoint(RESTART)');
  insertEvents(db, device, weights(30));
  const dataDir = join(t.dir, 'crash');
  mkdirSync(join(dataDir, 'snapshots'), { recursive: true });
  for (const f of ['mizan.db', 'mizan.db-wal', 'mizan.db-shm', 'vault.json']) copyFileSync(join(live, f), join(dataDir, f));
  const [name] = listSnapshots(live) as [string];
  copyFileSync(snapshot, join(dataDir, 'snapshots', name));
  return { dataDir, name, id: dbId(db) };
}

describe('restoreSnapshot', () => {
  it('restores over a crashed database, keeps the old one, and renews the database id', async () => {
    const { dataDir, name, id } = await crashed();
    const result = await restoreSnapshot(dataDir, name, PASS);
    expect(result.events).toBe(200);
    expect(readdirSync(result.keptIn as string).sort()).toEqual(['mizan.db', 'mizan.db-shm', 'mizan.db-wal']);
    expect(existsSync(join(dataDir, 'mizan.db-wal'))).toBe(false);

    const vault = new Vault({ dataDir, memoryKib: 1024 });
    expect(await vault.unlock(PASS)).toEqual({ ok: true });
    expect(vault.database.pragma('integrity_check', { simple: true })).toBe('ok');
    expect(vault.database.prepare('SELECT count(*) AS n FROM events').get()).toEqual({ n: 200 });
    expect(dbId(vault.database)).not.toBe(id);
  });

  it('works when the database is gone', async () => {
    const { dataDir, name } = await crashed();
    for (const f of ['mizan.db', 'mizan.db-wal', 'mizan.db-shm']) rmSync(join(dataDir, f));
    expect(await restoreSnapshot(dataDir, name, PASS)).toEqual({ events: 200, keptIn: null });
  });

  it('changes nothing on a wrong passphrase, an unknown or a damaged snapshot', async () => {
    const { dataDir, name } = await crashed();
    const before = readdirSync(dataDir).sort();
    await expect(restoreSnapshot(dataDir, name, 'not the right phrase')).rejects.toThrow('wrong passphrase');
    await expect(restoreSnapshot(dataDir, '../mizan.db', PASS)).rejects.toThrow('no such snapshot');
    writeFileSync(join(dataDir, 'snapshots', 'broken.db'), 'not a database at all'.repeat(1000));
    await expect(restoreSnapshot(dataDir, 'broken.db', PASS)).rejects.toThrow();
    expect(readdirSync(dataDir).filter((f) => f !== 'server.lock').sort()).toEqual(before);
  });

  it('refuses while the server holds the data folder', async () => {
    const { dataDir, name } = await crashed();
    const server = lockDataDir(dataDir);
    expect(lockDataDir(dataDir)).toBeNull();
    await expect(restoreSnapshot(dataDir, name, PASS)).rejects.toThrow('stop it first');
    server?.release();
    await expect(restoreSnapshot(dataDir, name, PASS)).resolves.toMatchObject({ events: 200 });
  });

  it('runs as a command, with the passphrase on stdin', async () => {
    const { dataDir, name } = await crashed();
    const run = (args: string[], input = '') =>
      spawnSync(process.execPath, ['--import', 'tsx', 'src/restore.ts', ...args], {
        cwd: join(import.meta.dirname, '..'),
        env: { ...process.env, MIZAN_DATA_DIR: dataDir },
        input,
        encoding: 'utf8',
      });
    expect(run([]).stdout).toContain(name);
    const bad = run([name], 'not the right phrase\n');
    expect([bad.status, bad.stderr]).toEqual([1, expect.stringContaining('wrong passphrase')]);
    const good = run([name], `${PASS}\n`);
    expect([good.status, good.stdout]).toEqual([0, expect.stringContaining('200 events, integrity ok')]);
  }, 30_000);
});
