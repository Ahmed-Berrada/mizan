import { Algorithm, hashRaw } from '@node-rs/argon2';
import Database from 'better-sqlite3-multiple-ciphers';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

import { migrate } from './userdb';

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

export type UnlockResult =
  | { ok: true }
  | { ok: false; reason: 'not_initialized' | 'wrong_passphrase' }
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
    writeFileSync(this.lockoutPath, JSON.stringify({ failures: this.failures, lockedUntil: this.lockedUntil }), { mode: 0o600 });
  }

  get initialized(): boolean {
    return existsSync(this.vaultPath);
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
    // A database without vault.json is a leftover of an interrupted init: unusable, remove it.
    for (const f of [this.dbPath, `${this.dbPath}-wal`, `${this.dbPath}-shm`]) rmSync(f, { force: true });
    const settings: VaultFile = {
      version: 1,
      kdf: 'argon2id',
      salt: randomBytes(16).toString('hex'),
      memoryKib: this.options.memoryKib,
      iterations: 3,
      parallelism: 1,
    };
    const key = await deriveKey(passphrase, settings);
    this.db = openEncrypted(this.dbPath, key);
    migrate(this.db);
    const tmp = `${this.vaultPath}.tmp`;
    writeFileSync(tmp, JSON.stringify(settings, null, 2), { mode: 0o600, flag: 'wx' });
    renameSync(tmp, this.vaultPath);
  }

  unlock(passphrase: string): Promise<UnlockResult> {
    return this.serial(() => this.unlockOnce(passphrase));
  }

  private async unlockOnce(passphrase: string): Promise<UnlockResult> {
    if (!this.initialized) return { ok: false, reason: 'not_initialized' };
    const wait = this.lockedUntil - this.now();
    if (wait > 0) return { ok: false, reason: 'locked_out', retryAfterSeconds: Math.ceil(wait / 1000) };
    if (await this.verify(passphrase)) {
      if (this.failures > 0) {
        this.failures = 0;
        this.lockedUntil = 0;
        this.saveLockout();
      }
      return { ok: true };
    }
    this.failures += 1;
    this.lockedUntil = this.now() + Math.min(2 ** (this.failures - 1), 3600) * 1000;
    this.saveLockout();
    return { ok: false, reason: 'wrong_passphrase' };
  }

  /** Check a passphrase. Opens the database on success if it was locked. */
  private async verify(passphrase: string): Promise<boolean> {
    const settings = vaultFileSchema.parse(JSON.parse(readFileSync(this.vaultPath, 'utf8')));
    const key = await deriveKey(passphrase, settings);
    try {
      const db = openEncrypted(this.dbPath, key);
      if (this.db) {
        db.close();
      } else {
        migrate(db);
        this.db = db;
      }
      return true;
    } catch {
      return false;
    }
  }

  lock(): void {
    this.db?.close();
    this.db = null;
  }
}

async function deriveKey(passphrase: string, settings: VaultFile): Promise<Buffer> {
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

/** Open (or create) the SQLCipher-format database with a raw 256-bit key. Throws on a wrong key. */
function openEncrypted(path: string, key: Buffer): Database.Database {
  const db = new Database(path);
  try {
    db.pragma(`cipher = 'sqlcipher'`);
    db.pragma(`legacy = 4`);
    db.pragma(`key = "x'${key.toString('hex')}'"`);
    db.prepare('SELECT count(*) FROM sqlite_master').get();
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
