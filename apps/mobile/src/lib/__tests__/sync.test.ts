import type { MizanEvent } from '@mizan/core';

import { ApiError, type StoredEvent } from '../api';
import { syncOnce, SyncRunner, type LocalEvents, type SyncResult } from '../sync';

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
    origin: async () => ({ dbId: null, version: null }),
    resetSync: async () => 0,
    retryRejected: async () => 0,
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

describe('batches the server finds too big', () => {
  /** A server with a body limit, counted in events here; `huge` never fits. */
  const limited = (max: number, huge?: string) => {
    const sizes: number[] = [];
    return {
      sizes,
      pushEvents: async (events: MizanEvent[]) => {
        if (events.length > max || events.some((e) => e.id === huge)) throw new ApiError(413, 'body_too_large');
        sizes.push(events.length);
        return { received: events.length, added: events.length };
      },
      pullEvents: async () => ({ events: [], next: 0 }),
    };
  };

  it('halves them until they fit', async () => {
    const { local, synced, rejected } = memoryLocal(Array.from({ length: 200 }, (_, i) => event(i)));
    const api = limited(60);
    await expect(syncOnce(api, local)).resolves.toEqual({ ok: true, pushed: 200, pulled: 0 });
    expect(api.sizes).toEqual([50, 50, 50, 50]);
    expect([synced.size, rejected.size]).toEqual([200, 0]);
  });

  it('sets aside a single event that is too big and sends the rest', async () => {
    const { local, synced, rejected } = memoryLocal(Array.from({ length: 9 }, (_, i) => event(i)));
    await expect(syncOnce(limited(200, event(4).id), local)).resolves.toMatchObject({ ok: true });
    expect([...rejected]).toEqual([event(4).id]);
    expect(synced.size).toBe(8);
  });
});

describe('SyncRunner', () => {
  const ok: SyncResult = { ok: true, pushed: 0, pulled: 0 };
  const tick = () => new Promise((r) => setTimeout(r, 0));

  it('runs once more after the current run when asked meanwhile, shared by all callers', async () => {
    const finish: (() => void)[] = [];
    const runner = new SyncRunner(() => new Promise((r) => finish.push(() => r(ok))));
    const first = runner.now();
    const second = runner.now();
    const third = runner.now();
    expect(finish).toHaveLength(1);
    finish[0]?.();
    await first;
    await tick();
    expect(finish).toHaveLength(2);
    finish[1]?.();
    await expect(Promise.all([second, third])).resolves.toEqual([ok, ok]);
    expect(finish).toHaveLength(2);
  });

  it('groups a burst of writes into one run', async () => {
    let runs = 0;
    const runner = new SyncRunner(async () => (runs++, ok), 20);
    runner.soon();
    runner.soon();
    runner.soon();
    expect(runs).toBe(0);
    await new Promise((r) => setTimeout(r, 60));
    expect(runs).toBe(1);
  });

  it('stop() cancels the run, waits for its end, and nothing runs after it', async () => {
    let writing = true;
    let runs = 0;
    const runner = new SyncRunner(async (signal) => {
      runs++;
      await new Promise<void>((r) => signal.addEventListener('abort', () => r()));
      await tick();
      writing = false;
      return ok;
    }, 0);
    void runner.now();
    const queued = runner.now();
    await runner.stop();
    expect(writing).toBe(false);
    runner.soon();
    await tick();
    await expect(queued).resolves.toBeNull();
    await expect(runner.now()).resolves.toBeNull();
    expect(runs).toBe(1);
  });
});
