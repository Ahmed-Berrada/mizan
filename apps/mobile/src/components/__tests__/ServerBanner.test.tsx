import { act } from 'react';

import { ServerBanner } from '@/components/ServerBanner';
import { createTestRoot } from '@/lib/testing';

const mockConnection = { server: null as string | null, pending: 0 };
const mockPush = jest.fn();
jest.mock('@/lib/connection', () => ({ useConnection: () => mockConnection }));
jest.mock('@/lib/settings', () => ({ loadAppearance: () => 'dark' }));
jest.mock('expo-router', () => ({ router: { push: (to: string) => mockPush(to) } }));

async function shown(server: string | null, pending = 0) {
  Object.assign(mockConnection, { server, pending });
  const root = createTestRoot();
  await act(async () => root.render(<ServerBanner />));
  const texts = root.container.queryAll((n) => typeof n.props.children === 'string').map((n) => n.props.children);
  const buttons = root.container.queryAll((n) => typeof n.props.onClick === 'function');
  return { texts, buttons, unmount: () => act(async () => root.unmount()) };
}

it.each([null, 'ready'])('shows nothing when the server is %s', async (server) => {
  const banner = await shown(server, 3);
  expect(banner.texts).toEqual([]);
  await banner.unmount();
});

it.each([
  [0, 'Nothing is waiting to be sent.'],
  [1, '1 entry waiting to be sent.'],
  [3, '3 entries waiting to be sent.'],
])('says the server is locked with %i waiting, and opens the unlock screen', async (pending, waiting) => {
  const banner = await shown('locked', pending);
  expect(banner.texts).toEqual(['Server locked', waiting, 'Unlock']);
  await act(async () => (banner.buttons[0]!.props.onClick as (e: unknown) => void)({ nativeEvent: {}, persist: () => undefined, stopPropagation: () => undefined, currentTarget: 1, target: 1 }));
  expect(mockPush).toHaveBeenLastCalledWith('/unlock');
  await banner.unmount();
});

it('says something else when the server cannot be reached, with nothing to unlock', async () => {
  const banner = await shown('unreachable', 2);
  expect(banner.texts).toEqual(['Server unreachable', '2 entries waiting to be sent.']);
  expect(banner.buttons).toHaveLength(0);
  await banner.unmount();
});
