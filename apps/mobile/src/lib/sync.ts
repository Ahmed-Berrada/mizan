import type { MizanEvent } from '@mizan/core';

import { ApiError, type Api, type ServerOrigin, type StoredEvent } from './api';

/** What the sync needs from local storage. Implemented with expo-sqlite in localdb.ts. */
export interface LocalEvents {
  pending(limit: number): Promise<MizanEvent[]>;
  markSynced(ids: string[]): Promise<void>;
  /** The server refused these events (unknown type, invalid, too big): keep them, stop retrying for now. */
  markRejected(ids: string[]): Promise<void>;
  lastSeq(): Promise<number>;
  saveRemote(events: StoredEvent[]): Promise<void>;
  /** The database and server version last synced with (null = never recorded). */
  origin(): Promise<{ dbId: string | null; version: string | null }>;
  /** Another database answers (a restore): make every event pending again, forget its sequence. Returns how many. */
  resetSync(dbId: string): Promise<number>;
  /** Another server version answers: make rejected events pending again. Returns how many. */
  retryRejected(version: string): Promise<number>;
}

export type SyncResult =
  | { ok: true; pushed: number; pulled: number }
  | { ok: false; reason: 'offline' | 'locked' | 'unauthorized' | 'error'; pushed: number; pulled: number };

const BATCH = 200;
/** A database can't be restored more often than this during one sync; beyond it, something is wrong. */
const MAX_RESTARTS = 3;

class Restart extends Error {}
class Aborted extends Error {}

/** Push pending events, then pull anything newer from the server. Safe to call any time. */
export async function syncOnce(
  api: Pick<Api, 'pushEvents' | 'pullEvents'>,
  local: LocalEvents,
  signal?: AbortSignal,
): Promise<SyncResult> {
  let pushed = 0;
  let pulled = 0;

  const checkAbort = () => {
    if (signal?.aborted) throw new Aborted();
  };

  /** Runs on every answer, before anything from it is saved. */
  const checkOrigin = async ({ dbId, version }: Partial<ServerOrigin>) => {
    checkAbort();
    const known = await local.origin();
    let requeued = 0;
    if (dbId && dbId !== known.dbId) requeued += await local.resetSync(dbId);
    if (version && version !== known.version) requeued += await local.retryRejected(version);
    if (requeued > 0) throw new Restart();
  };

  const push = async (batch: MizanEvent[]): Promise<void> => {
    checkAbort();
    let res: Awaited<ReturnType<Api['pushEvents']>>;
    try {
      res = await api.pushEvents(batch);
    } catch (error) {
      // 413: too many bytes at once. 400: an older server refuses a whole batch for one bad event.
      // Halve until it passes; an event refused on its own is set aside.
      if (!(error instanceof ApiError) || (error.status !== 413 && error.status !== 400)) throw error;
      if (batch.length === 1) {
        await local.markRejected(batch.map((e) => e.id));
        return;
      }
      const half = Math.ceil(batch.length / 2);
      await push(batch.slice(0, half));
      await push(batch.slice(half));
      return;
    }
    await checkOrigin(res);
    const rejected = new Set(res.rejected ?? []);
    await local.markRejected(batch.filter((e) => rejected.has(e.id)).map((e) => e.id));
    await local.markSynced(batch.filter((e) => !rejected.has(e.id)).map((e) => e.id));
    pushed += batch.length;
  };

  const run = async () => {
    for (;;) {
      const batch = await local.pending(BATCH);
      if (batch.length === 0) break;
      await push(batch);
    }
    let since = await local.lastSeq();
    for (;;) {
      checkAbort();
      const page = await api.pullEvents(since);
      await checkOrigin(page);
      if (page.events.length === 0) break;
      await local.saveRemote(page.events);
      pulled += page.events.length;
      since = page.next;
    }
  };

  try {
    for (let restarts = 0; ; restarts++) {
      try {
        await run();
        return { ok: true, pushed, pulled };
      } catch (error) {
        if (!(error instanceof Restart) || restarts >= MAX_RESTARTS) throw error;
      }
    }
  } catch (error) {
    if (error instanceof ApiError) {
      const reason = error.offline ? 'offline' : error.locked ? 'locked' : error.status === 401 ? 'unauthorized' : 'error';
      return { ok: false, reason, pushed, pulled };
    }
    return { ok: false, reason: 'error', pushed, pulled };
  }
}

/** Runs one sync at a time, and can be stopped for good before the local data is wiped. */
export class SyncRunner {
  private current: { promise: Promise<SyncResult>; controller: AbortController } | null = null;
  private next: Promise<SyncResult | null> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;

  constructor(
    private readonly run: (signal: AbortSignal) => Promise<SyncResult>,
    private readonly delayMs = 3_000,
  ) {}

  /**
   * Sync now. During a run, another one follows it (shared by all callers), because the current
   * run may already be past what was just written. Null once stopped.
   */
  now(): Promise<SyncResult | null> {
    if (this.stopped) return Promise.resolve(null);
    if (this.current) {
      const again = () => {
        this.next = null;
        return this.now();
      };
      this.next ??= this.current.promise.then(again, again);
      return this.next;
    }
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const controller = new AbortController();
    const promise = this.run(controller.signal).finally(() => {
      this.current = null;
    });
    this.current = { promise, controller };
    return promise;
  }

  /** Sync a few seconds after the last of a burst of writes. */
  soon(): void {
    if (this.stopped) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.now().catch(() => undefined);
    }, this.delayMs);
  }

  /** Cancel the current run and wait until it has written its last row. */
  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.current?.controller.abort();
    await this.current?.promise.catch(() => undefined);
  }

  resume(): void {
    this.stopped = false;
  }
}
