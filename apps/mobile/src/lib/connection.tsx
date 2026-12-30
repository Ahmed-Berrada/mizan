import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { ApiError, createApi, onServerLocked, type Api, type Connection } from './api';
import { importFromHealth } from './health/sync';
import { localEvents, onLocalChange, syncCounts, wipeLocal } from './localdb';
import { serverState, type ServerState } from './serverState';
import { clearConnection, loadConnection, saveConnection } from './settings';
import { syncOnce, SyncRunner, type SyncResult } from './sync';

/** `disconnect()` refused: these events exist only on this phone. */
export class UnsyncedEventsError extends Error {
  constructor(readonly count: number) {
    super(`${count} events are not on the server`);
    this.name = 'UnsyncedEventsError';
  }
}

interface ConnectionState {
  ready: boolean;
  conn: Connection | null;
  api: Api | null;
  lastSync: (SyncResult & { at: Date }) | null;
  /** Events waiting to be sent. */
  pending: number;
  /** Events the server refused. They stay on the phone and are retried after a server update. */
  rejected: number;
  /** How the server answered last; null until it has been asked. */
  server: ServerState | null;
  checkServer: () => Promise<void>;
  connect: (conn: Required<Connection>) => Promise<void>;
  /** Pair again (a revoked phone, a new address) and keep everything on the phone. */
  reconnect: (conn: Required<Connection>) => Promise<void>;
  /**
   * Try one last sync, then erase my data from the phone and unpair it. Rejects with
   * `UnsyncedEventsError` (and erases nothing) if events would be lost, unless `force` is set.
   */
  disconnect: (options?: { force?: boolean }) => Promise<void>;
  sync: () => Promise<SyncResult | null>;
}

const Ctx = createContext<ConnectionState | null>(null);
const SYNC_EVERY_MS = 60_000;

export function ConnectionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [ready, setReady] = useState(false);
  const [conn, setConn] = useState<Connection | null>(null);
  const [lastSync, setLastSync] = useState<ConnectionState['lastSync']>(null);
  const [counts, setCounts] = useState({ pending: 0, rejected: 0 });

  useEffect(() => {
    loadConnection()
      .then(setConn)
      .catch((error: unknown) => console.warn('could not read the saved connection', error))
      .finally(() => setReady(true));
  }, []);

  const refreshCounts = useCallback(
    () =>
      syncCounts().then((next) => {
        setCounts((now) => (now.pending === next.pending && now.rejected === next.rejected ? now : next));
        return next;
      }),
    [],
  );

  const api = useMemo(() => (conn ? createApi(conn) : null), [conn]);

  // Asked at opening, on return to the app and when a request says "locked": never in a loop of its own.
  const [answer, setAnswer] = useState<{ api: Api; state: ServerState } | null>(null);
  const asked = useRef(0);
  const answered = useRef<ServerState | null>(null);
  const checkServer = useCallback(async () => {
    if (!api) return;
    const mine = ++asked.current;
    const state = await serverState(api);
    // A later question has the fresher answer.
    if (mine !== asked.current) return;
    answered.current = state;
    setAnswer({ api, state });
  }, [api]);
  const server = answer && answer.api === api ? answer.state : null;

  useEffect(() => {
    void checkServer();
    const unlisten = onServerLocked(() => void checkServer());
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void checkServer();
    });
    return () => {
      unlisten();
      sub.remove();
    };
  }, [checkServer]);

  // The regular sync also shows when the server went away or came back: ask again only then.
  useEffect(() => {
    if (!lastSync) return;
    const last = answered.current;
    const changed = lastSync.ok ? last === 'locked' || last === 'unreachable' : lastSync.reason === 'offline' && last === 'ready';
    if (changed) void checkServer();
  }, [lastSync, checkServer]);

  const runner = useMemo(
    () =>
      conn
        ? new SyncRunner(async (signal) => {
            // Health data first, so it goes out in the same sync. A failure there never blocks sync.
            await importFromHealth().catch(() => null);
            const result = await syncOnce(createApi(conn, undefined, signal), localEvents, signal);
            if (!signal.aborted) setLastSync({ ...result, at: new Date() });
            await refreshCounts();
            return result;
          })
        : null,
    [conn, refreshCounts],
  );

  const sync = useCallback(async () => (runner ? runner.now() : null), [runner]);

  useEffect(() => {
    void refreshCounts();
    return onLocalChange((change) => {
      void refreshCounts();
      if (change === 'write') runner?.soon();
      else void queryClient.invalidateQueries({ queryKey: ['events'] });
    });
  }, [runner, refreshCounts, queryClient]);

  useEffect(() => {
    if (!runner) return;
    runner.resume();
    void runner.now();
    const timer = setInterval(() => void runner.now(), SYNC_EVERY_MS);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void runner.now();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
      void runner.stop();
    };
  }, [runner]);

  const value = useMemo<ConnectionState>(() => {
    const switchTo = async (c: Required<Connection>) => {
      await runner?.stop();
      try {
        await saveConnection(c);
      } catch (error) {
        runner?.resume();
        throw error;
      }
      setLastSync(null);
      setConn(c);
    };
    return {
      ready,
      conn,
      api,
      lastSync,
      ...counts,
      server,
      checkServer,
      sync,
      connect: switchTo,
      reconnect: switchTo,
      disconnect: async ({ force = false } = {}) => {
        await runner?.stop();
        try {
          if (conn) await syncOnce(createApi(conn), localEvents);
          const left = await refreshCounts();
          const count = left.pending + left.rejected;
          if (count > 0 && !force) throw new UnsyncedEventsError(count);
          // Unpairing removes my data from the phone too; the server keeps everything.
          await wipeLocal();
          await clearConnection();
        } catch (error) {
          runner?.resume();
          throw error;
        }
        setLastSync(null);
        setConn(null);
      },
    };
  }, [ready, conn, api, lastSync, counts, server, checkServer, sync, runner, refreshCounts]);

  // Screens never see the moment before the saved connection is read.
  return <Ctx.Provider value={value}>{ready ? children : null}</Ctx.Provider>;
}

export function useConnection(): ConnectionState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useConnection outside ConnectionProvider');
  return ctx;
}

/** Stands in while the phone isn't paired (a direct link, or just after unpairing): every call fails cleanly. */
const notConnected = new Proxy({} as Api, {
  get: () => () => Promise.reject(new ApiError(401, 'not_connected')),
});

/** The API client. Never throws while rendering; without a pairing its calls reject with 401 `not_connected`. */
export function useApi(): Api {
  return useConnection().api ?? notConnected;
}
