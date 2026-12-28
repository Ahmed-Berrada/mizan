import { act, useEffect } from 'react';
import { AppState, Text, type AppStateStatus } from 'react-native';

import { changeLock, LockGate } from '../LockGate';
import { createTestRoot } from '@/lib/testing';

const mockLock = { on: true, authenticate: jest.fn(async () => ({ success: true })) };
jest.mock('@/lib/settings', () => ({
  loadAppearance: () => 'dark',
  lockEnabled: async () => mockLock.on,
  setLockEnabled: async (on: boolean) => void (mockLock.on = on),
}));
jest.mock('expo-local-authentication', () => ({ authenticateAsync: () => mockLock.authenticate() }));

let emit: (s: AppStateStatus) => void;
let mounts = 0;
let now = 1_000_000;

function Child() {
  useEffect(() => {
    mounts += 1;
  }, []);
  return <Text>my weight</Text>;
}

async function mount(on: boolean, success = true) {
  mockLock.on = on;
  mockLock.authenticate.mockClear().mockResolvedValue({ success });
  mounts = 0;
  const root = createTestRoot();
  await act(async () => root.render(<LockGate><Child /></LockGate>));
  const find = (id: string) => root.container.queryAll((n) => n.props.testID === id);
  return {
    root,
    covered: () => find('lock-cover').length > 0,
    hiddenFromReaders: () => {
      const p = find('lock-content')[0]?.props;
      return p?.importantForAccessibility === 'no-hide-descendants' && p.accessibilityElementsHidden === true;
    },
  };
}

beforeEach(() => {
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, cb) => {
    emit = cb as typeof emit;
    return { remove: () => undefined } as ReturnType<typeof AppState.addEventListener>;
  });
});
afterEach(() => jest.restoreAllMocks());

it('covers the app without unmounting it, and hides it from screen readers', async () => {
  const gate = await mount(true);
  expect(gate.covered()).toBe(false);
  await act(async () => emit('inactive'));
  expect([gate.covered(), gate.hiddenFromReaders()]).toEqual([true, true]);
  await act(async () => emit('active'));
  expect([gate.covered(), gate.hiddenFromReaders()]).toEqual([false, false]);
  expect(mounts).toBe(1);
  await act(async () => gate.root.unmount());
});

it('stays covered until the owner is recognised', async () => {
  const gate = await mount(true, false);
  expect([gate.covered(), gate.hiddenFromReaders()]).toEqual([true, true]);
  await act(async () => gate.root.unmount());
});

it('locks again after a minute away, once', async () => {
  const gate = await mount(true);
  mockLock.authenticate.mockClear();
  await act(async () => emit('background'));
  now += 61_000;
  await act(async () => emit('active'));
  expect(mockLock.authenticate).toHaveBeenCalledTimes(1);
  // The Face ID prompt itself makes the app inactive, then active.
  await act(async () => emit('inactive'));
  await act(async () => emit('active'));
  expect(mockLock.authenticate).toHaveBeenCalledTimes(1);
  expect([gate.covered(), mounts]).toEqual([false, 1]);
  await act(async () => gate.root.unmount());
});

it('turning the lock on works at once, without covering the settings screen', async () => {
  const gate = await mount(false);
  await act(async () => emit('inactive'));
  expect(gate.covered()).toBe(false);
  await act(async () => emit('active'));
  await act(async () => changeLock(true));
  expect(gate.covered()).toBe(false);
  await act(async () => emit('inactive'));
  expect(gate.covered()).toBe(true);
  await act(async () => gate.root.unmount());
});
