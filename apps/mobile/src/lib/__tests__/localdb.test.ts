import type { MizanEvent } from '@mizan/core';

import type { StoredEvent } from '../api';
import { addEvent, addEvents, eventsOfType, localDb, localEvents, onLocalChange, setSetting, syncCounts, wipeLocal } from '../localdb';
import { syncOnce, SyncRunner } from '../sync';

interface MockStatement {
  run: (...args: unknown[]) => { changes: number };
  all: (...args: unknown[]) => unknown[];
  get: (...args: unknown[]) => unknown;
}
type MockSqlite = new (path: string) => { exec: (sql: string) => void; prepare: (sql: string) => MockStatement };

/** expo-sqlite's API on Node's own SQLite, so the real queries run. */
jest.mock('expo-sqlite', () => {
  const { DatabaseSync } = jest.requireActual<{ DatabaseSync: MockSqlite }>('node:sqlite');
  return {
    openDatabaseAsync: async () => {
      const db = new DatabaseSync(':memory:');
      const api = {
        execAsync: async (sql: string) => db.exec(sql),
        runAsync: async (sql: string, ...args: (string | number)[]) => ({ changes: Number(db.prepare(sql).run(...args).changes) }),
        getAllAsync: async (sql: string, ...args: (string | number)[]) => db.prepare(sql).all(...args),
        getFirstAsync: async (sql: string, ...args: (string | number)[]) => db.prepare(sql).get(...args) ?? null,
        withTransactionAsync: async (task: () => Promise<void>) => {
          db.exec('BEGIN');
          try {
            await task();
            db.exec('COMMIT');
          } catch (error) {
            db.exec('ROLLBACK');
            throw error;
          }
        },
      };
      return api;
    },
  };
});

let ids = 0;
const randomUUID = () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`;
const weight = (kg = 70, occurredAt = new Date().toISOString()): MizanEvent => ({ id: randomUUID(), type: 'weight', occurredAt, payload: { kg } });
const stored = (e: MizanEvent, seq: number): StoredEvent => ({ id: e.id, type: e.type, occurredAt: e.occurredAt, payload: e.payload, seq });

/** A server that keeps events in memory and can be restored to an earlier state. */
function server(refuse: (e: MizanEvent) => boolean = () => false) {
  const state = { dbId: 'a', version: '1', events: [] as StoredEvent[], refuse };
  return {
    state,
    pushEvents: async (events: MizanEvent[]) => {
      const rejected = events.filter(state.refuse).map((e) => e.id);
      for (const e of events) {
        if (rejected.includes(e.id) || state.events.some((x) => x.id === e.id)) continue;
        state.events.push(stored(e, (state.events.at(-1)?.seq ?? 0) + 1));
      }
      return { received: events.length, added: 0, rejected, dbId: state.dbId, version: state.version };
    },
    pullEvents: async (since: number) => {
      const events = state.events.filter((e) => e.seq > since).slice(0, 5);
      return { events, next: events.at(-1)?.seq ?? since, dbId: state.dbId, version: state.version };
    },
  };
}

beforeEach(wipeLocal);

describe('after a restore on the server', () => {
  it('sends everything again and catches up', async () => {
    const api = server();
    for (let i = 0; i < 10; i++) await addEvent(weight(60 + i));
    await syncOnce(api, localEvents);
    const snapshot = [...api.state.events];
    for (let i = 0; i < 20; i++) await addEvent(weight(80 + i));
    await syncOnce(api, localEvents);
    expect(api.state.events).toHaveLength(30);

    // Restored to 10 events; another phone already added 3 of its own.
    const others = [weight(1), weight(2), weight(3)];
    api.state.events = [...snapshot, ...others.map((e, i) => stored(e, 11 + i))];
    api.state.dbId = 'b';
    await expect(syncOnce(api, localEvents)).resolves.toMatchObject({ ok: true });
    expect(api.state.events).toHaveLength(33);
    expect(await eventsOfType(['weight'])).toHaveLength(33);
    expect(await syncCounts()).toEqual({ pending: 0, rejected: 0 });

    // Nothing to do the next time.
    await expect(syncOnce(api, localEvents)).resolves.toEqual({ ok: true, pushed: 0, pulled: 0 });
  });

  it('also heals a phone synced before the server sent its id', async () => {
    const api = server();
    const e = weight();
    await addEvent(e);
    await localEvents.markSynced([e.id]);
    await syncOnce(api, localEvents);
    expect(api.state.events.map((x) => x.id)).toEqual([e.id]);
  });
});

describe('rejected events', () => {
  it('are counted, left alone, and retried when the server version changes', async () => {
    const api = server(() => true);
    await addEvent(weight());
    await syncOnce(api, localEvents);
    expect(await syncCounts()).toEqual({ pending: 0, rejected: 1 });
    api.state.refuse = () => false;
    await syncOnce(api, localEvents);
    expect(await syncCounts()).toEqual({ pending: 0, rejected: 1 });
    api.state.version = '2';
    await expect(syncOnce(api, localEvents)).resolves.toMatchObject({ ok: true, pushed: 1 });
    expect(await syncCounts()).toEqual({ pending: 0, rejected: 0 });
    expect(api.state.events).toHaveLength(1);
  });
});

describe('onLocalChange', () => {
  it('tells writes, new remote events and a wipe apart, and stays quiet otherwise', async () => {
    const seen: string[] = [];
    const stop = onLocalChange((c) => seen.push(c));
    const mine = weight();
    await addEvent(mine);
    await addEvent(mine);
    expect(seen).toEqual(['write']);
    expect(await syncCounts()).toEqual({ pending: 1, rejected: 0 });
    await localEvents.saveRemote([stored(mine, 1)]);
    expect(seen).toEqual(['write']);
    await localEvents.saveRemote([stored(weight(), 2)]);
    await wipeLocal();
    expect(seen).toEqual(['write', 'sync', 'wipe']);
    stop();
    await addEvent(weight());
    expect(seen).toHaveLength(3);
  });
});

describe('eventsOfType', () => {
  it('never cuts off recipes, routines or targets, however long the log', async () => {
    const db = await localDb();
    const put = (type: string, at: string) =>
      db.runAsync('INSERT INTO events (id, type, occurred_at, payload) VALUES (?, ?, ?, ?)', randomUUID(), type, at, '{}');
    for (const type of ['recipe', 'recipe_delete', 'routine', 'favourite', 'targets', 'profile', 'goal']) await put(type, '2020-01-01');
    for (let i = 0; i < 30; i++) await put('food_entry', `2026-01-${String(i + 1).padStart(2, '0')}`);
    const recent = await eventsOfType(['food_entry', 'recipe', 'recipe_delete', 'routine', 'favourite', 'targets', 'profile', 'goal'], undefined, 10);
    expect(recent.filter((e) => e.type === 'food_entry')).toHaveLength(10);
    expect(recent).toHaveLength(17);
    expect(recent[0]?.occurredAt).toBe('2026-01-30');
    expect(recent.at(-1)?.occurredAt).toBe('2020-01-01');
  });
});

describe('concurrent writes', () => {
  it('a write during a sync transaction that fails is kept', async () => {
    const bad = { ...stored(weight(), 1), seq: {} as number };
    const failing = localEvents.saveRemote([stored(weight(), 2), bad]);
    const mine = weight(99);
    await Promise.all([expect(failing).rejects.toThrow(), addEvent(mine), setSetting('x', '1')]);
    expect((await eventsOfType(['weight'])).map((e) => e.id)).toEqual([mine.id]);
  });
});

describe('unpairing during a sync', () => {
  it('leaves nothing behind once the runner has stopped', async () => {
    const api = server();
    api.state.events = Array.from({ length: 50 }, (_, i) => stored(weight(), i + 1));
    let firstPage!: () => void;
    const reached = new Promise<void>((r) => (firstPage = r));
    const slow = {
      ...api,
      pullEvents: async (since: number) => {
        const page = await api.pullEvents(since);
        if (since > 0) firstPage();
        return page;
      },
    };
    const runner = new SyncRunner((signal) => syncOnce(slow, localEvents, signal));
    void runner.now();
    await reached;
    await runner.stop();
    await wipeLocal();
    await new Promise((r) => setTimeout(r, 20));
    expect(await eventsOfType(['weight'])).toEqual([]);
  });
});

it('stores events that belong together all at once, or none of them', async () => {
  const broken = weight(71);
  (broken.payload as { kg: unknown }).kg = 71n; // cannot be written as JSON: fails after the first insert
  await expect(addEvents([weight(70), broken])).rejects.toThrow();
  expect(await eventsOfType(['weight'])).toHaveLength(0);
  await addEvents([weight(70), weight(71)]);
  expect(await eventsOfType(['weight'])).toHaveLength(2);
});
