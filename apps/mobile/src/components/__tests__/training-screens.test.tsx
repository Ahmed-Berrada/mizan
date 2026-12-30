import { UPPER_LOWER, type MizanEvent } from '@mizan/core';
import { instructionsFor } from '@mizan/core/instructions';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { router } from 'expo-router';
import { act } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import Train from '@/app/(tabs)/train';
import Exercise from '@/app/exercise/[id]';
import { aboutMinutes } from '@/components/exercise/measures';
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

type Node = { props: Record<string, unknown>; queryAll: (match: (n: Node) => boolean) => Node[] };
const newClient = () => new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
const mounted: { unmount: () => void }[] = [];
async function mount(Shown: () => React.ReactNode, client = newClient()) {
  const root = createTestRoot();
  mounted.push(root);
  await act(async () => {
    root.render(
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
        <QueryClientProvider client={client}>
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
  const node = (label: string): Node => {
    const found = (root.container.queryAll((n) => n.props.accessibilityLabel === label) as Node[]).at(0);
    if (!found) throw new Error(`nothing labelled ${label}`);
    return found;
  };
  const press = async (label: string) => {
    const n = node(label);
    await act(async () => ((n.props.onClick ?? n.props.onPress) as (e: object) => void)({ persist: () => undefined }));
  };
  return { where, buttons, node, press };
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
    // Edit sits under its own card, before the next one.
    expect(s.where('Start Upper A')).toBeLessThan(s.where('Edit Upper A'));
    expect(s.where('Edit Upper A')).toBeLessThan(s.where('Start Lower A'));
  });

  it('starts a session from anywhere on its card, and keeps Edit outside of it', async () => {
    mockEvents.push(...programme());
    const s = await mount(Train);
    const card = s.node('Start Lower A');
    // Everything written on the card is part of it, and nothing else in it can be pressed.
    expect(card.queryAll((n) => n.props.children === 'Lower A').length).toBeGreaterThan(0);
    expect(card.queryAll((n) => n !== card && typeof n.props.accessibilityLabel === 'string' && /^(Edit|Start) /.test(n.props.accessibilityLabel))).toEqual([]);
    await s.press('Start Lower A');
    expect(router.push).toHaveBeenLastCalledWith({ pathname: '/workout/[id]', params: { id: 'new-id', routineId: 'routine-1' } });
    await s.press('Edit Lower A');
    expect(router.push).toHaveBeenLastCalledWith({ pathname: '/routine/[id]', params: { id: 'routine-1' } });
  });

  it('draws “Start” on the next session only, with the length of each one', async () => {
    mockEvents.push(...programme());
    const s = await mount(Train);
    const starts = (name: string) => s.node(name).queryAll((n) => n.props.children === 'Start').length;
    expect(starts('Start Upper A')).toBeGreaterThan(0);
    expect(starts('Start Lower A')).toBe(0);
    expect(s.node('Start Upper A').queryAll((n) => typeof n.props.children === 'string' && /^\d+ exercises, about /.test(n.props.children)).length).toBeGreaterThan(0);
  });

  it('shows a session whose only exercise has no figure', async () => {
    mockEvents.push({ id: 'r', occurredAt: at(0), type: 'routine', payload: { routineId: 'mine', name: 'Mine', exercises: [{ exerciseId: PLAIN, sets: 1, repMin: 6, repMax: 12, restSeconds: 0 }] } });
    const s = await mount(Train);
    expect(s.where('1 exercise, about 5 min')).toBeGreaterThan(-1);
  });

  it('estimates from the sets and the rests, never under five minutes', () => {
    expect(aboutMinutes([])).toBe(5);
    expect(aboutMinutes([{ sets: 4 }, { sets: 4 }])).toBe(20);
    expect(aboutMinutes([{ sets: 10, restSeconds: 0 }])).toBe(10);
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
  it('goes from the name to the figure, how to do it, the muscles, the best set, the curve and the records', async () => {
    mockParams.id = BENCH;
    mockEvents.push(done(BENCH));
    const s = await mount(Exercise);
    const order = ['Barbell Bench Press - Medium Grip', 'Barbell Bench Press - Medium Grip, animated', 'How to', 'Muscles', 'Best set', '60 kg × 8', 'Progress', '3 mo', 'Records'].map(s.where);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order[0]).toBeGreaterThan(-1);
    expect(s.where('Chest')).toBeLessThan(s.where('History'));
  });

  it('has the steps open, numbered, with no tab to choose', async () => {
    mockParams.id = BENCH;
    // The steps as the screen reads them: the test runner can't load them on demand.
    const client = newClient();
    client.setQueryData(['instructions', BENCH, 'en'], { steps: instructionsFor(BENCH, 'en'), original: null });
    const s = await mount(Exercise, client);
    expect(s.where('How to')).toBeLessThan(s.where('Set-up'));
    expect(s.where('Set-up')).toBeLessThan(s.where('Movement'));
    expect(s.where('Movement')).toBeLessThan(s.where('Muscles'));
    expect(s.where(instructionsFor(BENCH, 'en')!.setup[0]!)).toBeGreaterThan(s.where('Set-up'));
  });

  it('takes the reps as the best set at bodyweight', async () => {
    mockParams.id = 'Pushups';
    mockEvents.push({ id: 'p', occurredAt: at(30), type: 'workout_set', payload: { setId: 'p', workoutId: 'w', exerciseId: 'Pushups', weightKg: 0, reps: 15, rir: null, warmup: false } });
    const s = await mount(Exercise);
    expect(s.where('15 reps')).toBeGreaterThan(-1);
  });

  it('names the muscles of an exercise without a figure, before anything was done', async () => {
    mockParams.id = PLAIN;
    const s = await mount(Exercise);
    expect(s.where('Muscles')).toBeGreaterThan(-1);
    // How to do it is open before anything else, with no tab to find.
    expect(s.where('How to')).toBeLessThan(s.where('Muscles'));
    expect(s.where('Best set')).toBe(-1);
    expect(s.where('Records')).toBe(-1);
    expect(s.buttons(/animated/)).toEqual([]);
  });
});
