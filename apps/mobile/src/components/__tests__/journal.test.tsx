import { localDate, mealForTime, type LoggedFood, type MizanEvent } from '@mizan/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type ReactElement } from 'react';

import Today from '@/app/(tabs)/index';
import AddFood from '@/app/add';
import { clearNotice } from '@/lib/notify';
import { createTestRoot } from '@/lib/testing';

const mockEvents: MizanEvent[] = [];
jest.mock('@/lib/localdb', () => ({
  addEvent: async (e: MizanEvent) => void mockEvents.push(e),
  eventsOfType: async (types: string[]) => mockEvents.filter((e) => types.includes(e.type)),
  getSetting: async () => null,
}));
jest.mock('@/lib/settings', () => ({ loadAppearance: () => 'dark' }));
jest.mock('@/lib/health/sync', () => ({ exportToHealth: async () => undefined }));
jest.mock('expo-crypto', () => ({ randomUUID: () => jest.requireActual<{ randomUUID: () => string }>('node:crypto').randomUUID() }));
jest.mock('@/lib/useToday', () => ({ useToday: () => '2026-03-29' }));
jest.mock('@/lib/connection', () => ({ useApi: () => ({ search: async () => ({ products: [] }) }), useConnection: () => ({ server: 'ready' }) }));
jest.mock('@/components/Paired', () => ({ Paired: ({ children }: { children: ReactElement }) => children }));
jest.mock('react-native-safe-area-context', () => ({ ...jest.requireActual<object>('react-native-safe-area-context'), useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
const mockPush = jest.fn();
const mockBack = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  router: { push: (to: unknown) => mockPush(to), back: () => mockBack(), replace: jest.fn(), canGoBack: () => true },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => mockParams,
  useFocusEffect: () => undefined,
}));

const food = (name: string, protein = 10): LoggedFood => ({ code: null, name, brand: 'Test Farm', per100g: { kcal: 100, protein, carbs: 20, fat: 5, fiber: null, sugars: null, satFat: null, salt: null }, nova: null, score: null });
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const push = (type: string, payload: object) => void mockEvents.push({ id: uuid(), occurredAt: `2026-03-01T10:00:${String(n % 60).padStart(2, '0')}.000Z`, type, payload } as MizanEvent);
const eat = (name: string, grams: number, date = '2026-03-29', meal = 'lunch', protein?: number) => push('food_entry', { entryId: uuid(), date, meal, grams, food: food(name, protein) });
const goal = (kcal: number, protein = 160) => push('targets', { kcal, protein, carbs: 270, fat: 78 });

const settle = () => act(async () => new Promise((r) => setTimeout(r, 30)));
const touch = { nativeEvent: {}, persist: () => undefined, stopPropagation: () => undefined, currentTarget: 1, target: 1 };

async function mount(screen: ReactElement) {
  const root = createTestRoot();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await act(async () => root.render(<QueryClientProvider client={client}>{screen}</QueryClientProvider>));
  await settle();
  await settle();
  const buttons = (label: string | RegExp) => root.container.queryAll((x) => typeof x.props.onClick === 'function' && (typeof label === 'string' ? x.props.accessibilityLabel === label : label.test(String(x.props.accessibilityLabel))));
  const press = async (label: string | RegExp) => {
    const [node] = buttons(label);
    if (!node) throw new Error(`no button "${label}"`);
    await act(async () => (node.props.onClick as (e: unknown) => void)(touch));
    await settle();
  };
  const text = () => root.container.queryAll((x) => x.props.children !== undefined).map((x) => [x.props.children].flat().filter((c) => typeof c === 'string' || typeof c === 'number').join('')).join('\n');
  const spoken = () => root.container.queryAll((x) => typeof x.props.accessibilityLabel === 'string').map((x) => String(x.props.accessibilityLabel));
  return { press, text, spoken, has: (label: string | RegExp) => buttons(label).length > 0, unmount: () => act(async () => root.unmount()) };
}

const nextAdd = { breakfast: 'Add breakfast', lunch: 'Add lunch', dinner: 'Add dinner', snack: 'Add a snack' };
const names = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snacks' };

beforeEach(() => {
  mockEvents.length = 0;
  mockParams = { meal: 'lunch', date: '2026-03-29' };
  mockPush.mockClear();
  mockBack.mockClear();
});
afterEach(clearNotice);

describe('the day', () => {
  it('says what is left of the target', async () => {
    goal(2420);
    eat('Rice', 1240);
    const screen = await mount(<Today />);
    expect(screen.spoken()).toContain('1180 kilocalories left, 1,240 of 2,420');
    expect(screen.text()).toContain('kcal left');
    expect(screen.text()).not.toContain('too many');
    await screen.unmount();
  });

  it('writes in words what is above the target, for calories and for a macro', async () => {
    goal(1000, 100);
    eat('Rice', 1120, '2026-03-29', 'lunch', 10);
    const screen = await mount(<Today />);
    expect(screen.spoken()).toContain('120 kilocalories over, 1,120 of 1,000');
    expect(screen.text()).toContain('kcal too many');
    expect(screen.text()).toContain('12 g too many');
    await screen.unmount();
  });

  it('exactly on the target, nothing is too much', async () => {
    goal(1000, 100);
    eat('Rice', 1000);
    const screen = await mount(<Today />);
    expect(screen.spoken()).toContain('0 kilocalories left, 1,000 of 1,000');
    expect(screen.text()).not.toContain('too many');
    await screen.unmount();
  });

  it('with no target, shows what was eaten and the way to set a goal', async () => {
    eat('Rice', 300);
    const screen = await mount(<Today />);
    expect(screen.spoken()).toContain('300 kilocalories eaten');
    expect(screen.text()).not.toContain('kcal left');
    // The goal is then the one filled button: no meal is marked.
    expect(screen.has(nextAdd[mealForTime(new Date())])).toBe(false);
    await screen.press('Set my goal');
    expect(mockPush).toHaveBeenCalledWith('/profile');
    await screen.unmount();
  });

  it('with nothing logged, keeps the four meals, each with its way in', async () => {
    goal(2420);
    const screen = await mount(<Today />);
    const next = mealForTime(new Date());
    for (const meal of ['breakfast', 'lunch', 'dinner', 'snack'] as const) {
      await screen.press(meal === next ? nextAdd[meal] : `Add food to ${names[meal]}`);
      expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/add', params: { meal, date: '2026-03-29' } });
    }
    expect(screen.has('Set my goal')).toBe(false);
    await screen.unmount();
  });

  it('on a past day, adds to that day', async () => {
    goal(2420);
    const screen = await mount(<Today />);
    await screen.press(/^Saturday/);
    await screen.press('Add food to Lunch');
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/add', params: { meal: 'lunch', date: '2026-03-28' } });
    await screen.press('Today');
    expect(screen.has(/^Saturday/)).toBe(true);
    expect(screen.has('Today')).toBe(false);
    await screen.unmount();
  });

  it('still lets the status of the day be set', async () => {
    eat('Rice', 300);
    const screen = await mount(<Today />);
    await screen.press('I logged everything');
    expect(mockEvents.at(-1)).toMatchObject({ type: 'day_status', payload: { date: '2026-03-29', status: 'complete' } });
    await screen.unmount();
  });
});

describe('adding food', () => {
  const favourite = (name: string) => push('favourite', { food: food(name), grams: 100, on: true });

  it('adds with one press, turns the mark into "added" and counts the total', async () => {
    eat('Rice', 200, '2026-03-28');
    const screen = await mount(<AddFood />);
    expect(screen.text()).toContain('Nothing added yet');
    await screen.press('Add Rice');
    expect(screen.has('Rice, added, 200 g')).toBe(true);
    expect(screen.text()).toContain('1 food added');
    expect(screen.text()).toContain('200 kcal');
    await screen.press('Rice, added, 200 g');
    expect(mockEvents.filter((e) => e.type === 'food_entry')).toHaveLength(2);
    await screen.unmount();
  });

  it('shows recent foods first, then only favourites or recipes on their tab', async () => {
    eat('Rice', 200, '2026-03-28');
    favourite('Skyr');
    push('recipe', { recipeId: uuid(), name: 'Wok', servings: 1, cookedWeightG: null, ingredients: [{ food: food('Rice'), grams: 100 }] });
    const screen = await mount(<AddFood />);
    expect([screen.has('Add Rice'), screen.has('Add Skyr'), screen.has('Add Wok')]).toEqual([true, true, false]);
    await screen.press('Favourites');
    expect([screen.has('Add Rice'), screen.has('Add Skyr'), screen.has('Add Wok')]).toEqual([false, true, false]);
    await screen.press('Recipes');
    expect([screen.has('Add Rice'), screen.has('Add Skyr'), screen.has('Add Wok')]).toEqual([false, false, true]);
    await screen.unmount();
  });

  it('says so when a list is empty, and still offers a new recipe', async () => {
    const screen = await mount(<AddFood />);
    expect(screen.text()).toContain('The ones you eat will wait for you here.');
    await screen.press('Favourites');
    expect(screen.text()).toContain('No favourite yet');
    await screen.press('Recipes');
    expect(screen.text()).toContain('+ New recipe');
    await screen.unmount();
  });

  it('has scanning, dictating and the way out', async () => {
    const screen = await mount(<AddFood />);
    await screen.press('Scan a barcode for Lunch');
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/meal-scan', params: { meal: 'lunch', date: '2026-03-29' } });
    await screen.press('Dictate Lunch');
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/voice', params: { meal: 'lunch', date: '2026-03-29' } });
    await screen.press('Back');
    await screen.press('Done');
    expect(mockBack).toHaveBeenCalledTimes(2);
    await screen.unmount();
  });

  it('adds to the day asked for', async () => {
    mockParams = { meal: 'dinner', date: '2026-03-20' };
    eat('Rice', 200, localDate(new Date('2026-03-19T12:00:00')));
    const screen = await mount(<AddFood />);
    await screen.press('Add Rice');
    expect(mockEvents.at(-1)).toMatchObject({ payload: { date: '2026-03-20', meal: 'dinner' } });
    await screen.unmount();
  });
});
