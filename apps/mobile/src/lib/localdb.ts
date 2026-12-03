import type { MizanEvent } from '@mizan/core';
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
`;

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

export function localDb(): Promise<SQLite.SQLiteDatabase> {
  dbPromise ??= SQLite.openDatabaseAsync('mizan-local.db').then(async (db) => {
    await db.execAsync(SCHEMA);
    return db;
  });
  return dbPromise;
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
  const db = await localDb();
  await db.runAsync(
    'INSERT OR IGNORE INTO events (id, type, occurred_at, payload, synced) VALUES (?, ?, ?, ?, 0)',
    event.id,
    event.type,
    event.occurredAt,
    JSON.stringify(event.payload),
  );
}

export async function eventsOfType(types: string[], since?: string, limit = 2000): Promise<LocalEvent[]> {
  const db = await localDb();
  const marks = types.map(() => '?').join(',');
  const rows = await db.getAllAsync<EventRow>(
    `SELECT * FROM events WHERE type IN (${marks}) AND occurred_at >= ? ORDER BY occurred_at DESC LIMIT ?`,
    ...types,
    since ?? '',
    limit,
  );
  return rows.map(toLocal);
}

export async function pendingCount(): Promise<number> {
  const db = await localDb();
  const row = await db.getFirstAsync<{ n: number }>('SELECT count(*) AS n FROM events WHERE synced = 0');
  return row?.n ?? 0;
}

export const localEvents: LocalEvents = {
  async pending(limit) {
    const db = await localDb();
    const rows = await db.getAllAsync<EventRow>('SELECT * FROM events WHERE synced = 0 ORDER BY occurred_at LIMIT ?', limit);
    return rows.map((r) => ({ id: r.id, type: r.type, occurredAt: r.occurred_at, payload: JSON.parse(r.payload) }) as MizanEvent);
  },
  async markSynced(ids) {
    const db = await localDb();
    await db.withTransactionAsync(async () => {
      for (const id of ids) await db.runAsync('UPDATE events SET synced = 1 WHERE id = ?', id);
    });
  },
  async markRejected(ids) {
    if (ids.length === 0) return;
    const db = await localDb();
    await db.withTransactionAsync(async () => {
      for (const id of ids) await db.runAsync('UPDATE events SET synced = 2 WHERE id = ?', id);
    });
  },
  async lastSeq() {
    const db = await localDb();
    const row = await db.getFirstAsync<{ s: number | null }>('SELECT max(seq) AS s FROM events');
    return row?.s ?? 0;
  },
  async saveRemote(events: StoredEvent[]) {
    const db = await localDb();
    await db.withTransactionAsync(async () => {
      for (const e of events) {
        await db.runAsync(
          `INSERT INTO events (id, type, occurred_at, payload, synced, seq) VALUES (?, ?, ?, ?, 1, ?)
           ON CONFLICT(id) DO UPDATE SET synced = 1, seq = excluded.seq`,
          e.id,
          e.type,
          e.occurredAt,
          JSON.stringify(e.payload),
          e.seq,
        );
      }
    });
  },
};

export async function cacheProduct(body: ProductResponse): Promise<void> {
  const db = await localDb();
  await db.runAsync(
    'INSERT OR REPLACE INTO product_cache (code, body, fetched_at) VALUES (?, ?, ?)',
    body.product.code,
    JSON.stringify(body),
    new Date().toISOString(),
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

export async function wipeLocal(): Promise<void> {
  const db = await localDb();
  await db.execAsync('DELETE FROM events; DELETE FROM product_cache; DELETE FROM settings;');
}

export async function getSetting(key: string): Promise<string | null> {
  const db = await localDb();
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', key);
  return row?.value ?? null;
}

export async function setSetting(key: string, value: string): Promise<void> {
  const db = await localDb();
  await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', key, value);
}
