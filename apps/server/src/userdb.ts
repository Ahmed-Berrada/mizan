import type Database from 'better-sqlite3-multiple-ciphers';
import { createHash, randomBytes, randomUUID } from 'node:crypto';

import type { MizanEvent } from '@mizan/core';

/** Ordered migrations. Never edit an applied one; append a new one. */
const MIGRATIONS: string[] = [
  `CREATE TABLE devices (
     id TEXT PRIMARY KEY,
     name TEXT NOT NULL,
     token_hash TEXT NOT NULL UNIQUE,
     created_at TEXT NOT NULL,
     last_seen_at TEXT,
     revoked_at TEXT
   );
   CREATE TABLE events (
     id TEXT PRIMARY KEY,
     device_id TEXT NOT NULL REFERENCES devices(id),
     type TEXT NOT NULL,
     occurred_at TEXT NOT NULL,
     received_at TEXT NOT NULL,
     seq INTEGER NOT NULL UNIQUE,
     payload TEXT NOT NULL CHECK (json_valid(payload))
   );
   CREATE INDEX events_type_time ON events (type, occurred_at);`,
  // db_id identifies this history. It changes on every restore, so phones know to resend.
  `CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
   INSERT INTO meta VALUES ('db_id', lower(hex(randomblob(16))));`,
  // health_tokens: for the iPhone Shortcut, which can only write health data (see health.ts).
  // photos: progress photos live here and nowhere else (see photos.ts).
  `CREATE TABLE health_tokens (
     id TEXT PRIMARY KEY,
     device_id TEXT NOT NULL REFERENCES devices(id),
     token_hash TEXT NOT NULL UNIQUE,
     zone TEXT NOT NULL,
     created_at TEXT NOT NULL,
     revoked_at TEXT,
     last_result TEXT
   );
   CREATE TABLE photos (
     id TEXT PRIMARY KEY,
     device_id TEXT NOT NULL REFERENCES devices(id),
     created_at TEXT NOT NULL,
     jpeg BLOB NOT NULL
   );`,
];

export function migrate(db: Database.Database): void {
  const version = db.pragma('user_version', { simple: true }) as number;
  for (let i = version; i < MIGRATIONS.length; i++) {
    db.transaction(() => {
      db.exec(MIGRATIONS[i] as string);
      db.pragma(`user_version = ${i + 1}`);
    })();
  }
}

/** Identifier of this event history (see the meta migration). */
export function dbId(db: Database.Database): string {
  return (db.prepare("SELECT value FROM meta WHERE key = 'db_id'").get() as { value: string }).value;
}

/** Called when a snapshot was put back: sequence numbers no longer match what phones have seen. */
export function renewDbId(db: Database.Database): void {
  db.exec("INSERT OR REPLACE INTO meta VALUES ('db_id', lower(hex(randomblob(16))))");
}

export const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');

export interface Device {
  id: string;
  name: string;
  createdAt: string;
  lastSeenAt: string | null;
  revokedAt: string | null;
}

interface DeviceRow {
  id: string;
  name: string;
  created_at: string;
  last_seen_at: string | null;
  revoked_at: string | null;
}

const toDevice = (r: DeviceRow): Device => ({
  id: r.id,
  name: r.name,
  createdAt: r.created_at,
  lastSeenAt: r.last_seen_at,
  revokedAt: r.revoked_at,
});

/** Create a device and return its token. Only the token's SHA-256 is stored. */
export function createDevice(db: Database.Database, name: string): { device: Device; token: string } {
  const token = `mzn_${randomBytes(32).toString('base64url')}`;
  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare('INSERT INTO devices (id, name, token_hash, created_at) VALUES (?, ?, ?, ?)').run(
    id,
    name,
    sha256(token),
    now,
  );
  return { device: { id, name, createdAt: now, lastSeenAt: null, revokedAt: null }, token };
}

/** The active device a token belongs to, or null. Updates last_seen_at. */
export function deviceForToken(db: Database.Database, token: string): Device | null {
  const row = db
    .prepare('SELECT * FROM devices WHERE token_hash = ? AND revoked_at IS NULL')
    .get(sha256(token)) as DeviceRow | undefined;
  if (!row) return null;
  db.prepare('UPDATE devices SET last_seen_at = ? WHERE id = ?').run(new Date().toISOString(), row.id);
  return toDevice(row);
}

export function listDevices(db: Database.Database): Device[] {
  return (db.prepare('SELECT * FROM devices ORDER BY created_at').all() as DeviceRow[]).map(toDevice);
}

export function revokeDevice(db: Database.Database, id: string): boolean {
  const result = db
    .prepare('UPDATE devices SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL')
    .run(new Date().toISOString(), id);
  return result.changes > 0;
}

/** Store events idempotently. Returns how many were new. */
export function insertEvents(db: Database.Database, deviceId: string, events: MizanEvent[]): number {
  const nextSeq = db.prepare('SELECT coalesce(max(seq), 0) + 1 AS seq FROM events');
  const insert = db.prepare(
    `INSERT OR IGNORE INTO events (id, device_id, type, occurred_at, received_at, seq, payload)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  const receivedAt = new Date().toISOString();
  return db.transaction(() => {
    let added = 0;
    for (const e of events) {
      const { seq } = nextSeq.get() as { seq: number };
      added += insert.run(e.id, deviceId, e.type, e.occurredAt, receivedAt, seq, JSON.stringify(e.payload))
        .changes;
    }
    return added;
  })();
}

export interface StoredEvent {
  id: string;
  seq: number;
  type: string;
  occurredAt: string;
  payload: unknown;
}

/** Events after a sequence number, oldest first, for the phone to catch up. */
export function eventsSince(db: Database.Database, since: number, limit: number): StoredEvent[] {
  const rows = db
    .prepare('SELECT id, seq, type, occurred_at, payload FROM events WHERE seq > ? ORDER BY seq LIMIT ?')
    .all(since, limit) as { id: string; seq: number; type: string; occurred_at: string; payload: string }[];
  return rows.map((r) => ({
    id: r.id,
    seq: r.seq,
    type: r.type,
    occurredAt: r.occurred_at,
    payload: JSON.parse(r.payload) as unknown,
  }));
}

/** Every event of some types, for what the server works out itself. */
export function eventsOfTypes(db: Database.Database, types: MizanEvent['type'][]): Pick<MizanEvent, 'type' | 'occurredAt' | 'payload'>[] {
  const rows = db
    .prepare(`SELECT type, occurred_at, payload FROM events WHERE type IN (${types.map(() => '?').join(',')}) ORDER BY seq`)
    .all(...types) as { type: MizanEvent['type']; occurred_at: string; payload: string }[];
  return rows.map((r) => ({ type: r.type, occurredAt: r.occurred_at, payload: JSON.parse(r.payload) as MizanEvent['payload'] }));
}

export type CorrectionValues = Partial<Record<'kcal' | 'protein' | 'carbs' | 'sugars' | 'fat' | 'satFat' | 'fiber' | 'salt', number>>;

/** My label corrections by product code, merged oldest to newest (latest value per field wins). */
export function allCorrections(db: Database.Database): Map<string, CorrectionValues> {
  const rows = db.prepare("SELECT payload FROM events WHERE type = 'correction' ORDER BY occurred_at").all() as {
    payload: string;
  }[];
  const byCode = new Map<string, CorrectionValues>();
  for (const r of rows) {
    const { code, values } = JSON.parse(r.payload) as { code: string; values?: CorrectionValues };
    byCode.set(code, { ...byCode.get(code), ...values });
  }
  return byCode;
}
