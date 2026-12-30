import type { Api } from '../api';
import { askedBy, onAsked, pushObstacle, readPush, repairPush, turnOffPush, turnOnPush } from '../push';

const KEY = 'BAAB';
const keyBytes = Uint8Array.from([4, 0, 1]).buffer;

interface Fake {
  endpoint: string;
  options: { applicationServerKey: ArrayBuffer };
  unsubscribe: jest.Mock;
  toJSON: () => object;
}

const store = new Map<string, string>();
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
let subscription: Fake | null;
let made: number;
const subscribe = jest.fn();
let messages: ((e: object) => void) | undefined;

function subscriptionAt(endpoint: string, key = keyBytes): Fake {
  return {
    endpoint,
    options: { applicationServerKey: key },
    unsubscribe: jest.fn(async () => {
      subscription = null;
      return true;
    }),
    toJSON: () => ({ endpoint, keys: { p256dh: 'p', auth: 'a' } }),
  };
}

/** The server, as far as notifications go. */
function server(address: string | null, serverZone = zone) {
  const state = { address, zone: serverZone };
  const api = {
    push: jest.fn(async () => ({ key: KEY, zone: state.zone, address: state.address, refused: null, questions: {} })),
    savePushAddress: jest.fn(async (a: { endpoint: string; zone: string }) => {
      Object.assign(state, { address: a.endpoint, zone: a.zone });
      return { ok: true };
    }),
    deletePushAddress: jest.fn(async () => {
      state.address = null;
      return { ok: true };
    }),
  };
  return { state, api: api as unknown as Api, mocks: api };
}

const set = (name: string, value: unknown) => Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });

function phone({ userAgent = 'Mozilla/5.0 (Linux; Android 16)', installed = false, permission = 'granted', push = true } = {}) {
  const manager = { getSubscription: async () => subscription, subscribe };
  const registration = { pushManager: manager };
  set('navigator', {
    language: 'en',
    userAgent,
    maxTouchPoints: 5,
    serviceWorker: {
      ready: Promise.resolve(registration),
      getRegistration: async () => registration,
      addEventListener: (_: string, listen: (e: object) => void) => (messages = listen),
      removeEventListener: () => (messages = undefined),
    },
  });
  const Notification = { permission, requestPermission: jest.fn(async () => permission) };
  set('window', { matchMedia: () => ({ matches: installed }), ...(push ? { PushManager: class {}, Notification } : {}) });
  set('Notification', Notification);
}

beforeEach(() => {
  store.clear();
  set('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
  set('location', { origin: 'https://milon.test' });
  subscription = null;
  made = 0;
  subscribe.mockReset().mockImplementation(async (options: { applicationServerKey: Uint8Array }) => (subscription = subscriptionAt(`new-${++made}`, new Uint8Array(options.applicationServerKey).buffer)));
  phone();
});

it('says what stands in the way', () => {
  expect(pushObstacle()).toBeNull();
  phone({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0)', push: false });
  expect(pushObstacle()).toBe('install');
  phone({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0)', installed: true });
  expect(pushObstacle()).toBeNull();
  phone({ push: false });
  expect(pushObstacle()).toBe('unsupported');
  phone({ permission: 'denied' });
  expect(pushObstacle()).toBe('blocked');
});

it('turns on with my permission, and gives the address and the time zone', async () => {
  const { api, mocks } = server(null);
  expect(await turnOnPush(api, KEY)).toBe(true);
  expect(mocks.savePushAddress).toHaveBeenCalledWith({ endpoint: 'new-1', keys: { p256dh: 'p', auth: 'a' }, zone });
  expect((await readPush(api)).on).toBe(true);
});

it('does nothing when I refuse', async () => {
  phone({ permission: 'denied' });
  const { api, mocks } = server(null);
  expect(await turnOnPush(api, KEY)).toBe(false);
  expect(subscribe).not.toHaveBeenCalled();
  expect(mocks.savePushAddress).not.toHaveBeenCalled();
});

it('stays off when the server did not take the address', async () => {
  const { api, mocks } = server(null);
  mocks.savePushAddress.mockRejectedValue(new Error('locked'));
  await expect(turnOnPush(api, KEY)).rejects.toThrow('locked');
  expect(subscription).toBeNull();
  await repairPush(api);
  expect(subscribe).toHaveBeenCalledTimes(1);
});

it('turns off here even when the server can’t be reached, and stays off', async () => {
  const { api, mocks } = server(null);
  await turnOnPush(api, KEY);
  mocks.deletePushAddress.mockRejectedValue(new Error('offline'));
  await turnOffPush(api);
  expect(subscription).toBeNull();
  await repairPush(api);
  expect(subscribe).toHaveBeenCalledTimes(1);
});

describe('at opening', () => {
  const on = (endpoint: string | null, key?: ArrayBuffer) => {
    store.set('mizan.push', '1');
    subscription = endpoint === null ? null : subscriptionAt(endpoint, key);
  };

  it('leaves a working subscription alone', async () => {
    on('mine');
    const { api, mocks } = server('mine');
    await repairPush(api);
    expect(subscribe).not.toHaveBeenCalled();
    expect(mocks.savePushAddress).not.toHaveBeenCalled();
  });

  it.each([
    ['the phone dropped it', null, 'mine', undefined],
    ['the server deleted it, or was restored', 'mine', null, undefined],
    ['the server has new keys', 'mine', 'mine', Uint8Array.from([4, 9, 9]).buffer],
  ])('makes a new one when %s', async (_why, local, remote, key) => {
    on(local, key);
    const { api, state } = server(remote);
    await repairPush(api);
    expect(state.address).toBe('new-1');
    expect(subscription?.endpoint).toBe('new-1');
  });

  it('tells a new time zone, on the same address', async () => {
    on('mine');
    const { api, state } = server('mine', 'Pacific/Auckland');
    await repairPush(api);
    expect(state).toEqual({ address: 'mine', zone });
    expect(subscribe).not.toHaveBeenCalled();
  });

  it('asks the server nothing when notifications were never turned on, or are blocked', async () => {
    const { api, mocks } = server(null);
    await repairPush(api);
    on('mine');
    phone({ permission: 'denied' });
    await repairPush(api);
    expect(mocks.push).not.toHaveBeenCalled();
  });
});

it('reads only real questions', () => {
  expect(askedBy('lunch', '2026-12-30')).toEqual({ question: 'lunch', date: '2026-12-30' });
  expect(askedBy('snack', '2026-12-30')).toBeNull();
  expect(askedBy('lunch', 'today')).toBeNull();
  expect(askedBy(undefined, undefined)).toBeNull();
});

it('hands over the question of a tapped notification, and says so', () => {
  const show = jest.fn();
  const port = { postMessage: jest.fn() };
  const stop = onAsked(show);
  messages!({ data: { ask: '/ask?question=training&date=2026-12-30' }, ports: [port] });
  expect(show).toHaveBeenCalledWith({ question: 'training', date: '2026-12-30' });
  expect(port.postMessage).toHaveBeenCalled();
  messages!({ data: { figures: 'dark' }, ports: [] });
  expect(show).toHaveBeenCalledTimes(1);
  stop();
  expect(messages).toBeUndefined();
});
