import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';

import { Notifications } from '@/components/Notifications.web';
import { ApiError } from '@/lib/api';
import type { PushView } from '@/lib/push';
import { createTestRoot } from '@/lib/testing';

const mockApi = { saveQuestion: jest.fn() };
jest.mock('@/lib/connection', () => ({ useApi: () => mockApi }));
jest.mock('@/lib/settings', () => ({ loadAppearance: () => 'dark' }));
const mockNotify = jest.fn();
jest.mock('@/lib/notify', () => ({ notify: (text: string) => mockNotify(text) }));

let mockView: PushView;
let mockObstacle: string | null = null;
const mockTurnOn = jest.fn();
jest.mock('@/lib/push', () => ({
  phoneZone: () => 'Europe/Paris',
  pushObstacle: () => mockObstacle,
  readPush: async () => mockView,
  turnOnPush: (...args: unknown[]) => mockTurnOn(...args),
  turnOffPush: async () => void (mockView = { ...mockView, on: false }),
}));

const settle = (ms = 20) => act(async () => new Promise((r) => setTimeout(r, ms)));
const touch = { nativeEvent: {}, persist: () => undefined, stopPropagation: () => undefined, currentTarget: 1, target: 1 };

async function mount() {
  const root = createTestRoot();
  await act(async () => root.render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Notifications /></QueryClientProvider>));
  await settle();
  const time = (name: string) => root.container.queryAll((n) => n.props['aria-label'] === `Time for ${name}`)[0]!;
  return {
    texts: () => root.container.queryAll((n) => typeof n.props.children === 'string').map((n) => n.props.children as string),
    time: (name: string) => time(name).props.value,
    choose: (name: string, value: string) => act(async () => (time(name).props.onChange as (e: unknown) => void)({ target: { value } })),
    press: async (label: string) => {
      const [node] = root.container.queryAll((n) => n.props.accessibilityLabel === label && typeof n.props.onClick === 'function');
      await act(async () => (node!.props.onClick as (e: unknown) => void)(touch));
      await settle();
    },
    unmount: () => act(async () => root.unmount()),
  };
}

beforeEach(() => {
  const at = (time: string) => ({ on: true, time });
  mockView = { key: 'KEY', zone: 'Europe/Paris', address: 'here', refused: null, on: true, questions: { breakfast: at('09:00'), lunch: at('13:00'), dinner: at('20:30'), training: at('18:00') } };
  mockObstacle = null;
  mockNotify.mockClear();
  mockApi.saveQuestion.mockReset().mockResolvedValue({ ok: true });
  mockTurnOn.mockReset().mockImplementation(async () => {
    mockView = { ...mockView, on: true };
    return true;
  });
});

it.each([
  ['install', /home screen/],
  ['blocked', /are blocked/],
  ['unsupported', /can’t receive/],
])('explains what stands in the way (%s), with nothing to press', async (obstacle, text) => {
  mockObstacle = obstacle;
  const screen = await mount();
  expect(screen.texts().join()).toMatch(text);
  expect(screen.texts()).not.toContain('Turn on notifications');
  await screen.unmount();
});

it('turns on, then shows the four questions, and off again', async () => {
  mockView = { ...mockView, on: false };
  const screen = await mount();
  await screen.press('Turn on notifications');
  expect(mockTurnOn).toHaveBeenCalledWith(mockApi, 'KEY');
  expect(['Breakfast', 'Lunch', 'Dinner', 'Training'].map(screen.time)).toEqual(['09:00', '13:00', '20:30', '18:00']);
  await screen.press('Turn off on this phone');
  expect(screen.texts()).toContain('Turn on notifications');
  await screen.unmount();
});

it('says when I refused', async () => {
  mockView = { ...mockView, on: false };
  mockTurnOn.mockResolvedValue(false);
  const screen = await mount();
  await screen.press('Turn on notifications');
  expect(mockNotify).toHaveBeenCalledWith('Notifications were not allowed.');
  await screen.unmount();
});

it('saves the time the wheel stops on, once', async () => {
  const screen = await mount();
  for (const time of ['12:00', '', '12:10', '12:15']) await screen.choose('Lunch', time);
  expect(mockApi.saveQuestion).not.toHaveBeenCalled();
  await settle(650);
  expect(mockApi.saveQuestion.mock.calls).toEqual([['lunch', { on: true, time: '12:15', zone: 'Europe/Paris' }]]);
  await screen.unmount();
  expect(mockApi.saveQuestion).toHaveBeenCalledTimes(1);
});

it('saves a time just chosen when I leave the screen', async () => {
  const screen = await mount();
  await screen.choose('Dinner', '21:00');
  await screen.unmount();
  expect(mockApi.saveQuestion.mock.calls).toEqual([['dinner', { on: true, time: '21:00', zone: 'Europe/Paris' }]]);
});

it('goes back to the saved time when the server refuses, and says why', async () => {
  mockApi.saveQuestion.mockRejectedValue(new ApiError(423, 'locked'));
  const screen = await mount();
  await screen.choose('Dinner', '21:00');
  await settle(650);
  expect(screen.time('Dinner')).toBe('20:30');
  expect(mockNotify).toHaveBeenCalledWith('The server is locked after a restart. Unlock it in Settings.');
  await screen.unmount();
});

it('says when the push service refused the last question', async () => {
  mockView = { ...mockView, refused: 403 };
  const screen = await mount();
  expect(screen.texts()).toContain('The last question was refused by the notification service (403).');
  await screen.unmount();
});
