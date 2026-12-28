import Database from 'better-sqlite3-multiple-ciphers';
import { join } from 'node:path';

/**
 * One process at a time on a data folder: the server holds this for its whole life, and a restore
 * refuses to run while it is held. It's a SQLite file lock, so the kernel releases it if the
 * process dies, and it works between containers sharing the folder. Null when someone else has it.
 */
export function lockDataDir(dataDir: string): { release: () => void } | null {
  const db = new Database(join(dataDir, 'server.lock'), { timeout: 0 });
  try {
    db.exec('BEGIN EXCLUSIVE');
  } catch (error) {
    db.close();
    if ((error as { code?: string }).code?.startsWith('SQLITE_BUSY')) return null;
    throw error;
  }
  return { release: () => db.close() };
}
