import type { MizanEvent } from '@mizan/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import type { ReactElement } from 'react';

import AddFood from '@/app/add';
import Voice from '@/app/voice';
import { ApiError } from '@/lib/api';
import type { SpeechProblem } from '@/lib/speech';
import { createTestRoot } from '@/lib/testing';

const mockEvents: MizanEvent[] = [];
jest.mock('@/lib/localdb', () => ({
  addEvent: async (e: MizanEvent) => void mockEvents.push(e),
  eventsOfType: async (types: string[]) => mockEvents.filter((e) => types.includes(e.type)),
}));
jest.mock('@/lib/settings', () => ({ loadAppearance: () => 'dark' }));
jest.mock('@/lib/health/sync', () => ({ exportToHealth: async () => undefined }));
jest.mock('expo-crypto', () => ({ randomUUID: () => jest.requireActual<{ randomUUID: () => string }>('node:crypto').randomUUID() }));
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual<object>('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/components/Paired', () => ({ Paired: ({ children }: { children: ReactElement }) => children }));

const mockHit = (code: string, name: string) => ({
  product: { code, name, brand: 'Brand', servingG: null, per100g: { kcal: 100, protein: 1, carbs: 1, fat: 1, fiber: null, sugars: null, satFat: null, salt: null }, nova: null },
  kcal: 100,
  health: { score: null, label: null, confidence: 'high' },
});
const mockApi = {
  speech: jest.fn<Promise<{ text: string }>, []>(),
  search: async (q: string) => ({ products: q === 'rice' ? [mockHit('11111111', 'Rice')] : [mockHit('22222222', 'Tuna')] }),
};
let mockServer: 'locked' | 'ready' = 'locked';
jest.mock('@/lib/connection', () => ({ useApi: () => mockApi, useConnection: () => ({ server: mockServer }) }));

let mockHandlers: { done: (s: Uint8Array) => void; fail: (p: SpeechProblem) => void };
let mockCanRecord = true;
jest.mock('@/lib/speech', () => ({
  speechAvailable: () => mockCanRecord,
  recordSpeech: (on: typeof mockHandlers) => {
    mockHandlers = on;
    return { stop: () => undefined, cancel: () => undefined };
  },
}));

let mockParams: Record<string, string> = {};
let mockUnder = true;
const mockDismissTo = jest.fn();
const mockReplace = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), canGoBack: () => true, canDismiss: () => mockUnder, dismissTo: (to: unknown) => mockDismissTo(to), replace: (to: unknown) => mockReplace(to) },
  useLocalSearchParams: () => mockParams,
  useFocusEffect: () => undefined,
  Stack: { Screen: () => null },
}));

const settle = (ms = 20) => act(async () => new Promise((r) => setTimeout(r, ms)));
const touch = { nativeEvent: {}, persist: () => undefined, stopPropagation: () => undefined, currentTarget: 1, target: 1 };

async function mount(screen: ReactElement) {
  const root = createTestRoot();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await act(async () => root.render(<QueryClientProvider client={client}>{screen}</QueryClientProvider>));
  await settle();
  const press = async (label: string) => {
    const [node] = root.container.queryAll((n) => n.props.accessibilityLabel === label && typeof n.props.onClick === 'function');
    if (!node) throw new Error(`no button "${label}"`);
    await act(async () => (node.props.onClick as (e: unknown) => void)(touch));
    await settle();
  };
  const texts = () => root.container.queryAll((n) => typeof n.props.children === 'string').map((n) => n.props.children as string);
  const inputs = () => root.container.queryAll((n) => n.props.accessibilityLabel === 'Search foods' && typeof n.props.onChangeText === 'function');
  const type = async (value: string) => {
    await act(async () => (inputs()[0]!.props.onChangeText as (text: string) => void)(value));
    await settle(350);
    // The search starts once the wait is over, its answer is drawn after.
    await settle(50);
    await settle(50);
  };
  return { press, texts, inputs, type, unmount: () => act(async () => root.unmount()) };
}

beforeEach(() => {
  mockEvents.length = 0;
  mockParams = { meal: 'lunch', date: '2026-03-28' };
  mockUnder = true;
  mockCanRecord = true;
  mockDismissTo.mockClear();
  mockReplace.mockClear();
  mockApi.speech.mockReset();
});

const addScreen = (why?: string) => ({
  pathname: '/add',
  params: { meal: 'lunch', date: '2026-03-28', type: expect.any(String), ...(why ? { why } : {}) },
});

it('"Type instead" goes to the add screen of the same meal and day, with no reason', async () => {
  const screen = await mount(<Voice />);
  await screen.press('Type instead');
  expect(mockDismissTo).toHaveBeenCalledWith(addScreen());
  await screen.unmount();
});

it('replaces the dictation when there is nothing to go back to', async () => {
  mockUnder = false;
  const screen = await mount(<Voice />);
  await screen.press('Type instead');
  expect(mockReplace).toHaveBeenCalledWith(addScreen());
  expect(mockDismissTo).not.toHaveBeenCalled();
  await screen.unmount();
});

it.each(['refused', 'no_microphone', 'dead'] as const)('a microphone that fails (%s) goes there too, with the reason', async (why) => {
  const screen = await mount(<Voice />);
  await screen.press('Start speaking');
  await act(async () => mockHandlers.fail(why));
  expect(mockDismissTo).toHaveBeenCalledWith(addScreen(why));
  await screen.unmount();
});

it.each([
  [423, 'locked'],
  [0, 'offline'],
  [500, 'unread'],
])('a reader that fails with %i goes there with the reason "%s"', async (status, why) => {
  mockApi.speech.mockRejectedValue(new ApiError(status, 'x'));
  const screen = await mount(<Voice />);
  await screen.press('Start speaking');
  await act(async () => mockHandlers.done(new Uint8Array(1)));
  expect(mockDismissTo).toHaveBeenCalledWith(addScreen(why));
  await screen.unmount();
});

it('a device that cannot record goes there at once', async () => {
  mockCanRecord = false;
  const screen = await mount(<Voice />);
  expect(mockDismissTo).toHaveBeenCalledWith(addScreen('unavailable'));
  await screen.unmount();
});

it('a failure that arrives after I left moves nothing', async () => {
  let refuse!: (e: unknown) => void;
  mockApi.speech.mockReturnValue(new Promise((_, reject) => (refuse = reject)));
  const screen = await mount(<Voice />);
  await screen.press('Start speaking');
  await act(async () => mockHandlers.done(new Uint8Array(1)));
  await screen.unmount();
  await act(async () => refuse(new ApiError(0, 'offline')));
  expect(mockDismissTo).not.toHaveBeenCalled();
});

it('offers typing when nothing was understood, and no text to correct', async () => {
  mockApi.speech.mockResolvedValue({ text: ',' });
  const screen = await mount(<Voice />);
  await screen.press('Start speaking');
  await act(async () => mockHandlers.done(new Uint8Array(1)));
  await settle();
  expect(screen.texts()).toContain('No food understood. Try again, or type it.');
  expect(screen.texts()).not.toContain('Correct the text');
  await screen.press('Type instead');
  expect(mockDismissTo).toHaveBeenCalledWith(addScreen());
  await screen.unmount();
});

it('the add screen says why, with the keyboard in the search', async () => {
  mockParams = { meal: 'lunch', date: '2026-03-28', type: '1', why: 'refused' };
  const screen = await mount(<AddFood />);
  expect(screen.texts()).toContain('The microphone is blocked. Allow it for this site in the settings, then open Milon again.');
  expect(screen.inputs()[0]!.props.autoFocus).toBe(true);
  await screen.unmount();
});

it('opened the usual way, the add screen keeps the keyboard down and gives no reason', async () => {
  const screen = await mount(<AddFood />);
  expect(screen.inputs()[0]!.props.autoFocus).toBe(false);
  expect(screen.texts().join()).not.toMatch(/microphone|locked/);
  await screen.unmount();
});

it('takes two foods one after the other, in the meal and day asked for', async () => {
  mockParams = { meal: 'lunch', date: '2026-03-28', type: '1' };
  const screen = await mount(<AddFood />);
  await screen.type('rice');
  await screen.press('Add Rice');
  await screen.type('tuna');
  await screen.press('Add Tuna');
  expect(mockEvents.map((e) => e.payload)).toEqual([
    expect.objectContaining({ meal: 'lunch', date: '2026-03-28', food: expect.objectContaining({ name: 'Rice' }) }),
    expect.objectContaining({ meal: 'lunch', date: '2026-03-28', food: expect.objectContaining({ name: 'Tuna' }) }),
  ]);
  await screen.unmount();
});

it('the add screen stops saying the server is locked once it is unlocked', async () => {
  const sentence = 'The server is locked after a restart.';
  mockParams = { meal: 'lunch', date: '2026-03-28', type: '1', why: 'locked' };
  mockServer = 'locked';
  expect((await mount(<AddFood />)).texts()).toContain(sentence);
  mockServer = 'ready';
  expect((await mount(<AddFood />)).texts()).not.toContain(sentence);
});
