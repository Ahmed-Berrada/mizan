import type Database from 'better-sqlite3-multiple-ciphers';
import { copyFileSync, existsSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import type { Vault } from './vault';

/**
 * Progress photos: only in the encrypted database and its snapshots. The app shrinks them and
 * draws them again before sending, which drops the place and time the camera wrote; the server
 * removes any metadata left.
 */

export const MAX_PHOTO_BYTES = 3 * 1024 * 1024;
const MAX_SIDE = 4096;

const ICC = Buffer.from('ICC_PROFILE\0', 'latin1');

/** Segments that change how the picture looks. Everything else (EXIF, XMP, comments, previews) goes. */
function keepSegment(marker: number, body: Buffer): boolean {
  if (marker === 0xfe) return false;
  if (marker < 0xe0 || marker > 0xef) return true;
  return marker === 0xe0 || marker === 0xee || (marker === 0xe2 && body.subarray(0, ICC.length).equals(ICC));
}

/** The same picture without metadata, or null when the bytes are not a whole JPEG. Judged on content only. */
export function cleanJpeg(input: Buffer): Buffer | null {
  if (input.length < 4 || input[0] !== 0xff || input[1] !== 0xd8) return null;
  const parts: Buffer[] = [input.subarray(0, 2)];
  let sized = false;
  let scanned = false;
  let i = 2;
  while (i + 1 < input.length) {
    if (input[i] !== 0xff) return null;
    const marker = input[i + 1] as number;
    if (marker === 0xff) {
      i += 1;
      continue;
    }
    if (marker === 0xd9) {
      // Whatever follows the end (a second picture, a depth map) is dropped.
      parts.push(input.subarray(i, i + 2));
      return sized && scanned ? Buffer.concat(parts) : null;
    }
    if (marker < 0xc0 || (marker >= 0xd0 && marker <= 0xd8) || i + 4 > input.length) return null;
    const end = i + 2 + input.readUInt16BE(i + 2);
    if (end < i + 4 || end > input.length) return null;
    const body = input.subarray(i + 4, end);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (body.length < 6) return null;
      const [height, width] = [body.readUInt16BE(1), body.readUInt16BE(3)];
      if (!height || !width || height > MAX_SIDE || width > MAX_SIDE) return null;
      sized = true;
    }
    let next = end;
    if (marker === 0xda) {
      // Picture data: it lasts until a marker that is neither an escaped FF nor a restart.
      scanned = true;
      for (;;) {
        next = input.indexOf(0xff, next);
        if (next < 0 || next + 1 >= input.length) return null;
        const m = input[next + 1] as number;
        if (m !== 0 && (m < 0xd0 || m > 0xd7)) break;
        next += 2;
      }
    }
    if (keepSegment(marker, body)) parts.push(input.subarray(i, next));
    i = next;
  }
  return null;
}

/** Photos I deleted, whatever is left of them. */
export function deletedPhotoIds(db: Database.Database): string[] {
  const rows = db.prepare("SELECT DISTINCT json_extract(payload, '$.photoId') AS id FROM events WHERE type = 'body_photo_delete'").all();
  return (rows as { id: string }[]).map((r) => r.id);
}

/** Never replaces a photo: `exists` means the id holds another picture. */
export function savePhoto(db: Database.Database, deviceId: string, id: string, jpeg: Buffer): 'saved' | 'exists' | 'deleted' {
  if (deletedPhotoIds(db).includes(id)) return 'deleted';
  const stored = readPhoto(db, id);
  if (stored) return stored.equals(jpeg) ? 'saved' : 'exists';
  db.prepare('INSERT INTO photos (id, device_id, created_at, jpeg) VALUES (?, ?, ?, ?)').run(id, deviceId, new Date().toISOString(), jpeg);
  return 'saved';
}

export function readPhoto(db: Database.Database, id: string): Buffer | null {
  return (db.prepare('SELECT jpeg FROM photos WHERE id = ?').get(id) as { jpeg: Buffer } | undefined)?.jpeg ?? null;
}

function erase(db: Database.Database, ids: string[]): number {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'photos'").get()) return 0;
  return db.prepare('DELETE FROM photos WHERE id IN (SELECT value FROM json_each(?))').run(JSON.stringify(ids)).changes;
}

/**
 * Delete photos for good: from the database, then from every snapshot that holds them. A snapshot
 * is changed on a copy that then takes its place, so a crash never leaves a damaged one. A snapshot
 * that can't be opened is named in `failed` and never stops the others.
 */
export function erasePhotos(vault: Vault, ids: string[]): { found: boolean; failed: string[] } {
  let found = erase(vault.database, ids) > 0;
  // Pages still in the log hold the old bytes.
  if (found) vault.database.pragma('wal_checkpoint(TRUNCATE)');
  const dir = join(vault.dataDir, 'snapshots');
  const failed: string[] = [];
  if (!existsSync(dir)) return { found, failed };
  for (const name of readdirSync(dir).filter((f) => f.endsWith('.db'))) {
    try {
      if (eraseFromSnapshot(vault, join(dir, name), ids)) found = true;
    } catch (err) {
      failed.push(name);
      console.error(`photos: could not erase deleted photos from the snapshot ${name}`, err);
    }
  }
  return { found, failed };
}

function eraseFromSnapshot(vault: Vault, path: string, ids: string[]): boolean {
  const probe = vault.openCopy(path);
  try {
    const holds =
      probe.prepare("SELECT 1 FROM sqlite_master WHERE name = 'photos'").get() !== undefined &&
      probe.prepare('SELECT 1 FROM photos WHERE id IN (SELECT value FROM json_each(?))').get(JSON.stringify(ids)) !== undefined;
    if (!holds) return false;
  } finally {
    probe.close();
  }
  const tmp = `${path}.tmp`;
  const clean = () => {
    for (const suffix of ['', '-journal']) rmSync(`${tmp}${suffix}`, { force: true });
  };
  clean();
  try {
    copyFileSync(path, tmp);
    const db = vault.openCopy(tmp);
    try {
      erase(db, ids);
      db.exec('VACUUM');
    } finally {
      db.close();
    }
    renameSync(tmp, path);
  } finally {
    clean();
  }
  return true;
}
