import { buildDays, type MizanEvent } from '@mizan/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';

import EditEntry from '@/app/entry/[id]';
import Today from '@/app/(tabs)/index';
import { createTestRoot } from '@/lib/testing';
import { clearNotice, getNotice } from '@/lib/notify';

const mockEvents: MizanEvent[] = [];
jest.mock('@/lib/localdb', () => ({
  addEvent: async (e: MizanEvent) => void mockEvents.push(e),
  addEvents: async (list: MizanEvent[]) => void mockEvents.push(...list),
  eventsOfType: async (types: string[]) => mockEvents.filter((e) => types.includes(e.type)),
}));
jest.mock('@/lib/settings', () => ({ loadAppearance: () => 'dark' }));
jest.mock('@/lib/health/sync', () => ({ exportToHealth: async () => undefined }));
jest.mock('expo-crypto', () => ({ randomUUID: () => jest.requireActual<{ randomUUID: () => string }>('node:crypto').randomUUID() }));
jest.mock('@/lib/useToday', () => ({ useToday: () => '2026-03-29' }));
jest.mock('@/components/BodyToday', () => ({ BodyToday: () => null }));
const mockParams: { id?: string } = {};
const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: () => mockBack(), replace: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => mockParams,
  useFocusEffect: () => undefined,
}));

const food = {
  code: null,
  name: 'Oats',
  brand: null,
  per100g: { kcal: 400, protein: 10, carbs: 60, fat: 8, fiber: 9, sugars: 1, satFat: 1, salt: 0 },
  nova: null,
  score: null,
};
let n = 0;
function log(date: string, meal: 'breakfast' | 'lunch', grams: number): string {
  const entryId = `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
  mockEvents.push({ id: entryId, occurredAt: `2026-03-01T10:00:${String(n).padStart(2, '0')}.000Z`, type: 'food_entry', payload: { entryId, date, meal, grams, food } });
  return entryId;
}
const entries = (date: string) => (buildDays(mockEvents).get(date)?.entries ?? []).map((e) => `${e.meal} ${e.grams}`);

const settle = () => act(async () => new Promise((r) => setTimeout(r, 20)));

async function mount(screen: React.ReactElement) {
  const root = createTestRoot();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await act(async () => root.render(<QueryClientProvider client={client}>{screen}</QueryClientProvider>));
  await settle();
  const named = (node: unknown, label: string | RegExp) => (typeof label === 'string' ? node === label : label.test(String(node)));
  const find = (label: string | RegExp) => root.container.queryAll((node) => named(node.props.accessibilityLabel, label) && typeof node.props.onClick === 'function');
  const press = async (label: string | RegExp, times = 1) => {
    const [node] = find(label);
    if (!node) throw new Error(`no button "${label}"`);
    const click = node.props.onClick as (e: unknown) => void;
    await act(async () => {
      for (let i = 0; i < times; i++) click({ nativeEvent: {}, persist: () => undefined, stopPropagation: () => undefined, currentTarget: 1, target: 1 });
    });
    await settle();
  };
  return { find: (label: string) => find(label).length > 0, press, unmount: () => act(async () => root.unmount()) };
}

const undo = async () => {
  await act(async () => void (await getNotice()!.action!.run()));
  await settle();
};

afterEach(clearNotice);
beforeEach(() => {
  mockEvents.length = 0;
  mockBack.mockClear();
});

it('adds the last logged meal in one press, once even when pressed twice, and undoes it', async () => {
  log('2026-03-28', 'breakfast', 60);
  log('2026-03-28', 'breakfast', 40);
  const screen = await mount(<Today />);
  await screen.press('Same as yesterday, 400 kcal, add to Breakfast', 2);
  expect(entries('2026-03-29')).toEqual(['breakfast 60', 'breakfast 40']);
  expect(entries('2026-03-28')).toEqual(['breakfast 60', 'breakfast 40']);
  expect(getNotice()?.message).toBe('2 foods added to today, Breakfast');
  // The meal is no longer empty, so the offer is gone.
  expect(screen.find('Same as yesterday, 400 kcal, add to Breakfast')).toBe(false);
  await undo();
  expect(entries('2026-03-29')).toEqual([]);
  expect(entries('2026-03-28')).toHaveLength(2);
  await screen.unmount();
});

it('copies a past day onto today, keeping what was already there, and undoes only the copies', async () => {
  log('2026-03-28', 'breakfast', 60);
  log('2026-03-28', 'lunch', 200);
  log('2026-03-29', 'lunch', 30);
  const screen = await mount(<Today />);
  // The day before, in the week strip.
  await screen.press(/^Saturday/);
  await screen.press('Copy this day to today');
  expect(entries('2026-03-29').sort()).toEqual(['breakfast 60', 'lunch 200', 'lunch 30']);
  // Back on today, where the past-day actions are gone.
  expect(screen.find('Copy this day to today')).toBe(false);
  await undo();
  expect(entries('2026-03-29')).toEqual(['lunch 30']);
  await screen.unmount();
});

it('copies one past meal to today', async () => {
  log('2026-03-28', 'breakfast', 60);
  log('2026-03-28', 'lunch', 200);
  const screen = await mount(<Today />);
  // The day before, in the week strip.
  await screen.press(/^Saturday/);
  await screen.press('Copy Lunch to today');
  expect(entries('2026-03-29')).toEqual(['lunch 200']);
  await screen.unmount();
});

it('copies one entry to today from its own screen', async () => {
  mockParams.id = log('2026-03-28', 'lunch', 150);
  const screen = await mount(<EditEntry />);
  await screen.press('Copy to today', 2);
  expect(entries('2026-03-29')).toEqual(['lunch 150']);
  expect(entries('2026-03-28')).toEqual(['lunch 150']);
  expect(mockBack).toHaveBeenCalledTimes(1);
  expect(getNotice()?.message).toBe('1 food added to today, Lunch');
  await screen.unmount();
});
