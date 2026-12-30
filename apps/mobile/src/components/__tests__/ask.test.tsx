import { localDate, type MizanEvent } from '@mizan/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, type ReactElement } from 'react';

import Ask from '@/app/ask';
import { createTestRoot } from '@/lib/testing';

let mockEvents: MizanEvent[] = [];
jest.mock('@/lib/localdb', () => ({ eventsOfType: async (types: string[]) => mockEvents.filter((e) => types.includes(e.type)) }));
jest.mock('@/lib/settings', () => ({ loadAppearance: () => 'dark' }));
jest.mock('@/lib/health/sync', () => ({ exportToHealth: async () => undefined }));
const NEW_ID = '11111111-1111-4111-8111-111111111111';
jest.mock('expo-crypto', () => ({ randomUUID: () => '11111111-1111-4111-8111-111111111111' }));
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual<object>('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/components/Paired', () => ({ Paired: ({ children }: { children: ReactElement }) => children }));

const mockAnswer = jest.fn();
let mockServer: 'locked' | 'ready' = 'ready';
jest.mock('@/lib/connection', () => ({ useApi: () => ({ answerQuestion: mockAnswer }), useConnection: () => ({ server: mockServer, pending: 0 }) }));
const mockNotify = jest.fn();
jest.mock('@/lib/notify', () => ({ ...jest.requireActual<object>('@/lib/notify'), notify: (text: string) => mockNotify(text) }));

let mockParams: Record<string, string> = {};
let mockUnder = true;
const mockGo = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: () => mockGo('back'), canGoBack: () => mockUnder, replace: (to: unknown) => mockGo(to) },
  useLocalSearchParams: () => mockParams,
  useFocusEffect: () => undefined,
  Redirect: ({ href }: { href: string }) => {
    mockGo(href);
    return null;
  },
}));

const settle = () => act(async () => new Promise((r) => setTimeout(r, 20)));
const touch = { nativeEvent: {}, persist: () => undefined, stopPropagation: () => undefined, currentTarget: 1, target: 1 };
const today = localDate(new Date());

async function open(question: string, date = today) {
  mockParams = { question, date };
  const root = createTestRoot();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await act(async () => root.render(<QueryClientProvider client={client}><Ask /></QueryClientProvider>));
  await settle();
  return {
    texts: root.container.queryAll((n) => typeof n.props.children === 'string').map((n) => n.props.children as string),
    press: async (label: string) => {
      const [node] = root.container.queryAll((n) => n.props.accessibilityLabel === label && typeof n.props.onClick === 'function');
      await act(async () => (node!.props.onClick as (e: unknown) => void)(touch));
      await settle();
    },
    unmount: () => act(async () => root.unmount()),
  };
}

beforeEach(() => {
  mockEvents = [];
  mockUnder = true;
  mockServer = 'ready';
  mockGo.mockClear();
  mockNotify.mockClear();
  mockAnswer.mockReset().mockResolvedValue({ ok: true });
});

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const event = (type: string, payload: object, at = new Date()) => ({ id: id(9), occurredAt: at.toISOString(), type, payload }) as unknown as MizanEvent;
const exercises = [{ exerciseId: 'Squat', sets: 3, repMin: 8, repMax: 10 }];
const routine = event('routine', { routineId: id(1), name: 'Legs', exercises });

it('"Add foods" opens the add screen of that meal and that day', async () => {
  const page = await open('dinner', '2026-03-28');
  expect(page.texts).toEqual(expect.arrayContaining(['What did you have for dinner?', 'For 28 Mar', 'Add foods', 'Nothing']));
  await page.press('Add foods');
  expect(mockGo).toHaveBeenCalledWith({ pathname: '/add', params: { meal: 'dinner', date: '2026-03-28' } });
  expect(mockAnswer).toHaveBeenCalledWith('dinner', '2026-03-28');
  await page.unmount();
});

it.each([
  ['lunch', 'Nothing', 'Nothing added.'],
  ['training', 'Not today', 'No session today.'],
])('the other answer to %s goes back to what was on screen', async (question, button, said) => {
  const page = await open(question);
  await page.press(button);
  expect(mockGo).toHaveBeenCalledWith('back');
  expect(mockNotify).toHaveBeenCalledWith(said);
  expect(mockAnswer).toHaveBeenCalledWith(question, today);
  await page.unmount();
});

it('works while the server is locked, says so, and goes to Today when nothing was open', async () => {
  mockServer = 'locked';
  mockUnder = false;
  mockAnswer.mockRejectedValue(new Error('locked'));
  const page = await open('lunch');
  expect(page.texts).toContain('Server locked');
  await page.press('Nothing');
  expect(mockGo).toHaveBeenCalledWith('/');
  await page.unmount();
});

it('"Start" opens the next session of the programme', async () => {
  mockEvents = [routine];
  const page = await open('training');
  await page.press('Start');
  expect(mockGo).toHaveBeenCalledWith({ pathname: '/workout/[id]', params: { id: NEW_ID, routineId: id(1) } });
  await page.unmount();
});

it('"Start" goes back to a session begun today, not to one left yesterday', async () => {
  const plan = (at?: Date) => event('workout_plan', { workoutId: id(2), routineId: id(1), exercises }, at);
  mockEvents = [routine, plan()];
  let page = await open('training');
  await page.press('Start');
  expect(mockGo).toHaveBeenLastCalledWith({ pathname: '/workout/[id]', params: { id: id(2), routineId: id(1) } });
  await page.unmount();

  const lateYesterday = new Date();
  lateYesterday.setHours(0, 0, 0, -1);
  mockEvents = [routine, plan(lateYesterday)];
  page = await open('training');
  await page.press('Start');
  expect(mockGo).toHaveBeenLastCalledWith({ pathname: '/workout/[id]', params: { id: NEW_ID, routineId: id(1) } });
  await page.unmount();
});

it('"Start" without a programme leaves the choice to Train', async () => {
  const page = await open('training');
  await page.press('Start');
  expect(mockGo).toHaveBeenCalledWith('/train');
  await page.unmount();
});

it('an address that asks nothing goes to Today', async () => {
  const page = await open('snack');
  expect(mockGo).toHaveBeenCalledWith('/');
  await page.unmount();
});
