import { healthScore, mealForTime, type Product } from '@mizan/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import type { ReactElement } from 'react';

import ProductRoute from '@/app/product/[code]';
import Scan from '@/app/(tabs)/scan';
import { HIGH, HIGH_FIBER, scoreReasons } from '@/components/product/reasons';
import { ScanSheet } from '@/components/ScanSheet';
import { ApiError, type ProductResponse } from '@/lib/api';
import { createTestRoot } from '@/lib/testing';

/** The sheet of a scan and the product page, on made-up foods. */

jest.mock('@/lib/localdb', () => ({
  addEvent: async () => undefined,
  eventsOfType: async () => [],
  cacheProduct: async () => undefined,
  cachedProduct: async () => mockCached,
}));
let mockCached: ProductResponse | null = null;
const mockApi = {
  product: jest.fn<Promise<ProductResponse>, [string]>(),
  alternatives: async () => ({ alternatives: [] }),
};
jest.mock('@/lib/connection', () => ({ useApi: () => mockApi, useConnection: () => ({ api: mockApi, server: 'ready', sync: async () => undefined }) }));
let mockCare = false;
jest.mock('@/lib/useCare', () => ({ useCareByCode: () => ({ known: mockCare, isLoading: false }), useWatch: () => ({ unread: [] }) }));
jest.mock('@/lib/health/sync', () => ({ exportToHealth: async () => undefined }));
jest.mock('@/components/Paired', () => ({ Paired: ({ children }: { children: ReactElement }) => children }));
jest.mock('@/lib/settings', () => ({ loadAppearance: () => 'light' }));
const mockRecord = jest.fn(async (_event: unknown) => undefined);
jest.mock('@/lib/record', () => ({ record: (e: unknown) => mockRecord(e) }));
jest.mock('@/components/Notices', () => ({ Notices: () => null }));
jest.mock('@/components/ServerBanner', () => ({ ServerBanner: () => null }));
let mockOnCode: (code: string) => void;
jest.mock('@/components/Scanner', () => ({
  Scanner: ({ onCode }: { onCode: (code: string) => void }) => {
    mockOnCode = onCode;
    return null;
  },
}));
jest.mock('expo-camera', () => ({ useCameraPermissions: () => [{ granted: true }, jest.fn()] }));
jest.mock('expo-haptics', () => ({ impactAsync: async () => undefined, ImpactFeedbackStyle: { Light: 'light' } }));
jest.mock('expo-crypto', () => ({ randomUUID: () => jest.requireActual<{ randomUUID: () => string }>('node:crypto').randomUUID() }));
jest.mock('react-native-safe-area-context', () => ({ ...jest.requireActual<object>('react-native-safe-area-context'), useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
const mockPush = jest.fn();
let mockPath = '/scan';
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    router: { push: (to: unknown) => mockPush(to), back: jest.fn() },
    Stack: { Screen: () => null },
    usePathname: () => mockPath,
    Redirect: ({ href }: { href: unknown }) => {
      useEffect(() => mockPush(href), [href]);
      return null;
    },
    useLocalSearchParams: () => ({ code: '2000000000017' }),
    useFocusEffect: (fn: () => void) => useEffect(fn, [fn]),
  };
});

const CODE = '2000000000017';
const product = (over: Partial<Product> = {}): Product => ({
  code: CODE,
  name: 'Choco muesli',
  brand: 'Test Farm',
  quantity: '500 g',
  servingSize: null,
  servingG: null,
  per100g: { kcal: 446, protein: 8.2, carbs: 62, sugars: 24, fat: 15, satFat: 4, fiber: 7.8, salt: 0.3, fvl: null, alcohol: null, polyols: null },
  nutriscore: { grade: 'd', points: null },
  nova: 4,
  additives: ['e150d', 'e322'],
  category: null,
  categories: [],
  stores: [],
  countries: [],
  qualityErrors: [],
  image: null,
  popularity: 0,
  ...over,
});
const answer = (over: Partial<Product> = {}): ProductResponse => {
  const p = product(over);
  return { product: p, health: healthScore(p) };
};

const settle = () => act(async () => new Promise((r) => setTimeout(r, 30)));

async function mount(screen: ReactElement) {
  const root = createTestRoot();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await act(async () => root.render(<QueryClientProvider client={client}>{screen}</QueryClientProvider>));
  await settle();
  await settle();
  const nodes = (match: (props: Record<string, unknown>) => boolean) => root.container.queryAll((n) => match(n.props));
  const text = () =>
    nodes((p) => ['string', 'number'].includes(typeof p.children) || Array.isArray(p.children))
      .map((n) => ([] as unknown[]).concat(n.props.children).filter((c) => typeof c === 'string' || typeof c === 'number').join(''))
      .join('\n');
  const press = async (label: string) => {
    const [node] = nodes((p) => p.accessibilityLabel === label && typeof p.onClick === 'function');
    if (!node) throw new Error(`no button "${label}" in\n${text()}`);
    await act(async () => (node.props.onClick as (e: unknown) => void)({ nativeEvent: {}, persist: () => undefined, stopPropagation: () => undefined, currentTarget: 1, target: 1 }));
    await settle();
  };
  const again = async (next: ReactElement) => {
    await act(async () => root.render(<QueryClientProvider client={client}>{next}</QueryClientProvider>));
    await settle();
  };
  return { text, press, nodes, again, unmount: () => act(async () => root.unmount()) };
}

type Screen = Awaited<ReturnType<typeof mount>>;
type Handler = (e: unknown) => unknown;

/** A finger on the sheet, from y = 500, moved by `dy` in `ms`. */
async function swipe(screen: Screen, dy: number, { ms = 1000, dx = 0, expectTaken }: { ms?: number; dx?: number; expectTaken?: boolean } = {}) {
  const sheet = () => screen.nodes((p) => p.testID === 'scan-sheet')[0]!.props as Record<string, Handler>;
  const at = (x: number, y: number, timestamp: number) => ({ nativeEvent: { pageX: x, pageY: y, timestamp, touches: [], changedTouches: [] } });
  let taken = false;
  await act(async () => {
    sheet().onStartShouldSetResponderCapture!(at(100, 500, 0));
    taken = sheet().onMoveShouldSetResponderCapture!(at(100 + dx, 500 + dy, ms)) as boolean;
  });
  if (expectTaken !== undefined) expect(taken).toBe(expectTaken);
  if (taken) {
    await act(async () => void sheet().onResponderMove!(at(100 + dx, 500 + dy, ms)));
    await act(async () => void sheet().onResponderRelease!(at(100 + dx, 500 + dy, ms)));
    await settle();
  }
}

const opened = (s: Screen) => s.text().includes('Why this score');
const onClose = jest.fn();
const sheet = () => mount(<ScanSheet code={CODE} onClose={onClose} />);

beforeEach(() => {
  mockCare = false;
  mockCached = null;
  mockPush.mockClear();
  mockRecord.mockClear();
  onClose.mockClear();
  mockApi.product.mockReset();
  mockApi.product.mockResolvedValue(answer());
});

describe('the reasons', () => {
  const reasons = (over: Partial<Product> = {}) => {
    const r = answer(over);
    return scoreReasons(r.product, r.health);
  };

  it('uses the same marks as the score', () => {
    const at = { kcal: 100, protein: 0, carbs: 0, sugars: HIGH.sugars, fat: HIGH.fat, satFat: HIGH.satFat, salt: HIGH.salt, fiber: HIGH_FIBER, fvl: null, alcohol: null, polyols: null };
    const above = { ...at, sugars: 22.6, fat: 17.6, satFat: 5.1, salt: 1.6, fiber: 5.9 };
    expect(healthScore(product({ per100g: at })).highlights).toHaveLength(1);
    expect(reasons({ per100g: at }).lowers.filter((r) => r.gauge)).toEqual([]);
    expect(healthScore(product({ per100g: above })).highlights).toHaveLength(4);
    expect(reasons({ per100g: above }).lowers.filter((r) => r.gauge)).toHaveLength(4);
    expect(reasons({ per100g: above }).raises.map((r) => r.key)).not.toContain('fiber');
  });

  it('puts what lowers and what raises apart, with the points of the score', () => {
    const { lowers, raises, main } = reasons();
    expect(lowers.map((r) => r.word)).toEqual(expect.arrayContaining(['Too sweet', 'Nutri-Score D']));
    expect(lowers.find((r) => r.word === 'Nutri-Score D')?.amount).toBe('−45 points');
    expect(raises.map((r) => r.word)).toEqual(['Lots of fibre']);
    expect(main.map((r) => r.word)[0]).toBe('Too sweet');
    expect(main).toHaveLength(2);
  });

  it('gives the good ones for a good food, and nothing for a food without data', () => {
    const good = reasons({ nutriscore: { grade: 'a', points: null }, nova: 1, additives: [], per100g: { ...product().per100g, sugars: 2 } });
    expect(good.lowers).toEqual([]);
    expect(good.main.map((r) => r.word)).toEqual(['Lots of fibre', 'Nutri-Score A']);
    const none = { kcal: null, protein: null, carbs: null, sugars: null, fat: null, satFat: null, fiber: null, salt: null, fvl: null, alcohol: null, polyols: null };
    expect(reasons({ nutriscore: null, nova: null, additives: [], per100g: none })).toEqual({ lowers: [], raises: [], notes: [], main: [] });
  });

  it('never says that a nutrient lowers a score that lost nothing', () => {
    const walnuts = reasons({ nutriscore: { grade: 'a', points: null }, nova: 1, additives: [], per100g: { ...product().per100g, sugars: 3, fat: 65, satFat: 6.5, fiber: 6.7 } });
    expect(walnuts.lowers).toEqual([]);
    expect(walnuts.main.map((r) => r.word)).toEqual(['Lots of fibre', 'Nutri-Score A']);
    expect(walnuts.notes.map((r) => r.key)).toEqual(['fat', 'satFat']);
  });
});

describe('the sheet', () => {
  it('shows the score, two reasons and the button of the meal, and not the rest', async () => {
    const s = await sheet();
    const health = answer().health;
    const meal = { breakfast: 'Add to breakfast', lunch: 'Add to lunch', dinner: 'Add to dinner', snack: 'Add to snacks' }[mealForTime(new Date())];
    expect(s.text()).toContain('Choco muesli');
    // The figure counts up.
    for (let i = 0; i < 60 && !s.text().includes(String(health.score)); i++) await settle();
    expect(s.text()).toContain(String(health.score));
    expect(s.text()).toContain('Too sweet');
    expect(opened(s)).toBe(false);
    expect(s.text()).not.toContain('Ingredient list unknown');
    await s.press(meal);
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/log/[code]', params: { code: CODE, meal: mealForTime(new Date()) } });
    await s.unmount();
  });

  it('opens on a swipe up, in the order asked', async () => {
    const s = await sheet();
    await swipe(s, -200, { expectTaken: true });
    expect(opened(s)).toBe(true);
    const t = s.text();
    const at = ['Why this score', 'Additives\n', 'Ingredient list unknown', 'Ultra-processed food', 'Per 100 g', 'Better alternatives', 'Reliable data', 'Fix data from the label', 'Open Food Facts'].map((x) => [x, t.lastIndexOf(x)] as const);
    expect(at.filter(([, i]) => i < 0)).toEqual([]);
    expect(at.map(([, i]) => i)).toEqual(at.map(([, i]) => i).sort((a, b) => a - b));
    await s.unmount();
  });

  it('opens and closes by its buttons too', async () => {
    const s = await sheet();
    await s.press('See the details');
    expect(opened(s)).toBe(true);
    await s.press('Scan another');
    expect(onClose).toHaveBeenCalled();
    await s.unmount();
  });

  it('closes on a swipe down, before and after opening', async () => {
    let s = await sheet();
    await swipe(s, 150);
    expect(onClose).toHaveBeenCalledTimes(1);
    await s.unmount();
    s = await sheet();
    await swipe(s, -150);
    await swipe(s, 150, { expectTaken: true });
    expect(onClose).toHaveBeenCalledTimes(2);
    await s.unmount();
  });

  it('comes back after a short slow gesture, and follows a quick flick', async () => {
    const s = await sheet();
    await swipe(s, -40, { expectTaken: true });
    expect(opened(s)).toBe(false);
    await swipe(s, 40);
    expect(onClose).not.toHaveBeenCalled();
    await swipe(s, -40, { ms: 100 });
    expect(opened(s)).toBe(true);
    await s.unmount();
  });

  it('leaves a tap, a sideways move and the scroll once open alone', async () => {
    const s = await sheet();
    await swipe(s, -5, { expectTaken: false });
    await swipe(s, -40, { dx: 90, expectTaken: false });
    await swipe(s, -150);
    await swipe(s, -150, { expectTaken: false });
    const [scroll] = s.nodes((p) => typeof p.onScroll === 'function');
    await act(async () => (scroll!.props.onScroll as Handler)({ nativeEvent: { contentOffset: { x: 0, y: 300 }, contentSize: {}, layoutMeasurement: {} }, timeStamp: 1, persist: () => undefined }));
    await swipe(s, 150, { expectTaken: false });
    expect(onClose).not.toHaveBeenCalled();
    await s.unmount();
  });

  it('says what is known of additives and ingredients, and only that', async () => {
    mockApi.product.mockResolvedValue(answer({ additives: [], nova: 1, ingredients: 'Oats, cocoa.' }));
    let s = await sheet();
    await s.press('See the details');
    expect(s.text()).toContain('No additive');
    expect(s.text()).toContain('Oats, cocoa.');
    await s.unmount();
    mockApi.product.mockResolvedValue(answer({ additives: [], nova: null, ingredients: null }));
    s = await sheet();
    await s.press('See the details');
    expect(s.text()).not.toContain('No additive');
    expect(s.text()).toContain('Ingredient list unknown');
    await s.unmount();
  });

  it('lists an additive once, with its risk', async () => {
    mockApi.product.mockResolvedValue(answer({ additives: ['e322', 'e322', 'e9999'] }));
    const s = await sheet();
    await s.press('See the details');
    expect(s.text().match(/^E322 - [^:\n]+$/gm)).toHaveLength(1);
    expect(s.text()).toContain('E9999');
    expect(s.text()).toContain('not assessed');
    await s.unmount();
  });

  it('keeps unknown, offline and locked products working', async () => {
    mockApi.product.mockRejectedValue(new ApiError(404, 'x'));
    let s = await sheet();
    expect(s.text()).toContain('Unknown product');
    await s.press('Add a cosmetic');
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/care/edit', params: { code: CODE } });
    await s.unmount();

    mockApi.product.mockRejectedValue(new ApiError(0, 'offline'));
    s = await sheet();
    expect(s.text()).toContain('this product isn’t cached yet');
    await s.unmount();

    mockCached = answer();
    s = await sheet();
    expect(s.text()).toContain('Offline: showing the saved copy.');
    await s.unmount();

    mockCached = null;
    mockApi.product.mockRejectedValue(new ApiError(423, 'locked'));
    s = await sheet();
    await s.press('Unlock');
    expect(mockPush).toHaveBeenLastCalledWith('/unlock');
    await s.unmount();
  });

  it('sends a cosmetic to its own page and closes', async () => {
    mockCare = true;
    mockApi.product.mockRejectedValue(new ApiError(404, 'x'));
    const s = await sheet();
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/care/[id]', params: { id: CODE } });
    expect(onClose).toHaveBeenCalled();
    await s.unmount();
  });
});

it('the product page opened directly shows everything at once', async () => {
  const s = await mount(<ProductRoute />);
  expect(opened(s)).toBe(true);
  expect(s.text()).toContain('Ingredient list unknown');
  expect(s.text()).not.toContain('See the details');
  await s.unmount();
});

it('a scan raises the sheet, reads nothing else, and needs the pack to leave before reading it again', async () => {
  let now = 1_000_000;
  const clock = jest.spyOn(Date, 'now').mockImplementation(() => now);
  const s = await mount(<Scan />);
  const scan = async (code: string) => {
    await act(async () => mockOnCode(code));
    await settle();
  };
  await scan(CODE);
  expect(s.nodes((p) => p.testID === 'scan-sheet').length).toBeGreaterThan(0);
  expect(mockPush).not.toHaveBeenCalled();
  await scan('3000000000014');
  expect(mockRecord).toHaveBeenCalledTimes(1);
  await s.press('Scan another');
  expect(s.text()).toContain('Point at a barcode');
  now += 2000;
  await scan(CODE);
  now += 2000;
  await scan(CODE);
  expect(mockRecord).toHaveBeenCalledTimes(1);
  now += 4000;
  await scan(CODE);
  expect(mockRecord).toHaveBeenCalledTimes(2);
  clock.mockRestore();
  await s.unmount();
});

it('is ready for the next product once another tab was opened, but keeps the sheet under a page', async () => {
  const up = (s: Screen) => s.nodes((p) => p.testID === 'scan-sheet').length > 0;
  const s = await mount(<Scan />);
  const go = async (path: string) => {
    mockPath = path;
    await s.again(<Scan />);
  };
  await act(async () => mockOnCode(CODE));
  await settle();
  await go('/log/1');
  await go('/scan');
  expect(up(s)).toBe(true);
  await go('/');
  await go('/scan');
  expect(up(s)).toBe(false);
  await act(async () => mockOnCode('3000000000014'));
  await settle();
  expect(up(s)).toBe(true);
  await s.unmount();
});
