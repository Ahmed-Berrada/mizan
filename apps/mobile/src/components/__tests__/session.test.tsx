import { UPPER_LOWER, type MizanEvent } from '@mizan/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import Train from '@/app/(tabs)/train';
import Workout from '@/app/workout/[id]';
import { createTestRoot } from '@/lib/testing';

/** The live session, screen and store together: one test per thing that went wrong once. */
const mockEvents: MizanEvent[] = [];
const mockStore = new Map<string, string>();
jest.mock('@/lib/localdb', () => ({
  addEvent: async (e: MizanEvent) => void mockEvents.push(e),
  eventsOfType: async (types: string[]) => mockEvents.filter((e) => types.includes(e.type)),
}));
jest.mock('@/lib/settings', () => ({ loadAppearance: () => 'dark' }));
jest.mock('@/lib/health/sync', () => ({ exportToHealth: async () => undefined }));
jest.mock('expo-secure-store', () => ({ getItem: (k: string) => mockStore.get(k) ?? null, setItem: (k: string, v: string) => void mockStore.set(k, v) }));
jest.mock('expo-crypto', () => ({ randomUUID: () => jest.requireActual<{ randomUUID: () => string }>('node:crypto').randomUUID() }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('@/lib/useToday', () => ({ useToday: () => '2026-03-29' }));
const mockParams: { id?: string; routineId?: string } = {};
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => mockParams,
  useFocusEffect: () => undefined,
  Stack: { Screen: () => null },
}));

const BENCH = 'Barbell Bench Press - Medium Grip';
const KG = (n: number | string) => `Kilos, set ${n}, ${BENCH}`;
const uuid = () => jest.requireActual<{ randomUUID: () => string }>('node:crypto').randomUUID();
const at = (minute: number) => new Date(Date.UTC(2026, 2, 29, 9, minute)).toISOString();
let now = Date.now();
/** Sets are stamped with the real clock: this one only runs ahead of it, past the double-tap guards. */
const wait = () => (now += 2000);

const mounted: { unmount: () => void }[] = [];
const close = () => act(async () => mounted.splice(0).forEach((r) => r.unmount()));

async function mount(screen: 'workout' | 'train', inset = 0) {
  const root = createTestRoot();
  mounted.push(root);
  const Shown = screen === 'train' ? Train : Workout;
  await act(async () => {
    root.render(
      <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 0, left: 0, right: 0, bottom: inset } }}>
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } })}>
          <Shown />
        </QueryClientProvider>
      </SafeAreaProvider>,
    );
  });
  await settle();
  const all = (label: string | RegExp) => root.container.queryAll((n) => {
    const l = n.props.accessibilityLabel;
    return typeof l === 'string' && (typeof label === 'string' ? l === label : label.test(l));
  });
  const one = (label: string | RegExp) => {
    const found = all(label).at(-1);
    if (!found) throw new Error(`nothing labelled ${label}`);
    return found;
  };
  return {
    root,
    all,
    value: (label: string) => one(label).props.value,
    type: async (label: string, text: string) => act(async () => (one(label).props.onChangeText as (t: string) => void)(text)),
    press: async (label: string | RegExp, later = true) => {
      if (later) wait();
      const node = one(label);
      await act(async () => ((node.props.onClick ?? node.props.onPress) as (e: object) => void)({ persist: () => undefined }));
      await settle();
    },
  };
}
const settle = () => act(async () => new Promise<void>((r) => setTimeout(r, 20)));
const logged = () => mockEvents.flatMap((e) => (e.type === 'workout_set' ? [e.payload] : []));
const routineIds = UPPER_LOWER.map(uuid);
const programme = (): MizanEvent[] => UPPER_LOWER.map((s, i) => ({ id: uuid(), occurredAt: at(i), type: 'routine', payload: { routineId: routineIds[i]!, ...s } }));
/** A workout of Upper A, its id in the screen's address. */
function open() {
  mockParams.id = uuid();
  mockParams.routineId = routineIds[0];
  return mockParams.id;
}

beforeEach(() => {
  mockEvents.length = 0;
  mockEvents.push(...programme());
  mockStore.clear();
  jest.spyOn(Date, 'now').mockImplementation(() => now);
});
afterEach(async () => {
  await close();
  jest.restoreAllMocks();
});

it('does not fill the working set with the warm-up values', async () => {
  open();
  const s = await mount('workout');
  await s.press(`Options of set 1, ${BENCH}`);
  await s.press('Warm-up');
  await s.type(KG('W'), '40');
  await s.press(`Log warm-up, ${BENCH}`);
  expect(s.value(KG(1))).toBe('');
  expect(logged().map((x) => [x.weightKg, x.warmup])).toEqual([[40, true]]);
});

it('ignores the second tap of a double tap', async () => {
  open();
  const s = await mount('workout');
  await s.type(KG(1), '60');
  await s.press(`Log set 1, ${BENCH}`);
  now += 100;
  await s.press(`Log set 2, ${BENCH}`, false);
  expect(logged()).toHaveLength(1);
});

it('brings the drop set back when its last step is unticked', async () => {
  open();
  const s = await mount('workout');
  await s.type(KG(1), '100');
  await s.press(`Options of set 1, ${BENCH}`);
  await s.press('Drop set');
  await s.press(`Log set 1, ${BENCH}`);
  await s.press(`Log drop step, ${BENCH}`);
  await s.press(`Log drop step, ${BENCH}`);
  expect(s.all(`Log drop step, ${BENCH}`)).toHaveLength(0);
  await s.press(`Untick set ↓, ${BENCH}`);
  expect(s.value(KG('↓'))).toBe('65');
  await s.press(`Log drop step, ${BENCH}`);
  expect(logged().at(-1)).toMatchObject({ weightKg: 65, dropOf: logged()[0]?.setId });
});

it('asks again after the app closed on the question, and the order goes on', async () => {
  const id = open();
  const s = await mount('workout');
  await s.press(`Options for ${BENCH}`);
  await s.press(/^Rest of Barbell Bench Press - Medium Grip/);
  await s.press('3:00');
  await s.type(KG(1), '60');
  await s.press(`Log set 1, ${BENCH}`);
  await s.press('Finish workout');
  await close();

  const train = await mount('train');
  expect(train.all('Keep your last session?')).not.toHaveLength(0);
  await close();

  const again = await mount('workout');
  await again.press('Add as a new session');
  expect(mockStore.get('mizan.ask')).toBe('null');
  const finishes = mockEvents.flatMap((e) => (e.type === 'workout_finish' && e.payload.workoutId === id ? [e.payload.routineId] : []));
  expect(finishes.at(-1)).toBe(routineIds[0]);
  const after = await mount('train');
  expect(after.all('Start Lower A')).not.toHaveLength(0);
});

it('offers the programme beside my own sessions, once', async () => {
  mockEvents.length = 0;
  mockEvents.push({ id: uuid(), occurredAt: at(0), type: 'routine', payload: { routineId: uuid(), name: 'Mine', exercises: [{ exerciseId: 'Pushups', sets: 3, repMin: 6, repMax: 12 }] } });
  const s = await mount('train');
  await s.press('Add the upper/lower programme');
  await settle();
  expect(mockEvents.filter((e) => e.type === 'routine')).toHaveLength(5);
  expect(s.all('Add the upper/lower programme')).toHaveLength(0);
});

it('keeps the rest bar above the home indicator', async () => {
  open();
  const s = await mount('workout', 34);
  await s.type(KG(1), '60');
  await s.press(`Log set 1, ${BENCH}`);
  expect(s.root.container.queryAll((n) => JSON.stringify(n.props.style ?? null).includes('"paddingBottom":34'))).not.toHaveLength(0);
});

it('shows a finished workout without rows to tick, and adds a forgotten set on purpose', async () => {
  const id = open();
  mockEvents.push(
    { id: uuid(), occurredAt: at(10), type: 'workout_set', payload: { workoutId: id, setId: uuid(), exerciseId: 'Barbell_Bench_Press_-_Medium_Grip', weightKg: 60, reps: 8, rir: null, warmup: false } },
    { id: uuid(), occurredAt: at(20), type: 'workout_finish', payload: { workoutId: id, name: 'Upper A', routineId: routineIds[0]! } },
  );
  const running = JSON.stringify({ workoutId: 'other', rest: { endsAt: now + 60_000, seconds: 60 }, drop: null, noDrop: [] });
  mockStore.set('mizan.live', running);
  const s = await mount('workout');
  expect(s.all(/^(Log |Add set)/)).toHaveLength(0);
  await s.press(`Add a forgotten set, ${BENCH}`);
  await s.press(`Log set 2, ${BENCH}`);
  expect(logged()).toHaveLength(2);
  expect(mockEvents.at(-1)!.occurredAt.slice(0, 16)).toBe(at(10).slice(0, 16));
  expect(mockStore.get('mizan.live')).toBe(running);
});

it('ticks every set of an exercise at once, in order, with one rest', async () => {
  open();
  const s = await mount('workout');
  await s.type(KG(1), '60');
  await s.type(KG(3), '65');
  await s.press(`Tick every set of ${BENCH}`);
  expect(logged().map((x) => x.weightKg)).toEqual([60, 60, 65, 65]);
  expect(new Set(mockEvents.filter((e) => e.type === 'workout_set').map((e) => e.occurredAt)).size).toBe(4);
  expect(s.all('Skip rest')).not.toHaveLength(0);
});

it('keeps what was typed above a set ticked out of order', async () => {
  open();
  const s = await mount('workout');
  await s.type(KG(1), '60');
  await s.type(KG(2), '70');
  await s.press(`Log set 2, ${BENCH}`);
  expect(logged().map((x) => x.weightKg)).toEqual([70]);
  expect(s.value(KG(1))).toBe('70');
  expect(s.value(KG(2))).toBe('60');
});

it('takes back any set, and removes one from the plan', async () => {
  open();
  const s = await mount('workout');
  await s.type(KG(1), '60');
  await s.press(`Log set 1, ${BENCH}`);
  await s.type(KG(2), '62.5');
  await s.press(`Log set 2, ${BENCH}`);
  await s.press(`Untick set 1, ${BENCH}`);
  expect(s.value(KG(1))).toBe('62.5');
  expect(s.value(KG(2))).toBe('60');
  await s.press(`Options of set 4, ${BENCH}`);
  await s.press(`Remove set 4, ${BENCH}`);
  expect(s.all(`Log set 4, ${BENCH}`)).toHaveLength(0);
});

it('removes the planned set I chose, and keeps what I typed in the others', async () => {
  open();
  const s = await mount('workout');
  await s.type(KG(2), '60');
  await s.type(KG(3), '70');
  await s.press(`Options of set 2, ${BENCH}`);
  await s.press(`Remove set 2, ${BENCH}`);
  expect(s.value(KG(2))).toBe('70');
});

it('stores the effort as reps in reserve', async () => {
  open();
  const s = await mount('workout');
  await s.type(KG(1), '60');
  await s.press(`Log set 1, ${BENCH}`);
  await s.press(`Effort of set 1, ${BENCH}`);
  await s.press('8.5');
  expect(logged().at(-1)).toMatchObject({ weightKg: 60, rir: 1.5 });
});

it('starts the clock when the session opens, and shows what it adds up to at the end', async () => {
  const id = open();
  const opened = now;
  const s = await mount('workout');
  await s.type(KG(1), '60');
  await s.press(`Log set 1, ${BENCH}`);
  await s.press('Finish workout');
  const finish = mockEvents.flatMap((e) => (e.type === 'workout_finish' && e.payload.workoutId === id ? [e.payload] : []))[0];
  // Never later than the opening: sets here carry the real clock, a few seconds behind the test's.
  expect(Date.parse(finish?.startedAt ?? '')).toBeLessThanOrEqual(opened);
  expect(s.all('Hide the muscles worked')).not.toHaveLength(0);
});

it('folds the rest, the note and the options of an exercise until asked', async () => {
  open();
  const s = await mount('workout');
  expect(s.all(/^(Rest of|Add a note|Move up)/)).toHaveLength(0);
  await s.press(`Options for ${BENCH}`);
  expect(s.all(new RegExp(`^Rest of ${BENCH}`))).not.toHaveLength(0);
  expect(s.all(`Add a note, ${BENCH}`)).not.toHaveLength(0);
  await s.press(`Options for ${BENCH}`);
  expect(s.all(/^(Rest of|Add a note|Move up)/)).toHaveLength(0);
});

it('keeps a written note in sight with the options closed', async () => {
  const id = open();
  mockEvents.push({ id: uuid(), occurredAt: at(10), type: 'exercise_note', payload: { workoutId: id, exerciseId: 'Barbell_Bench_Press_-_Medium_Grip', text: 'elbows in' } });
  const s = await mount('workout');
  expect(s.value(`Note, ${BENCH}`)).toBe('elbows in');
});

it('offers Finish in the header once a set is logged, and counts sets and kilos there', async () => {
  open();
  const s = await mount('workout');
  const shows = (text: string) => s.root.container.queryAll((n) => n.props.children === text).length > 0;
  expect(s.all('Finish workout')).toHaveLength(0);
  expect(shows('0 sets of 20')).toBe(true);
  await s.type(KG(1), '60');
  await s.type(`Reps, set 1, ${BENCH}`, '8');
  await s.press(`Log set 1, ${BENCH}`);
  expect(shows('1 set of 20')).toBe(true);
  expect(shows('480 kg')).toBe(true);
  expect(s.all('Finish workout')).not.toHaveLength(0);
});

it('shortens, lengthens and skips the rest from its bar', async () => {
  open();
  const s = await mount('workout');
  await s.type(KG(1), '60');
  await s.press(`Log set 1, ${BENCH}`);
  const ends = () => (JSON.parse(mockStore.get('mizan.live') ?? '{}') as { rest: { endsAt: number } | null }).rest?.endsAt;
  const first = ends()!;
  await s.press('15 seconds more rest', false);
  expect(ends()).toBe(first + 15_000);
  await s.press('15 seconds less rest', false);
  expect(ends()).toBe(first);
  await s.press('Skip rest', false);
  expect(ends()).toBeUndefined();
  expect(s.all('Skip rest')).toHaveLength(0);
});

it('keeps the muscles worked one tap away during a session', async () => {
  open();
  const s = await mount('workout');
  await s.press('Show the muscles worked');
  expect(s.all('Hide the muscles worked')).not.toHaveLength(0);
});
