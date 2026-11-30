import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { createApi, type Api, type Connection } from './api';
import { importFromHealth } from './health/sync';
import { localEvents, pendingCount, wipeLocal } from './localdb';
import { clearConnection, loadConnection, saveConnection } from './settings';
import { syncOnce, type SyncResult } from './sync';

interface ConnectionState {
  ready: boolean;
  conn: Connection | null;
  api: Api | null;
  lastSync: (SyncResult & { at: Date }) | null;
  pending: number;
  connect: (conn: Required<Connection>) => Promise<void>;
  disconnect: () => Promise<void>;
  sync: () => Promise<SyncResult | null>;
}

const Ctx = createContext<ConnectionState | null>(null);
const SYNC_EVERY_MS = 60_000;

export function ConnectionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [conn, setConn] = useState<Connection | null>(null);
  const [lastSync, setLastSync] = useState<ConnectionState['lastSync']>(null);
  const [pending, setPending] = useState(0);
  const syncing = useRef(false);

  useEffect(() => {
    loadConnection()
      .then(setConn)
      .finally(() => setReady(true));
  }, []);

  const api = useMemo(() => (conn ? createApi(conn) : null), [conn]);

  const sync = useCallback(async () => {
    if (!api || syncing.current) return null;
    syncing.current = true;
    try {
      // Health data first, so it goes out in the same sync. A failure there never blocks sync.
      await importFromHealth().catch(() => null);
      const result = await syncOnce(api, localEvents);
      setLastSync({ ...result, at: new Date() });
      return result;
    } finally {
      setPending(await pendingCount());
      syncing.current = false;
    }
  }, [api]);

  useEffect(() => {
    if (!api) return;
    void sync();
    const timer = setInterval(() => void sync(), SYNC_EVERY_MS);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void sync();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [api, sync]);

  const value = useMemo<ConnectionState>(
    () => ({
      ready,
      conn,
      api,
      lastSync,
      pending,
      sync,
      connect: async (c) => {
        await saveConnection(c);
        setConn(c);
      },
      disconnect: async () => {
        // Unpairing removes my data from the phone too; the server keeps everything.
        await wipeLocal();
        await clearConnection();
        setConn(null);
      },
    }),
    [ready, conn, api, lastSync, pending, sync],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useConnection(): ConnectionState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useConnection outside ConnectionProvider');
  return ctx;
}

/** The API client; screens under the paired area can rely on it existing. */
export function useApi(): Api {
  const { api } = useConnection();
  if (!api) throw new Error('not connected');
  return api;
}
