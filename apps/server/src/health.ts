import type Database from 'better-sqlite3-multiple-ciphers';
import { randomBytes, randomUUID } from 'node:crypto';

import { healthDays, mergeHealthDay, readHealthExport, type HealthExport, type MizanEvent } from '@mizan/core';

import { insertEvents, sha256 } from './userdb';

/** Health data sent by the iPhone Shortcut, and the token that can do nothing else. */

export const MAX_HEALTH_BYTES = 128 * 1024;

export interface HealthLink {
  createdAt: string;
  /** What came last, for the app to show. */
  last: { at: string; days: number; nights: number; ignored: string[] } | null;
}

interface TokenRow {
  id: string;
  device_id: string;
  zone: string;
  created_at: string;
  last_result: string | null;
}

/** Unpairing the phone that made the token stops the token too. */
const ACTIVE = `FROM health_tokens t JOIN devices d ON d.id = t.device_id WHERE t.revoked_at IS NULL AND d.revoked_at IS NULL`;

/** A new token; the one before stops working. Only its SHA-256 is stored. */
export function createHealthToken(db: Database.Database, deviceId: string, zone: string): string {
  const token = `mzh_${randomBytes(32).toString('base64url')}`;
  db.transaction(() => {
    revokeHealthToken(db);
    db.prepare('INSERT INTO health_tokens (id, device_id, token_hash, zone, created_at) VALUES (?, ?, ?, ?, ?)').run(
      randomUUID(),
      deviceId,
      sha256(token),
      zone,
      new Date().toISOString(),
    );
  })();
  return token;
}

export function revokeHealthToken(db: Database.Database): boolean {
  return db.prepare('UPDATE health_tokens SET revoked_at = ? WHERE revoked_at IS NULL').run(new Date().toISOString()).changes > 0;
}

export function healthLink(db: Database.Database): HealthLink | null {
  const row = db.prepare(`SELECT t.* ${ACTIVE}`).get() as TokenRow | undefined;
  return row ? { createdAt: row.created_at, last: row.last_result ? (JSON.parse(row.last_result) as HealthLink['last']) : null } : null;
}

export function healthTokenRow(db: Database.Database, token: string): TokenRow | null {
  return (db.prepare(`SELECT t.* ${ACTIVE} AND t.token_hash = ?`).get(sha256(token)) as TokenRow | undefined) ?? null;
}

/** An id made from the content, so the same change always gets the same one. */
function stableId(...parts: unknown[]): string {
  const h = sha256(JSON.stringify(parts));
  const variant = ((parseInt(h.slice(16, 17), 16) & 0x3) | 0x8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const eventsOf = (db: Database.Database, type: string): MizanEvent[] =>
  (db.prepare('SELECT id, occurred_at, payload FROM events WHERE type = ?').all(type) as { id: string; occurred_at: string; payload: string }[]).map(
    (r) => ({ id: r.id, type, occurredAt: r.occurred_at, payload: JSON.parse(r.payload) as unknown }) as MizanEvent,
  );

/** Events for the days that changed. Nothing is written for a day already stored as it is. */
function dayEvents(db: Database.Database, data: HealthExport, now: Date): MizanEvent[] {
  const dates = new Set(data.days.map((d) => d.date));
  const known = eventsOf(db, 'health_day').filter((e) => e.type === 'health_day' && dates.has(e.payload.date));
  const stored = healthDays(known);
  return data.days.flatMap((day) => {
    const next = mergeHealthDay(stored.get(day.date) ?? null, day, data);
    if (!next) return [];
    const before = known.filter((e) => e.type === 'health_day' && e.payload.date === day.date).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))[0];
    // The latest import of a day wins, even when a phone's clock was ahead.
    const at = new Date(Math.max(now.getTime(), before ? Date.parse(before.occurredAt) + 1 : 0)).toISOString();
    // The id depends on what it replaces: going back to an earlier value is a new event.
    return [{ id: stableId('health_day', before?.id ?? null, next), type: 'health_day', occurredAt: at, payload: { ...next, source: 'apple_health' } } as MizanEvent];
  });
}

/** The first imported weigh-in of a day is the one that counts, so a corrected one goes just before it. */
function weightEvents(db: Database.Database, data: HealthExport): MizanEvent[] {
  const known = eventsOf(db, 'weight').flatMap((e) => (e.type === 'weight' && e.payload.source === 'apple_health' ? [{ ms: Date.parse(e.occurredAt), kg: e.payload.kg }] : []));
  return data.weights.flatMap(({ date, at, kg, dayStart }) => {
    const first = known.filter((w) => w.ms >= dayStart && w.ms < dayStart + 86_400_000).sort((a, b) => a.ms - b.ms)[0];
    if (first && (first.kg === kg || (data.oldest.weight === date && date !== data.today))) return [];
    const ms = first ? Math.min(Date.parse(at), first.ms - 1) : Date.parse(at);
    if (ms < dayStart) return [];
    const occurredAt = new Date(ms).toISOString();
    return [{ id: stableId('weight', occurredAt, kg), type: 'weight', occurredAt, payload: { kg, source: 'apple_health' } } as MizanEvent];
  });
}

export interface ImportResult {
  days: number;
  nights: number;
  weights: number;
  /** Events written: 0 when everything was already there. */
  changed: number;
  ignored: string[];
  lastNight: number | null;
}

export function importHealth(db: Database.Database, token: TokenRow, body: unknown, now: Date): ImportResult {
  const data = readHealthExport(body, { now, zone: token.zone });
  return db.transaction(() => {
    const changed = insertEvents(db, token.device_id, [...dayEvents(db, data, now), ...weightEvents(db, data)]);
    const nights = data.days.filter((d) => d.sleepMinutes !== null).length;
    const last: HealthLink['last'] = { at: now.toISOString(), days: data.days.length, nights, ignored: data.ignored };
    db.prepare('UPDATE health_tokens SET last_result = ? WHERE id = ?').run(JSON.stringify(last), token.id);
    const lastNight = data.days.find((d) => d.date === data.today)?.sleepMinutes ?? null;
    return { days: data.days.length, nights, weights: data.weights.length, changed, ignored: data.ignored, lastNight };
  })();
}

/** One sentence the Shortcut can show. It only repeats what was just sent. */
export function importMessage(r: ImportResult): string {
  if (r.days === 0 && r.weights === 0) return 'Milon got no health data. Unlock the iPhone and check that Shortcuts may read Health.';
  if (r.lastNight === null) return 'Milon is up to date. No sleep for last night yet.';
  return `Milon is up to date. Last night: ${Math.floor(r.lastNight / 60)} h ${String(r.lastNight % 60).padStart(2, '0')}.`;
}
