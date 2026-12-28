import type { EventType, MizanEvent } from '@mizan/core';
import * as SQLite from 'expo-sqlite';

import type { ProductResponse, StoredEvent } from './api';
import type { LocalEvents } from './sync';

/**
 * Small on-device database: a mirror of my events (with the not-yet-synced ones flagged)
 * and a cache of products I've looked at, so the app works without signal.
 */
const SCHEMA = `
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    occurred_at TEXT NOT NULL,
    payload TEXT NOT NULL,
    synced INTEGER NOT NULL DEFAULT 0, -- 0 pending, 1 synced, 2 rejected by the server
    seq INTEGER
  );
  CREATE INDEX IF NOT EXISTS events_type_time ON events (type, occurred_at);
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS product_cache (
    code TEXT PRIMARY KEY,
    body TEXT NOT NULL,
    fetched_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS care_cache (key TEXT PRIMARY KEY, body TEXT NOT NULL);
`;

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

export function localDb(): Promise<SQLite.SQLiteDatabase> {
  dbPromise ??= SQLite.openDatabaseAsync('mizan-local.db').then(async (db) => {
    await db.execAsync(SCHEMA);
    return db;
  });
  // A failed opening (another tab holds the file) must not stick: the next call tries again.
  dbPromise.catch(() => {
    dbPromise = null;
  });
  return dbPromise;
}

/** `write`: recorded on this phone. `sync`: new events came from the server. `wipe`: all erased. */
export type LocalChange = 'write' | 'sync' | 'wipe';
const listeners = new Set<(change: LocalChange) => void>();

/** Be told when the events on this phone change. Returns the function to stop. */
export function onLocalChange(cb: (change: LocalChange) => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

const notify = (change: LocalChange) => listeners.forEach((cb) => cb(change));

/**
 * One write at a time. The connection is shared, so a write landing inside someone else's
 * transaction would be lost with it on a rollback.
 */
let writes: Promise<unknown> = Promise.resolve();
function exclusive<T>(task: (db: SQLite.SQLiteDatabase) => Promise<T>): Promise<T> {
  const run = writes.then(async () => task(await localDb()));
  writes = run.catch(() => undefined);
  return run;
}

async function transaction<T>(task: (db: SQLite.SQLiteDatabase) => Promise<T>): Promise<T> {
  return exclusive(async (db) => {
    let result!: T;
    await db.withTransactionAsync(async () => {
      result = await task(db);
    });
    return result;
  });
}

interface EventRow {
  id: string;
  type: string;
  occurred_at: string;
  payload: string;
  synced: number;
  seq: number | null;
}

export interface LocalEvent {
  id: string;
  type: string;
  occurredAt: string;
  payload: unknown;
  synced: boolean;
}

const toLocal = (r: EventRow): LocalEvent => ({
  id: r.id,
  type: r.type,
  occurredAt: r.occurred_at,
  payload: JSON.parse(r.payload) as unknown,
  synced: r.synced === 1,
});

export async function addEvent(event: MizanEvent): Promise<void> {
  const { changes } = await exclusive((db) =>
    db.runAsync(
      'INSERT OR IGNORE INTO events (id, type, occurred_at, payload, synced) VALUES (?, ?, ?, ?, 0)',
      event.id,
      event.type,
      event.occurredAt,
      JSON.stringify(event.payload),
    ),
  );
  if (changes > 0) notify('write');
}

/** Store several events together: all of them, or none if the app is closed halfway. */
export async function addEvents(events: MizanEvent[]): Promise<void> {
  const added = await transaction(async (db) => {
    let n = 0;
    for (const e of events) {
      const { changes } = await db.runAsync(
        'INSERT OR IGNORE INTO events (id, type, occurred_at, payload, synced) VALUES (?, ?, ?, ?, 0)',
        e.id,
        e.type,
        e.occurredAt,
        JSON.stringify(e.payload),
      );
      n += changes;
    }
    return n;
  });
  if (added > 0) notify('write');
}

/** Types where an old event still counts today (a recipe, a routine, my targets): never cut off by a limit. */
const STATE_TYPES: ReadonlySet<string> = new Set<EventType>([
  'targets',
  'profile',
  'goal',
  'day_status',
  'correction',
  'routine',
  'routine_delete',
  'recipe',
  'recipe_delete',
  'favourite',
  'care_product',
  'care_product_delete',
  'watch_read',
]);

/** Events of these types, newest first. `limit` only applies to the log (meals, sets, scans, weights…). */
export async function eventsOfType(types: string[], since?: string, limit = 2000): Promise<LocalEvent[]> {
  const db = await localDb();
  const read = (some: string[], max: number) =>
    some.length === 0
      ? Promise.resolve([])
      : db.getAllAsync<EventRow>(
          `SELECT * FROM events WHERE type IN (${some.map(() => '?').join(',')}) AND occurred_at >= ?
           ORDER BY occurred_at DESC LIMIT ?`,
          ...some,
          since ?? '',
          max,
        );
  const state = await read(types.filter((t) => STATE_TYPES.has(t)), -1);
  const log = await read(types.filter((t) => !STATE_TYPES.has(t)), limit);
  const rows = [...state, ...log];
  if (state.length > 0 && log.length > 0) rows.sort((a, b) => (a.occurred_at < b.occurred_at ? 1 : a.occurred_at > b.occurred_at ? -1 : 0));
  return rows.map(toLocal);
}

/** Events not on the server yet, and those it refused. */
export async function syncCounts(): Promise<{ pending: number; rejected: number }> {
  const db = await localDb();
  const row = await db.getFirstAsync<{ pending: number; rejected: number }>(
    'SELECT coalesce(sum(synced = 0), 0) AS pending, coalesce(sum(synced = 2), 0) AS rejected FROM events WHERE synced <> 1',
  );
  return { pending: row?.pending ?? 0, rejected: row?.rejected ?? 0 };
}

const DB_ID = 'sync.dbId';
const VERSION = 'sync.serverVersion';
const putSetting = (db: SQLite.SQLiteDatabase, key: string, value: string) =>
  db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', key, value);

export const localEvents: LocalEvents = {
  async pending(limit) {
    const db = await localDb();
    const rows = await db.getAllAsync<EventRow>('SELECT * FROM events WHERE synced = 0 ORDER BY occurred_at LIMIT ?', limit);
    return rows.map((r) => ({ id: r.id, type: r.type, occurredAt: r.occurred_at, payload: JSON.parse(r.payload) }) as MizanEvent);
  },
  async markSynced(ids) {
    await transaction(async (db) => {
      for (const id of ids) await db.runAsync('UPDATE events SET synced = 1 WHERE id = ?', id);
    });
  },
  async markRejected(ids) {
    if (ids.length === 0) return;
    await transaction(async (db) => {
      for (const id of ids) await db.runAsync('UPDATE events SET synced = 2 WHERE id = ?', id);
    });
  },
  async lastSeq() {
    const db = await localDb();
    const row = await db.getFirstAsync<{ s: number | null }>('SELECT max(seq) AS s FROM events');
    return row?.s ?? 0;
  },
  async saveRemote(events: StoredEvent[]) {
    const added = await transaction(async (db) => {
      let n = 0;
      for (const e of events) {
        const { changes } = await db.runAsync(
          'INSERT OR IGNORE INTO events (id, type, occurred_at, payload, synced, seq) VALUES (?, ?, ?, ?, 1, ?)',
          e.id,
          e.type,
          e.occurredAt,
          JSON.stringify(e.payload),
          e.seq,
        );
        if (changes === 0) await db.runAsync('UPDATE events SET synced = 1, seq = ? WHERE id = ?', e.seq, e.id);
        n += changes;
      }
      return n;
    });
    if (added > 0) notify('sync');
  },
  async origin() {
    return { dbId: await getSetting(DB_ID), version: await getSetting(VERSION) };
  },
  async resetSync(dbId) {
    return transaction(async (db) => {
      const { changes } = await db.runAsync('UPDATE events SET synced = 0, seq = NULL WHERE synced <> 0 OR seq IS NOT NULL');
      await putSetting(db, DB_ID, dbId);
      return changes;
    });
  },
  async retryRejected(version) {
    return transaction(async (db) => {
      const { changes } = await db.runAsync('UPDATE events SET synced = 0 WHERE synced = 2');
      await putSetting(db, VERSION, version);
      return changes;
    });
  },
};

export async function cacheProduct(body: ProductResponse): Promise<void> {
  await exclusive((db) =>
    db.runAsync(
      'INSERT OR REPLACE INTO product_cache (code, body, fetched_at) VALUES (?, ?, ?)',
      body.product.code,
      JSON.stringify(body),
      new Date().toISOString(),
    ),
  );
}

export async function cachedProduct(code: string): Promise<ProductResponse | null> {
  const db = await localDb();
  const row = await db.getFirstAsync<{ body: string }>('SELECT body FROM product_cache WHERE code = ?', code);
  return row ? (JSON.parse(row.body) as ProductResponse) : null;
}

export async function cachedProducts(codes: string[]): Promise<Map<string, ProductResponse>> {
  if (codes.length === 0) return new Map();
  const db = await localDb();
  const rows = await db.getAllAsync<{ body: string }>(
    `SELECT body FROM product_cache WHERE code IN (${codes.map(() => '?').join(',')})`,
    ...codes,
  );
  const out = new Map<string, ProductResponse>();
  for (const r of rows) {
    const body = JSON.parse(r.body) as ProductResponse;
    out.set(body.product.code, body);
  }
  return out;
}

/** Last answers about cosmetics (a product, the sheet of a list, the watch), to read them offline. */
export async function cacheCare(key: string, body: unknown): Promise<void> {
  await exclusive((db) => db.runAsync('INSERT OR REPLACE INTO care_cache (key, body) VALUES (?, ?)', key, JSON.stringify(body)));
}

export async function cachedCare<T>(keys: string[]): Promise<Map<string, T>> {
  if (keys.length === 0) return new Map();
  const db = await localDb();
  const rows = await db.getAllAsync<{ key: string; body: string }>(
    `SELECT key, body FROM care_cache WHERE key IN (${keys.map(() => '?').join(',')})`,
    ...keys,
  );
  return new Map(rows.map((r) => [r.key, JSON.parse(r.body) as T]));
}

export async function wipeLocal(): Promise<void> {
  await exclusive((db) => db.execAsync('DELETE FROM events; DELETE FROM product_cache; DELETE FROM care_cache; DELETE FROM settings;'));
  notify('wipe');
}

export async function getSetting(key: string): Promise<string | null> {
  const db = await localDb();
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', key);
  return row?.value ?? null;
}

export async function setSetting(key: string, value: string): Promise<void> {
  await exclusive((db) => putSetting(db, key, value));
}
