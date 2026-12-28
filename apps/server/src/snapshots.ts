import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { deletedPhotoIds, erasePhotos } from './photos';
import { dbId, listDevices } from './userdb';
import type { Vault } from './vault';

const KEEP_NEWEST = 3;
const KEEP_DAYS = 14;
const KEEP_WEEKS = 8;
const DAY_MS = 86_400_000;

/** Time in a snapshot name (`mizan-2026-11-30T02-00-00-000Z.db`), or null for any other file. */
function snapshotTime(name: string): number | null {
  const m = /^mizan-(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z\.db$/.exec(name);
  return m ? Date.parse(`${m[1]}T${m[2]}:${m[3]}:${m[4]}.${m[5]}Z`) : null;
}

/**
 * The newest 3, plus the newest of each of the last 14 days and 8 weeks. Days and weeks without a
 * snapshot don't count, so a long quiet period never empties the folder.
 */
export function snapshotsToKeep(names: string[]): Set<string> {
  const keep = new Set(names.filter((n) => snapshotTime(n) === null));
  const dated = names
    .map((name) => ({ name, time: snapshotTime(name) }))
    .filter((s): s is { name: string; time: number } => s.time !== null)
    .sort((a, b) => b.time - a.time);
  for (const s of dated.slice(0, KEEP_NEWEST)) keep.add(s.name);
  const newestPer = (bucket: (time: number) => number, count: number) => {
    const seen = new Set<number>();
    for (const s of dated) {
      const b = bucket(s.time);
      if (seen.has(b)) continue;
      if (seen.size === count) break;
      seen.add(b);
      keep.add(s.name);
    }
  };
  newestPer((t) => Math.floor(t / DAY_MS), KEEP_DAYS);
  // 1970-01-01 was a Thursday: shift by 3 days so weeks start on Monday.
  newestPer((t) => Math.floor((t / DAY_MS + 3) / 7), KEEP_WEEKS);
  return keep;
}

/** Changes with the events, the photos, the tokens and the devices, not with reads (last_seen_at). */
function contentSignature(vault: Vault): string {
  const db = vault.database;
  const events = db.prepare('SELECT count(*) AS n, max(seq) AS seq FROM events').get();
  const devices = listDevices(db).map((d) => [d.id, d.revokedAt]);
  const schema = db.pragma('user_version', { simple: true });
  const photos = db.prepare('SELECT id FROM photos ORDER BY id').all();
  const healthTokens = db.prepare('SELECT id, revoked_at FROM health_tokens ORDER BY id').all();
  return createHash('sha256').update(JSON.stringify([dbId(db), schema, events, devices, photos, healthTokens])).digest('hex');
}

/**
 * Write a consistent, still-encrypted copy of the user database into `<dataDir>/snapshots`, then
 * prune old ones. Backups copy this folder (plus vault.json), never the live DB.
 * Returns the snapshot path, or null while the vault is locked or when nothing changed.
 */
export function writeSnapshot(vault: Vault, dataDir: string, now: Date = new Date()): string | null {
  if (!vault.unlocked) return null;
  const dir = join(dataDir, 'snapshots');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  // A deletion that failed half-way, or photos brought back by a restore: finish the job first.
  const deleted = deletedPhotoIds(vault.database);
  if (deleted.length > 0) {
    try {
      erasePhotos(vault, deleted);
    } catch (err) {
      console.error('photos: could not erase deleted photos from the snapshots', err);
    }
  }
  const lastPath = join(dir, 'last.json');
  const signature = contentSignature(vault);
  try {
    const last = JSON.parse(readFileSync(lastPath, 'utf8')) as { file?: unknown; signature?: unknown };
    if (last.signature === signature && typeof last.file === 'string' && existsSync(join(dir, last.file))) return null;
  } catch {
    // No usable record of the last snapshot: write one.
  }

  const name = `mizan-${now.toISOString().replace(/[:.]/g, '-')}.db`;
  const tmp = join(dir, `${name}.tmp`);
  rmSync(tmp, { force: true });
  vault.database.prepare('VACUUM INTO ?').run(tmp);
  renameSync(tmp, join(dir, name));
  writeFileSync(lastPath, JSON.stringify({ file: name, signature }), { mode: 0o600 });

  const snapshots = readdirSync(dir).filter((f) => f.endsWith('.db'));
  const keep = snapshotsToKeep(snapshots);
  for (const old of snapshots) if (!keep.has(old)) rmSync(join(dir, old));
  return join(dir, name);
}
