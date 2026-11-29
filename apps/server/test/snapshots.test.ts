import { copyFileSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { Vault } from '../src/vault';
import { writeSnapshot } from '../src/snapshots';
import { PASS, setup } from './helpers';

describe('snapshots', () => {
  it('does nothing while locked', async () => {
    const t = setup();
    await t.pair();
    t.vault.lock();
    expect(writeSnapshot(t.vault, join(t.dir, 'data'))).toBeNull();
  });

  it('writes encrypted copies and keeps the newest three', async () => {
    const t = setup();
    await t.pair();
    const dataDir = join(t.dir, 'data');
    for (let i = 0; i < 5; i++) writeSnapshot(t.vault, dataDir, new Date(Date.UTC(2026, 10, 30, i)));
    const files = readdirSync(join(dataDir, 'snapshots')).sort();
    expect(files).toEqual([
      'mizan-2026-11-30T02-00-00-000Z.db',
      'mizan-2026-11-30T03-00-00-000Z.db',
      'mizan-2026-11-30T04-00-00-000Z.db',
    ]);
    const bytes = readFileSync(join(dataDir, 'snapshots', files[2] as string));
    expect(bytes.subarray(0, 15).toString()).not.toBe('SQLite format 3');
  });

  it('restores: a snapshot + vault.json unlock with the passphrase and keep the data', async () => {
    const t = setup();
    await t.pair();
    const dataDir = join(t.dir, 'data');
    const snap = writeSnapshot(t.vault, dataDir) as string;
    t.vault.lock();
    for (const f of ['mizan.db', 'mizan.db-wal', 'mizan.db-shm']) rmSync(join(dataDir, f), { force: true });
    copyFileSync(snap, join(dataDir, 'mizan.db'));

    const restored = new Vault({ dataDir, memoryKib: 1024 });
    expect(await restored.unlock(PASS)).toEqual({ ok: true });
    const devices = restored.database.prepare('SELECT name FROM devices').all();
    expect(devices).toEqual([{ name: 'phone' }]);
  });
});
