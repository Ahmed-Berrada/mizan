import { UPPER_LOWER, type MizanEvent } from '@mizan/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import Train from '@/app/(tabs)/train';
import Exercise from '@/app/exercise/[id]';
import { createTestRoot } from '@/lib/testing';

const mockEvents: MizanEvent[] = [];
jest.mock('@/lib/localdb', () => ({
  addEvent: async (e: MizanEvent) => void mockEvents.push(e),
  eventsOfType: async (types: string[]) => mockEvents.filter((e) => types.includes(e.type)),
}));
jest.mock('@/lib/settings', () => ({ loadAppearance: () => 'dark' }));
jest.mock('expo-secure-store', () => ({ getItem: () => null, setItem: () => undefined, setItemAsync: async () => undefined }));
jest.mock('@/lib/health/sync', () => ({ exportToHealth: async () => undefined }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'new-id' }));
jest.mock('expo-image', () => ({ Image: 'Image' }));
jest.mock('@/lib/useToday', () => ({ useToday: () => '2026-03-29' }));
const mockParams: { id?: string } = {};
jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
  useLocalSearchParams: () => mockParams,
  useFocusEffect: () => undefined,
  Stack: { Screen: () => null },
}));

const BENCH = 'Barbell_Bench_Press_-_Medium_Grip';
/** In the library, with no figure. */
const PLAIN = '3_4_Sit-Up';
const at = (minute: number) => new Date(Date.UTC(2026, 2, 28, 9, minute)).toISOString();
const programme = (): MizanEvent[] => UPPER_LOWER.map((s, i) => ({ id: `r${i}`, occurredAt: at(i), type: 'routine', payload: { routineId: `routine-${i}`, ...s } }));
const done = (exerciseId: string): MizanEvent => ({ id: 's', occurredAt: at(30), type: 'workout_set', payload: { setId: 's', workoutId: 'w', exerciseId, weightKg: 60, reps: 8, rir: null, warmup: false } });

const mounted: { unmount: () => void }[] = [];
async function mount(Shown: () => React.ReactNode) {
  const root = createTestRoot();
  mounted.push(root);
  await act(async () => {
    root.render(
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } })}>
          <Shown />
        </QueryClientProvider>
      </SafeAreaProvider>,
    );
  });
  await act(async () => new Promise<void>((r) => setTimeout(r, 20)));
  const nodes = () => root.container.queryAll(() => true);
  /** Where a label or a line of text first comes on the page; -1 when it isn't there. */
  const where = (text: string) => nodes().findIndex((n) => n.props.accessibilityLabel === text || n.props.children === text);
  const buttons = (label: RegExp) => [...new Set(nodes().flatMap((n) => (typeof n.props.accessibilityLabel === 'string' && label.test(n.props.accessibilityLabel) ? [n.props.accessibilityLabel] : [])))];
  return { where, buttons };
}

beforeEach(() => {
  mockEvents.length = 0;
});
afterEach(async () => {
  await act(async () => mounted.splice(0).forEach((r) => r.unmount()));
});

describe('the training screen', () => {
  it('shows each routine with its own start button, the next one first', async () => {
    mockEvents.push(...programme());
    const s = await mount(Train);
    expect(s.buttons(/^Start /)).toEqual(['Start Upper A', 'Start Lower A', 'Start Upper B', 'Start Lower B']);
    // A card ends with its button: the name of the next routine comes after it.
    expect(s.where('Start Upper A')).toBeLessThan(s.where('Edit Lower A'));
    expect(s.where('Edit Upper A')).toBeLessThan(s.where('Start Upper A'));
  });

  it('has nothing to start without a routine, and offers the programme', async () => {
    const s = await mount(Train);
    expect(s.buttons(/^Start /)).toEqual([]);
    expect(s.where('Add the upper/lower programme')).toBeGreaterThan(-1);
    expect(s.where('Recent')).toBe(-1);
  });

  it.each([BENCH, PLAIN])('lists a past session of %s, with or without a figure', async (exercise) => {
    mockEvents.push(done(exercise));
    const s = await mount(Train);
    expect(s.where('Recent')).toBeGreaterThan(-1);
    expect(s.where('Workout in progress')).toBeGreaterThan(-1);
  });
});

describe('the exercise page', () => {
  it('goes from the figure to the muscles, the tabs, the curve, then the records', async () => {
    mockParams.id = BENCH;
    mockEvents.push(done(BENCH));
    const s = await mount(Exercise);
    const order = ['Barbell Bench Press - Medium Grip, animated', 'Muscles', 'Progress', '3 mo', 'Records'].map(s.where);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order[0]).toBeGreaterThan(-1);
    expect(s.where('Chest')).toBeLessThan(s.where('History'));
  });

  it('names the muscles of an exercise without a figure, before anything was done', async () => {
    mockParams.id = PLAIN;
    const s = await mount(Exercise);
    expect(s.where('Muscles')).toBeGreaterThan(-1);
    expect(s.where('Muscles')).toBeLessThan(s.where('How to'));
    expect(s.where('Records')).toBe(-1);
    expect(s.buttons(/animated/)).toEqual([]);
  });
});
