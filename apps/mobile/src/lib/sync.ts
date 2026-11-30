import type { MizanEvent } from '@mizan/core';

import { ApiError, type Api, type StoredEvent } from './api';

/** What the sync needs from local storage. Implemented with expo-sqlite in localdb.ts. */
export interface LocalEvents {
  pending(limit: number): Promise<MizanEvent[]>;
  markSynced(ids: string[]): Promise<void>;
  lastSeq(): Promise<number>;
  saveRemote(events: StoredEvent[]): Promise<void>;
}

export type SyncResult =
  | { ok: true; pushed: number; pulled: number }
  | { ok: false; reason: 'offline' | 'locked' | 'unauthorized' | 'error'; pushed: number; pulled: number };

const BATCH = 200;

/** Push pending events, then pull anything newer from the server. Safe to call any time. */
export async function syncOnce(api: Pick<Api, 'pushEvents' | 'pullEvents'>, local: LocalEvents): Promise<SyncResult> {
  let pushed = 0;
  let pulled = 0;
  try {
    for (;;) {
      const batch = await local.pending(BATCH);
      if (batch.length === 0) break;
      await api.pushEvents(batch);
      await local.markSynced(batch.map((e) => e.id));
      pushed += batch.length;
      if (batch.length < BATCH) break;
    }
    let since = await local.lastSeq();
    for (;;) {
      const page = await api.pullEvents(since);
      if (page.events.length === 0) break;
      await local.saveRemote(page.events);
      pulled += page.events.length;
      since = page.next;
    }
    return { ok: true, pushed, pulled };
  } catch (error) {
    if (error instanceof ApiError) {
      const reason = error.offline ? 'offline' : error.locked ? 'locked' : error.status === 401 ? 'unauthorized' : 'error';
      return { ok: false, reason, pushed, pulled };
    }
    return { ok: false, reason: 'error', pushed, pulled };
  }
}
