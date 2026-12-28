import { closeSync, copyFileSync, existsSync, fsyncSync, openSync, readdirSync, realpathSync, renameSync, rmSync } from 'node:fs';
import { basename, join } from 'node:path';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { pathToFileURL } from 'node:url';

import { loadConfig } from './config';
import { lockDataDir } from './datalock';
import { asVaultError, assertIntact, deriveKey, openEncrypted, readVaultFile, setAside } from './vault';

export function listSnapshots(dataDir: string): string[] {
  const dir = join(dataDir, 'snapshots');
  return existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => f.endsWith('.db'))
        .sort()
        .reverse()
    : [];
}

/**
 * Put a snapshot back as mizan.db. The snapshot is checked with the passphrase before anything
 * moves, and the current database (with its -wal and -shm) is kept in `set-aside/`.
 */
export async function restoreSnapshot(
  dataDir: string,
  name: string,
  passphrase: string,
): Promise<{ events: number; keptIn: string | null }> {
  const lock = lockDataDir(dataDir);
  if (!lock) throw new Error('the server is running: stop it first');
  const draft = join(dataDir, 'mizan.db.restore');
  const clean = () => {
    for (const suffix of ['', '-wal', '-shm', '-journal']) rmSync(`${draft}${suffix}`, { force: true });
  };
  try {
    if (basename(name) !== name || !listSnapshots(dataDir).includes(name)) throw new Error(`no such snapshot: ${name}`);
    const vaultPath = join(dataDir, 'vault.json');
    if (!existsSync(vaultPath)) throw new Error('vault.json is missing: copy the one saved with this snapshot first');
    const key = await deriveKey(passphrase, readVaultFile(vaultPath));

    clean();
    copyFileSync(join(dataDir, 'snapshots', name), draft);
    const db = openEncrypted(draft, key);
    let events: number;
    try {
      assertIntact(db);
      events = (db.prepare('SELECT count(*) AS n FROM events').get() as { n: number }).n;
      // Outside WAL mode, like every snapshot: that's how the next unlock knows to renew db_id.
      db.pragma('journal_mode = DELETE');
    } finally {
      db.close();
    }
    const fd = openSync(draft, 'r');
    fsyncSync(fd);
    closeSync(fd);

    // The database goes first: a crash in between leaves none (refused at unlock), never a stale one.
    const keptIn = setAside(dataDir, ['mizan.db', 'mizan.db-wal', 'mizan.db-shm']);
    renameSync(draft, join(dataDir, 'mizan.db'));
    return { events, keptIn };
  } catch (error) {
    if (asVaultError(error).reason === 'wrong_passphrase') {
      throw new Error('wrong passphrase, or a vault.json that does not match this snapshot', { cause: error });
    }
    throw error;
  } finally {
    clean();
    lock.release();
  }
}

/** Read one line without showing it on a terminal; piped input works too. */
function askPassphrase(): Promise<string> {
  process.stderr.write('Passphrase: ');
  const silent = new Writable({ write: (_chunk, _encoding, done) => done() });
  const rl = createInterface({ input: process.stdin, output: silent, terminal: process.stdin.isTTY === true });
  return new Promise((resolve) => {
    let answer = '';
    rl.once('line', (line) => {
      answer = line;
      rl.close();
    });
    rl.once('close', () => {
      process.stderr.write('\n');
      resolve(answer);
    });
  });
}

async function main(): Promise<void> {
  const { dataDir } = loadConfig();
  const name = process.argv[2];
  if (!name) {
    console.info(['Snapshots, newest first:', ...listSnapshots(dataDir)].join('\n'));
    return;
  }
  const { events, keptIn } = await restoreSnapshot(dataDir, name, await askPassphrase());
  console.info(`restored ${name}: ${events} events, integrity ok`);
  if (keptIn) console.info(`previous database kept in ${keptIn}`);
  console.info('Start the server and unlock it, then pair each phone again (Me → Pair again): it keeps its data and resends what the snapshot is missing.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  main().catch((error: unknown) => {
    console.error(`restore failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
