import type { MizanEvent } from '@mizan/core';

import { ApiError, type StoredEvent } from '../api';
import { syncOnce, type LocalEvents } from '../sync';

function memoryLocal(pending: MizanEvent[]) {
  const synced = new Set<string>();
  const rejected = new Set<string>();
  const remote: StoredEvent[] = [];
  const local: LocalEvents = {
    pending: async (limit) => pending.filter((e) => !synced.has(e.id) && !rejected.has(e.id)).slice(0, limit),
    markSynced: async (ids) => ids.forEach((id) => synced.add(id)),
    markRejected: async (ids) => ids.forEach((id) => rejected.add(id)),
    lastSeq: async () => remote.reduce((m, e) => Math.max(m, e.seq), 0),
    saveRemote: async (events) => {
      remote.push(...events);
    },
  };
  return { local, synced, rejected, remote };
}

const event = (n: number): MizanEvent => ({
  id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  occurredAt: '2026-11-30T10:00:00Z',
  type: 'weight',
  payload: { kg: 70 + n / 10 },
});

describe('syncOnce', () => {
  it('pushes pending events in batches, then pulls newer ones', async () => {
    const pending = Array.from({ length: 250 }, (_, i) => event(i));
    const { local, synced, remote } = memoryLocal(pending);
    const pushed: number[] = [];
    const api = {
      pushEvents: async (events: MizanEvent[]) => {
        pushed.push(events.length);
        return { received: events.length, added: events.length };
      },
      pullEvents: async (since: number) => {
        const all = [1, 2, 3].map((seq) => ({ id: `r${seq}`, seq, type: 'scan', occurredAt: '', payload: {} }));
        const events = all.filter((e) => e.seq > since);
        return { events, next: events.at(-1)?.seq ?? since };
      },
    };
    await expect(syncOnce(api, local)).resolves.toEqual({ ok: true, pushed: 250, pulled: 3 });
    expect(pushed).toEqual([200, 50]);
    expect(synced.size).toBe(250);
    expect(remote.map((e) => e.seq)).toEqual([1, 2, 3]);
  });

  it('keeps events pending when the server is offline or locked', async () => {
    for (const [status, reason] of [
      [0, 'offline'],
      [423, 'locked'],
      [401, 'unauthorized'],
    ] as const) {
      const { local, synced } = memoryLocal([event(1)]);
      const api = {
        pushEvents: async () => {
          throw new ApiError(status, 'x');
        },
        pullEvents: async () => ({ events: [], next: 0 }),
      };
      await expect(syncOnce(api, local)).resolves.toMatchObject({ ok: false, reason });
      expect(synced.size).toBe(0);
    }
  });
});

describe('rejected events', () => {
  it('sets aside events the server rejects and syncs the rest', async () => {
    const { local, synced, rejected } = memoryLocal([event(1), event(2)]);
    const api = {
      pushEvents: async (events: MizanEvent[]) => ({ received: events.length, added: 1, rejected: [event(1).id] }),
      pullEvents: async () => ({ events: [], next: 0 }),
    };
    await expect(syncOnce(api, local)).resolves.toMatchObject({ ok: true });
    expect([...rejected]).toEqual([event(1).id]);
    expect([...synced]).toEqual([event(2).id]);
  });

  it('falls back to one-by-one pushes when an older server refuses the whole batch', async () => {
    const { local, synced, rejected } = memoryLocal([event(1), event(2), event(3)]);
    const api = {
      pushEvents: async (events: MizanEvent[]) => {
        if (events.some((e) => e.id === event(2).id)) throw new ApiError(400, 'invalid_body');
        return { received: events.length, added: events.length };
      },
      pullEvents: async () => ({ events: [], next: 0 }),
    };
    await expect(syncOnce(api, local)).resolves.toMatchObject({ ok: true });
    expect([...rejected]).toEqual([event(2).id]);
    expect([...synced].sort()).toEqual([event(1).id, event(3).id].sort());
  });
});
