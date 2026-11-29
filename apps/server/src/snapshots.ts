import { mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import type { Vault } from './vault';

export const KEEP_SNAPSHOTS = 3;

/**
 * Write a consistent, still-encrypted copy of the user database into `<dataDir>/snapshots`
 * and keep only the newest ones. Backups copy this folder (plus vault.json), never the live DB.
 * Returns the snapshot path, or null while the vault is locked.
 */
export function writeSnapshot(vault: Vault, dataDir: string, now: Date = new Date()): string | null {
  if (!vault.unlocked) return null;
  const dir = join(dataDir, 'snapshots');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const name = `mizan-${now.toISOString().replace(/[:.]/g, '-')}.db`;
  const tmp = join(dir, `${name}.tmp`);
  rmSync(tmp, { force: true });
  vault.database.prepare('VACUUM INTO ?').run(tmp);
  renameSync(tmp, join(dir, name));

  const snapshots = readdirSync(dir)
    .filter((f) => /^mizan-.*\.db$/.test(f))
    .sort();
  for (const old of snapshots.slice(0, -KEEP_SNAPSHOTS)) rmSync(join(dir, old));
  return join(dir, name);
}
