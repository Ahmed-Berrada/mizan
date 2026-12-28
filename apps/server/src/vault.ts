import { Algorithm, hashRaw } from '@node-rs/argon2';
import Database from 'better-sqlite3-multiple-ciphers';
import { randomBytes } from 'node:crypto';
import { accessSync, constants, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

import { migrate, renewDbId } from './userdb';

/** Settings needed to re-derive the key. Nothing in here is secret. */
const vaultFileSchema = z.object({
  version: z.literal(1),
  kdf: z.literal('argon2id'),
  salt: z.string().regex(/^[0-9a-f]{32}$/),
  memoryKib: z.number().int().min(1024),
  iterations: z.number().int().min(1),
  parallelism: z.number().int().min(1),
});
type VaultFile = z.infer<typeof vaultFileSchema>;

export const MIN_PASSPHRASE = 12;

/** Files missing, truncated or corrupt: a restore is needed, no passphrase will help. */
type VaultFault = 'vault_damaged' | 'storage_error';

export class VaultError extends Error {
  constructor(
    readonly reason: VaultFault | 'wrong_passphrase',
    message: string,
  ) {
    super(message);
    this.name = 'VaultError';
  }
}

export type UnlockResult =
  | { ok: true }
  | { ok: false; reason: 'not_initialized' | 'wrong_passphrase' | VaultFault }
  | { ok: false; reason: 'locked_out'; retryAfterSeconds: number };

export interface VaultOptions {
  dataDir: string;
  memoryKib: number;
  now?: () => number;
}

/**
 * Owns the encrypted user database. Locked after every start: the key only lives in memory
 * after a correct passphrase. Wrong passphrases trigger a lockout that doubles each time.
 */
export class Vault {
  private db: Database.Database | null = null;
  /** Only while unlocked, to open my own snapshots. */
  private key: Buffer | null = null;
  private failures = 0;
  private lockedUntil = 0;
  /** Serialises init/unlock so parallel guesses can't all slip past the lockout check. */
  private queue: Promise<unknown> = Promise.resolve();
  private readonly vaultPath: string;
  private readonly lockoutPath: string;
  private readonly dbPath: string;
  private readonly now: () => number;

  constructor(private readonly options: VaultOptions) {
    mkdirSync(options.dataDir, { recursive: true, mode: 0o700 });
    this.vaultPath = join(options.dataDir, 'vault.json');
    this.dbPath = join(options.dataDir, 'mizan.db');
    this.lockoutPath = join(options.dataDir, 'lockout.json');
    this.now = options.now ?? Date.now;
    // The lockout survives restarts, so restarting the container doesn't reset the backoff.
    try {
      const saved = JSON.parse(readFileSync(this.lockoutPath, 'utf8')) as { failures?: unknown; lockedUntil?: unknown };
      if (typeof saved.failures === 'number' && typeof saved.lockedUntil === 'number') {
        this.failures = saved.failures;
        this.lockedUntil = saved.lockedUntil;
      }
    } catch {
      // No lockout recorded.
    }
  }

  private serial<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private saveLockout(): void {
    try {
      writeFileSync(this.lockoutPath, JSON.stringify({ failures: this.failures, lockedUntil: this.lockedUntil }), { mode: 0o600 });
    } catch (error) {
      console.error('vault: could not save the lockout state', error);
    }
  }

  get initialized(): boolean {
    return existsSync(this.vaultPath);
  }

  /** vault.json without its database, or data without vault.json: something must be restored. */
  get damaged(): boolean {
    return this.initialized ? !hasContent(this.dbPath) : this.hasData();
  }

  /** Any trace of an existing vault besides vault.json. */
  private hasData(): boolean {
    if ([this.dbPath, `${this.dbPath}-wal`].some((f) => existsSync(f))) return true;
    const snapshots = join(this.options.dataDir, 'snapshots');
    return existsSync(snapshots) && readdirSync(snapshots).some((f) => f.endsWith('.db'));
  }

  get unlocked(): boolean {
    return this.db !== null;
  }

  /** The open database. Callers must check `unlocked` first. */
  get database(): Database.Database {
    if (!this.db) throw new Error('vault is locked');
    return this.db;
  }

  /** Create the vault. Serialised: of two concurrent calls, the second fails cleanly. */
  init(passphrase: string): Promise<void> {
    return this.serial(() => this.initOnce(passphrase));
  }

  private async initOnce(passphrase: string): Promise<void> {
    if (this.initialized) throw new Error('vault already initialized');
    // The salt is in vault.json: without it this data can't be read, but it may still be found in
    // a backup. Never write over it.
    if (this.hasData()) {
      const error = new VaultError('vault_damaged', 'data exists without vault.json: restore vault.json, or move the data away');
      console.error(`vault: init refused, ${error.message}`);
      throw error;
    }
    const settings: VaultFile = {
      version: 1,
      kdf: 'argon2id',
      salt: randomBytes(16).toString('hex'),
      memoryKib: this.options.memoryKib,
      iterations: 3,
      parallelism: 1,
    };
    const key = await deriveKey(passphrase, settings);
    // Built under another name, so an interrupted init leaves no mizan.db behind.
    const draft = `${this.dbPath}.init`;
    for (const suffix of ['', '-journal']) rmSync(`${draft}${suffix}`, { force: true });
    const db = openEncrypted(draft, key, { create: true });
    migrate(db);
    db.close();
    const tmp = `${this.vaultPath}.tmp`;
    writeFileSync(tmp, JSON.stringify(settings, null, 2), { mode: 0o600 });
    renameSync(draft, this.dbPath);
    renameSync(tmp, this.vaultPath);
    this.db = openLive(this.dbPath, key);
    this.key = key;
  }

  unlock(passphrase: string): Promise<UnlockResult> {
    return this.serial(() => this.unlockOnce(passphrase));
  }

  private async unlockOnce(passphrase: string): Promise<UnlockResult> {
    if (!this.initialized) return { ok: false, reason: 'not_initialized' };
    const wait = this.lockedUntil - this.now();
    if (wait > 0) return { ok: false, reason: 'locked_out', retryAfterSeconds: Math.ceil(wait / 1000) };
    try {
      await this.verify(passphrase);
    } catch (error) {
      const { reason, message } = asVaultError(error);
      if (reason !== 'wrong_passphrase') {
        console.error(`vault: unlock failed (${reason}): ${message}`);
        return { ok: false, reason };
      }
      this.failures += 1;
      this.lockedUntil = this.now() + Math.min(2 ** (this.failures - 1), 3600) * 1000;
      this.saveLockout();
      return { ok: false, reason };
    }
    if (this.failures > 0) {
      this.failures = 0;
      this.lockedUntil = 0;
      this.saveLockout();
    }
    return { ok: true };
  }

  /** Check a passphrase. Opens the database on success if it was locked. */
  private async verify(passphrase: string): Promise<void> {
    const key = await deriveKey(passphrase, readVaultFile(this.vaultPath));
    if (!hasContent(this.dbPath)) throw new VaultError('vault_damaged', 'mizan.db is missing or empty: restore a snapshot');
    // SQLite opens a read-only file without a word and would only fail at the first meal logged.
    accessSync(this.dbPath, constants.R_OK | constants.W_OK);
    if (this.db) {
      openEncrypted(this.dbPath, key).close();
      return;
    }
    dropForeignWal(this.options.dataDir, this.dbPath, key);
    this.db = openLive(this.dbPath, key);
    this.key = key;
  }

  lock(): void {
    this.db?.close();
    this.db = null;
    this.key?.fill(0);
    this.key = null;
  }

  get dataDir(): string {
    return this.options.dataDir;
  }

  /** Open a copy of this vault's database (a snapshot). Callers close it. */
  openCopy(path: string): Database.Database {
    if (!this.key) throw new Error('vault is locked');
    return openEncrypted(path, this.key);
  }
}

export function readVaultFile(path: string): VaultFile {
  const text = readFileSync(path, 'utf8');
  try {
    return vaultFileSchema.parse(JSON.parse(text));
  } catch {
    throw new VaultError('vault_damaged', 'vault.json is not readable: restore it from a backup');
  }
}

function hasContent(path: string): boolean {
  return existsSync(path) && statSync(path).size > 0;
}

/** Sort failures: only SQLITE_NOTADB (the first page doesn't decrypt) means a wrong key. */
export function asVaultError(error: unknown): VaultError {
  if (error instanceof VaultError) return error;
  const { code = '', message = String(error) } = error as { code?: string; message?: string };
  if (code === 'SQLITE_NOTADB') return new VaultError('wrong_passphrase', message);
  if (code.startsWith('SQLITE_CORRUPT')) return new VaultError('vault_damaged', message);
  return new VaultError('storage_error', `${code} ${message}`);
}

/** Move files into `<dataDir>/set-aside/<time>/`. Nothing in there is ever deleted. */
export function setAside(dataDir: string, files: string[]): string | null {
  const present = files.filter((f) => existsSync(join(dataDir, f)));
  if (present.length === 0) return null;
  const parent = join(dataDir, 'set-aside');
  mkdirSync(parent, { recursive: true, mode: 0o700 });
  const base = join(parent, new Date().toISOString().replace(/[:.]/g, '-'));
  let dir = base;
  for (let i = 2; existsSync(dir); i++) dir = `${base}-${i}`;
  mkdirSync(dir, { mode: 0o700 });
  for (const f of present) renameSync(join(dataDir, f), join(dir, f));
  return dir;
}

/** Full integrity check of a database file. Throws a VaultError when it fails. */
export function assertIntact(db: Database.Database): void {
  const result = db.pragma('integrity_check(1)', { simple: true });
  if (result !== 'ok') throw new VaultError('vault_damaged', `integrity check: ${String(result)}`);
}

/**
 * SQLite replays any -wal it finds next to a database, even one that belonged to another file:
 * a snapshot copied over mizan.db would be corrupted by the old log. Try on copies first, and
 * move the log aside when it isn't this database's.
 */
function dropForeignWal(dataDir: string, dbPath: string, key: Buffer): void {
  const wal = `${dbPath}-wal`;
  if (!hasContent(wal)) return;
  const probe = `${dbPath}.probe`;
  const clean = () => {
    for (const suffix of ['', '-wal', '-shm', '-journal']) rmSync(`${probe}${suffix}`, { force: true });
  };
  const probeDb = <T>(withWal: boolean, read: (db: Database.Database) => T): T => {
    clean();
    copyFileSync(dbPath, probe);
    if (withWal) copyFileSync(wal, `${probe}-wal`);
    const db = openEncrypted(probe, key);
    try {
      return read(db);
    } finally {
      db.close();
    }
  };
  /** The error found, or null. A full disk says nothing about the files: it's always thrown. */
  const problem = (task: () => void): unknown => {
    try {
      task();
      return null;
    } catch (error) {
      if (asVaultError(error).reason === 'storage_error') throw error;
      return error;
    }
  };
  try {
    // Snapshots are written outside WAL mode, so a log next to one is always a leftover.
    let snapshot = false;
    const alone = problem(() => {
      snapshot = probeDb(false, (db) => db.pragma('journal_mode', { simple: true })) !== 'wal';
    });
    let foreign = snapshot;
    // After a crash during a checkpoint, mizan.db makes sense only together with its log: never
    // judge it alone first. The log is foreign when mizan.db is intact without it but not with it.
    if (!snapshot && problem(() => probeDb(true, assertIntact))) {
      const damage = alone ?? problem(() => probeDb(false, assertIntact));
      if (damage) throw damage;
      foreign = true;
    }
    if (foreign) {
      const dir = setAside(dataDir, ['mizan.db-wal', 'mizan.db-shm']);
      console.error(`vault: the write-ahead log did not belong to mizan.db, moved to ${dir}`);
    }
  } finally {
    clean();
  }
}

/** Open the live database: migrated, in WAL mode, with a new id if it's a snapshot put back. */
function openLive(path: string, key: Buffer): Database.Database {
  const db = openEncrypted(path, key);
  try {
    if (db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'devices'").get() === undefined) {
      throw new VaultError('vault_damaged', 'mizan.db has no Mizan tables');
    }
    // The live database is always in WAL mode; only a restored snapshot isn't (or a new vault).
    const restored = db.pragma('journal_mode', { simple: true }) !== 'wal';
    migrate(db);
    if (restored) {
      renewDbId(db);
      // An old copy would bring back phones I have revoked since: every phone pairs again.
      db.prepare('UPDATE devices SET revoked_at = ? WHERE revoked_at IS NULL').run(new Date().toISOString());
    }
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    // What is deleted is overwritten, not just forgotten.
    db.pragma('secure_delete = ON');
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

export async function deriveKey(passphrase: string, settings: VaultFile): Promise<Buffer> {
  const raw = await hashRaw(passphrase, {
    algorithm: Algorithm.Argon2id,
    salt: Buffer.from(settings.salt, 'hex'),
    memoryCost: settings.memoryKib,
    timeCost: settings.iterations,
    parallelism: settings.parallelism,
    outputLen: 32,
  });
  return Buffer.from(raw);
}

/** Open a SQLCipher-format database with a raw 256-bit key. Throws on a wrong key. */
export function openEncrypted(path: string, key: Buffer, { create = false } = {}): Database.Database {
  const db = new Database(path, { fileMustExist: !create });
  try {
    db.pragma(`cipher = 'sqlcipher'`);
    db.pragma(`legacy = 4`);
    db.pragma(`key = "x'${key.toString('hex')}'"`);
    db.prepare('SELECT count(*) FROM sqlite_master').get();
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
