import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { AppState, Text } from 'react-native';

import type { Connection } from '../api';
import { ConnectionProvider, UnsyncedEventsError, useApi, useConnection } from '../connection';
import { createTestRoot } from '../testing';

const mockStore = { conn: null as Connection | null, load: null as Promise<Connection | null> | null, pending: 0, rejected: 0, wiped: 0 };
const mockStatus = { unlocked: true, down: false, asked: 0, code: 200 };
let mockChange: (c: 'write' | 'sync' | 'wipe') => void = () => undefined;
// Like the real one: a locked server refuses the sync too.
const mockSync = jest.fn(async () =>
  mockStatus.unlocked ? { ok: true, pushed: 0, pulled: 0 } : { ok: false, reason: 'locked', pushed: 0, pulled: 0 },
);

jest.mock('../settings', () => ({
  loadConnection: () => mockStore.load ?? Promise.resolve(mockStore.conn),
  saveConnection: async (c: Connection) => void (mockStore.conn = c),
  clearConnection: async () => void (mockStore.conn = null),
}));
jest.mock('../localdb', () => ({
  localEvents: {},
  onLocalChange: (cb: typeof mockChange) => {
    mockChange = cb;
    return () => undefined;
  },
  syncCounts: async () => ({ pending: mockStore.pending, rejected: mockStore.rejected }),
  wipeLocal: async () => {
    mockStore.wiped += 1;
    mockStore.pending = 0;
    mockStore.rejected = 0;
  },
}));
jest.mock('../health/sync', () => ({ importFromHealth: async () => null }));
jest.mock('../sync', () => ({ ...jest.requireActual('../sync'), syncOnce: () => mockSync() }));

const CONN = { serverUrl: 'https://box', token: 'mzn_x' };
let state: ReturnType<typeof useConnection>;
let api: ReturnType<typeof useApi>;
let renders = 0;
const capture = (s: typeof state, a: typeof api) => {
  state = s;
  api = a;
  renders += 1;
};

function Screen() {
  const current = useConnection();
  capture(current, useApi());
  return <Text>{current.conn ? 'paired' : 'not paired'}</Text>;
}

async function mount() {
  const root = createTestRoot();
  await act(async () => {
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <ConnectionProvider>
          <Screen />
        </ConnectionProvider>
      </QueryClientProvider>,
    );
  });
  return root;
}

globalThis.fetch = jest.fn(async (url: string | URL | Request) => {
  if (mockStatus.down) throw new TypeError('down');
  if (String(url).endsWith('/api/status')) {
    mockStatus.asked += 1;
    return new Response(JSON.stringify({ unlocked: mockStatus.unlocked }));
  }
  return new Response('{}', { status: mockStatus.code });
}) as typeof fetch;

beforeEach(() => {
  Object.assign(mockStatus, { unlocked: true, down: false, asked: 0, code: 200 });
  Object.assign(mockStore, { conn: CONN, load: null, pending: 0, rejected: 0, wiped: 0 });
  mockSync.mockClear();
  renders = 0;
});

it('shows no screen until the saved connection is read', async () => {
  let loaded!: (c: Connection) => void;
  mockStore.load = new Promise((r) => (loaded = r));
  const root = await mount();
  expect(renders).toBe(0);
  await act(async () => loaded(CONN));
  expect(state).toMatchObject({ ready: true, conn: CONN });
  await act(async () => root.unmount());
});

it('useApi never throws while rendering, even without a pairing', async () => {
  mockStore.conn = null;
  const root = await mount();
  await expect(api.search('x')).rejects.toMatchObject({ status: 401, code: 'not_connected' });
  await act(async () => root.unmount());
});

it('counts follow a local write at once', async () => {
  const root = await mount();
  expect(state.pending).toBe(0);
  mockStore.pending = 2;
  mockStore.rejected = 1;
  await act(async () => mockChange('write'));
  expect([state.pending, state.rejected]).toEqual([2, 1]);
  await act(async () => root.unmount());
});

it('disconnect tries to sync, refuses to lose events, and erases only when forced', async () => {
  const root = await mount();
  mockSync.mockClear();
  mockStore.pending = 2;
  mockStore.rejected = 1;
  let error: unknown;
  await act(async () => {
    error = await state.disconnect().catch((e: unknown) => e);
  });
  expect(mockSync).toHaveBeenCalledTimes(1);
  expect(error).toBeInstanceOf(UnsyncedEventsError);
  expect(error).toMatchObject({ count: 3 });
  expect([mockStore.wiped, mockStore.conn]).toEqual([0, CONN]);
  // Still usable after a refusal.
  await act(async () => expect(await state.sync()).toMatchObject({ ok: true }));

  await act(async () => state.disconnect({ force: true }));
  expect([mockStore.wiped, mockStore.conn, state.conn]).toEqual([1, null, null]);
  await act(async () => root.unmount());
});

it('reconnect changes the pairing without erasing anything', async () => {
  const root = await mount();
  mockStore.pending = 4;
  const next = { serverUrl: 'https://box', token: 'mzn_new' };
  await act(async () => state.reconnect(next));
  expect([mockStore.wiped, mockStore.conn, state.conn]).toEqual([0, next, next]);
  await act(async () => root.unmount());
});

it('asks the server how it is at opening, and only then', async () => {
  mockStatus.unlocked = false;
  const root = await mount();
  expect([state.server, mockStatus.asked]).toEqual(['locked', 1]);
  await act(async () => root.unmount());
});

it('asks again on return to the app', async () => {
  const listen = jest.mocked(AppState.addEventListener);
  listen.mockClear();
  const root = await mount();
  expect(state.server).toBe('ready');
  mockStatus.down = true;
  await act(async () => listen.mock.calls.forEach(([, on]) => on('active')));
  expect(state.server).toBe('unreachable');
  await act(async () => root.unmount());
});

it('asks again as soon as a request is answered 423, and not for another refusal', async () => {
  const root = await mount();
  mockStatus.unlocked = false;
  mockStatus.code = 401;
  await act(async () => void (await api.search('oats').catch(() => undefined)));
  expect([state.server, mockStatus.asked]).toEqual(['ready', 1]);
  mockStatus.code = 423;
  await act(async () => void (await api.search('oats').catch(() => undefined)));
  expect([state.server, mockStatus.asked]).toEqual(['locked', 2]);
  await act(async () => root.unmount());
});

it('is ready again once checked after an unlock', async () => {
  mockStatus.unlocked = false;
  const root = await mount();
  mockStatus.unlocked = true;
  await act(async () => state.checkServer());
  expect(state.server).toBe('ready');
  await act(async () => root.unmount());
});

it('asks nothing without a pairing', async () => {
  mockStore.conn = null;
  const root = await mount();
  expect([state.server, mockStatus.asked]).toEqual([null, 0]);
  await act(async () => root.unmount());
});

it('asks again when the regular sync shows the server went away, then came back', async () => {
  const root = await mount();
  mockStatus.down = true;
  mockSync.mockResolvedValueOnce({ ok: false, reason: 'offline', pushed: 0, pulled: 0 } as never);
  await act(async () => void (await state.sync()));
  expect(state.server).toBe('unreachable');
  mockStatus.down = false;
  await act(async () => void (await state.sync()));
  expect(state.server).toBe('ready');
  await act(async () => root.unmount());
});
