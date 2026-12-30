import { buildDays, currentFavourites, currentRecipes, recipeAsFood, type LoggedFood, type MizanEvent, type Product } from '@mizan/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';

import Today from '@/app/(tabs)/index';
import AddFood from '@/app/add';
import EditEntry from '@/app/entry/[id]';
import RecipeScreen from '@/app/recipe/[id]';
import { ApiError, type Api, type ProductResponse, type SearchHit } from '@/lib/api';
import { toLoggedFood } from '@/lib/food';
import { matchItem } from '@/lib/match';
import { clearNotice } from '@/lib/notify';
import { createTestRoot } from '@/lib/testing';

/** Every way a food kept at 0 kcal could come back, on made-up foods. */

const mockEvents: MizanEvent[] = [];
const mockSettings = new Map<string, string>();
const mockCached = new Map<string, unknown>();
jest.mock('@/lib/localdb', () => ({
  addEvent: async (e: MizanEvent) => void mockEvents.push(e),
  addEvents: async (list: MizanEvent[]) => void mockEvents.push(...list),
  eventsOfType: async (types: string[]) => mockEvents.filter((e) => types.includes(e.type)),
  cacheProduct: async () => undefined,
  cachedProduct: async (code: string) => mockCached.get(code) ?? null,
  getSetting: async (key: string) => mockSettings.get(key) ?? null,
  setSetting: async (key: string, value: string) => void mockSettings.set(key, value),
}));
let mockApi: Partial<Api>;
jest.mock('@/lib/connection', () => ({ useApi: () => mockApi, useConnection: () => ({ api: mockApi, server: 'ready' }) }));
jest.mock('@/components/Paired', () => ({ Paired: ({ children }: { children: unknown }) => children }));
jest.mock('@/lib/settings', () => ({ loadAppearance: () => 'dark' }));
jest.mock('@/lib/health/sync', () => ({ exportToHealth: async () => undefined }));
jest.mock('expo-crypto', () => ({ randomUUID: () => jest.requireActual<{ randomUUID: () => string }>('node:crypto').randomUUID() }));
jest.mock('@/lib/useToday', () => ({ useToday: () => '2026-03-29' }));
jest.mock('react-native-safe-area-context', () => ({ ...jest.requireActual<object>('react-native-safe-area-context'), useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
const mockPush = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => ({
  router: { push: (to: unknown) => mockPush(to), back: jest.fn(), replace: jest.fn(), canGoBack: () => true },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => mockParams,
  useFocusEffect: () => undefined,
}));

const SAUCE = '3000000000014';
const WATER = '3000000000021';
const MYSTERY = '3000000000038';

const food = (name: string, code: string | null, kcal: number, over: Partial<LoggedFood> = {}): LoggedFood => ({
  code,
  name,
  brand: 'Test Farm',
  per100g: { kcal, protein: kcal ? 1 : 0, carbs: kcal ? 32 : 0, fat: kcal ? 0.5 : 0, fiber: null, sugars: null, satFat: null, salt: null },
  nova: null,
  score: null,
  ...over,
});
const product = (f: LoggedFood, kcal: number | null, over: Partial<Product> = {}): ProductResponse =>
  ({
    product: { code: f.code ?? '3000000000090', name: f.name, brand: f.brand, servingG: null, category: null, categories: [], qualityErrors: [], nova: null, per100g: { ...f.per100g, kcal, fvl: null, alcohol: null, polyols: null }, ...over },
    health: { score: null, label: null, confidence: 'high', quality: { kcal, issues: [] } },
  }) as unknown as ProductResponse;

const known: Record<string, ProductResponse> = {
  [SAUCE]: product(food('Sauce piquante', SAUCE, 139), 139),
  [WATER]: product(food('Source des Bois', WATER, 0), 0, { category: 'spring-waters' }),
  [MYSTERY]: product(food('Mystère', MYSTERY, 0), null),
};
const hit = ({ product: p, health }: ProductResponse, preferred = false): SearchHit => ({ product: p, kcal: health.quality.kcal, health: { score: null, label: null, confidence: 'high' }, ...(preferred ? { preferred } : {}) });

const online: Partial<Api> = {
  product: async (code: string) => {
    const found = known[code];
    if (!found) throw new ApiError(404, 'not_found');
    return found;
  },
  search: async (q: string) => ({ products: /piquante/i.test(q) ? [hit(known[SAUCE] as ProductResponse, true)] : [] }),
};
const offline: Partial<Api> = { product: () => Promise.reject(new ApiError(0, 'offline')), search: () => Promise.reject(new ApiError(0, 'offline')) };

let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const add = (type: string, payload: object) => void mockEvents.push({ id: uuid(), occurredAt: `2026-03-01T10:00:${String(n % 60).padStart(2, '0')}.000Z`, type, payload } as MizanEvent);
const eat = (f: LoggedFood, grams = 100, date = '2026-03-28') => add('food_entry', { entryId: uuid(), date, meal: 'lunch', grams, food: f });
const journal = () => [...buildDays(mockEvents).values()].flatMap((d) => d.entries).map((e) => `${e.food.name} ${e.grams} g ${e.food.per100g.kcal}`);

const settle = () => act(async () => new Promise((r) => setTimeout(r, 40)));

async function mount(screen: React.ReactElement) {
  const root = createTestRoot();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await act(async () => root.render(<QueryClientProvider client={client}>{screen}</QueryClientProvider>));
  await settle();
  await settle();
  const text = () => root.container.queryAll((node) => typeof node.props.children === 'string').map((node) => String(node.props.children)).join('\n');
  const find = (label: string) => root.container.queryAll((node) => node.props.accessibilityLabel === label && typeof node.props.onClick === 'function')[0];
  const press = async (label: string) => {
    const node = find(label);
    if (!node) throw new Error(`no button "${label}" in\n${text()}`);
    await act(async () => (node.props.onClick as (e: unknown) => void)({ nativeEvent: {}, persist: () => undefined, stopPropagation: () => undefined, currentTarget: 1, target: 1 }));
    await settle();
  };
  return { text, press, has: (label: string) => find(label) !== undefined, unmount: () => act(async () => root.unmount()) };
}

const REPAIR = 'Put the real values';

beforeEach(() => {
  mockEvents.length = 0;
  mockSettings.clear();
  mockCached.clear();
  mockPush.mockClear();
  mockParams = { meal: 'lunch', date: '2026-03-29' };
  mockApi = online;
});
afterEach(clearNotice);

describe('the journal', () => {
  it('offers the real values of a food logged at 0 kcal, and changes nothing before a tap', async () => {
    eat(food('Sauce piquante', SAUCE, 0), 20);
    const screen = await mount(<Today />);
    expect(journal()).toEqual(['Sauce piquante 20 g 0']);
    await screen.press(REPAIR);
    expect(journal()).toEqual(['Sauce piquante 20 g 139']);
    await screen.unmount();
  });

  it('offers them for a food without a barcode too', async () => {
    eat(food('Sauce piquante maison', null, 0), 20);
    const screen = await mount(<Today />);
    await screen.press(REPAIR);
    expect(journal()).toEqual(['Sauce piquante maison 20 g 139']);
    await screen.unmount();
  });

  it('works them out from the macros it kept', async () => {
    eat(food('Restes', null, 0, { per100g: { ...food('', null, 0).per100g, protein: 10, carbs: 20, fat: 5 } }));
    const screen = await mount(<Today />);
    await screen.press(REPAIR);
    expect(journal()).toEqual(['Restes 100 g 165']);
    await screen.unmount();
  });

  it('leaves the calories I typed myself and the sum of a recipe', async () => {
    eat(food('Sauce piquante', null, 4, { brand: null }));
    eat(food('Bouillon piquante', null, 1.5, { brand: 'Recipe' }));
    const screen = await mount(<Today />);
    expect(screen.has(REPAIR)).toBe(false);
    await screen.unmount();
  });

  it('leaves water alone', async () => {
    eat(food('Source des Bois', WATER, 0));
    eat(food('Thé vert', null, 0));
    const screen = await mount(<Today />);
    expect(screen.has(REPAIR)).toBe(false);
    await screen.unmount();
  });

  it('no longer offers what I chose to leave', async () => {
    eat(food('Sauce piquante', SAUCE, 0));
    let screen = await mount(<Today />);
    await screen.press('Leave Sauce piquante as it is');
    expect(screen.has(REPAIR)).toBe(false);
    await screen.unmount();
    screen = await mount(<Today />);
    expect(screen.has(REPAIR)).toBe(false);
    expect(journal()).toEqual(['Sauce piquante 100 g 0']);
    await screen.unmount();
  });
});

it('a recipe made with a food at 0 kcal is repaired, with the dishes logged from it', async () => {
  const recipe = { recipeId: uuid(), name: 'Wok', servings: 1, cookedWeightG: null, ingredients: [{ food: food('Sauce piquante', SAUCE, 0), grams: 100 }, { food: food('Riz', '3000000000045', 150), grams: 100 }] };
  add('recipe', recipe);
  eat({ ...food('Wok', null, 75), brand: 'Recipe' }, 200);
  const screen = await mount(<Today />);
  await screen.press(REPAIR);
  expect(currentRecipes(mockEvents)[0]?.ingredients.map((i) => i.food.per100g.kcal)).toEqual([139, 150]);
  expect(journal()).toEqual(['Wok 200 g 144.5']);
  await screen.unmount();
});

describe('my foods on the add screen', () => {
  it('shows a favourite at its real value, and repairs it', async () => {
    add('favourite', { food: food('Sauce piquante', SAUCE, 0), grams: 100, on: true });
    let screen = await mount(<AddFood />);
    expect(screen.text()).toContain('139 kcal');
    expect(screen.text()).not.toMatch(/(^|\D)0 kcal · /);
    await screen.unmount();
    screen = await mount(<Today />);
    await screen.press(REPAIR);
    expect(currentFavourites(mockEvents).map((f) => f.food.per100g.kcal)).toEqual([139]);
    await screen.unmount();
  });

  it('says a recent food is unknown rather than 0, and does not log it', async () => {
    eat(food('Mystère', MYSTERY, 0));
    const screen = await mount(<AddFood />);
    expect(screen.text()).toContain('calories unknown');
    await screen.press('Add Mystère');
    expect(journal()).toHaveLength(1);
    await screen.unmount();
  });

  it('still shows water at 0', async () => {
    eat(food('Source des Bois', WATER, 0));
    const screen = await mount(<AddFood />);
    expect(screen.text()).toContain('100 g · 0 kcal');
    expect(screen.text()).not.toContain('calories unknown');
    await screen.unmount();
  });

  it('offline, says the zero is not checked', async () => {
    mockApi = offline;
    eat(food('Mystère', MYSTERY, 0));
    const screen = await mount(<AddFood />);
    expect(screen.text()).toContain('0 kcal, not checked');
    await screen.unmount();
  });
});

describe('the other pages', () => {
  it('an entry says unknown, or not checked without a connection', async () => {
    eat(food('Mystère', MYSTERY, 0));
    mockParams = { id: [...buildDays(mockEvents).values()][0]?.entries[0]?.entryId ?? '' };
    let screen = await mount(<EditEntry />);
    expect(screen.text()).toContain('calories unknown');
    await screen.unmount();
    mockApi = offline;
    screen = await mount(<EditEntry />);
    expect(screen.text()).toContain('0 kcal, not checked');
    await screen.unmount();
  });

  it('an ingredient says unknown', async () => {
    const recipeId = uuid();
    add('recipe', { recipeId, name: 'Wok', servings: 1, cookedWeightG: null, ingredients: [{ food: food('Mystère', MYSTERY, 0), grams: 100 }] });
    mockParams = { id: recipeId };
    const screen = await mount(<RecipeScreen />);
    expect(screen.text()).toContain('calories unknown');
    await screen.unmount();
  });
});

describe('a dish whose ingredients are all unknown', () => {
  const made = (name: string, ingredient: LoggedFood) => {
    const recipe = { recipeId: uuid(), name, servings: 1, cookedWeightG: null, ingredients: [{ food: ingredient, grams: 100 }] };
    add('recipe', recipe);
    return recipeAsFood(recipe);
  };

  it('says so on every page, and is not logged', async () => {
    const dish = made('Plat mystère', food('Mystère', MYSTERY, 0));
    let screen = await mount(<AddFood />);
    await screen.press('Recipes');
    expect(screen.text()).toContain('100 g · calories unknown · 1 serving');
    await screen.press('Add Plat mystère');
    expect(journal()).toEqual([]);
    await screen.unmount();
    eat(dish);
    const entryId = [...buildDays(mockEvents).values()][0]?.entries[0]?.entryId ?? '';
    mockParams = { id: entryId };
    screen = await mount(<EditEntry />);
    expect(screen.text()).toContain('calories unknown');
    await screen.unmount();
    mockParams = { id: currentRecipes(mockEvents)[0]?.recipeId ?? '' };
    screen = await mount(<RecipeScreen />);
    expect(screen.text()).not.toMatch(/0 kcal/);
    await screen.unmount();
  });

  it('asks the server about a water whose name says nothing', async () => {
    made('Verre du matin', food('Source des Bois', WATER, 0));
    const screen = await mount(<AddFood />);
    await screen.press('Recipes');
    expect(screen.text()).toContain('100 g · 0 kcal · 1 serving');
    await screen.press('Add Verre du matin');
    expect(journal()).toEqual(['Verre du matin 100 g 0']);
    await screen.unmount();
  });

  it('still shows and logs a tea at 0', async () => {
    made('Boisson du soir', food('Thé vert', null, 0));
    const screen = await mount(<AddFood />);
    await screen.press('Recipes');
    expect(screen.text()).toContain('100 g · 0 kcal · 1 serving');
    await screen.press('Add Boisson du soir');
    expect(journal()).toEqual(['Boisson du soir 100 g 0']);
    await screen.unmount();
  });
});

it('an answer kept on the phone from before never gives a false zero', () => {
  expect(toLoggedFood(product(food('Sauce piquante', SAUCE, 0), 0))).toBeNull();
  const macros = product({ ...food('Sauce piquante', SAUCE, 0), per100g: { ...food('', null, 0).per100g, protein: 1, carbs: 32, fat: 0.5 } }, 0);
  expect(toLoggedFood(macros)?.per100g.kcal).toBe(137);
  expect(toLoggedFood(known[WATER] as ProductResponse)?.per100g.kcal).toBe(0);
});

describe('dictation', () => {
  const said = { name: 'sauce piquante', count: 20, unit: 'g' as const };

  it('does not take back a food of mine at 0 kcal', async () => {
    const mine = [{ food: food('Sauce piquante', null, 0), grams: 30 }];
    expect(await matchItem(online as Api, said, mine)).toMatchObject({ grams: 20, food: { per100g: { kcal: 139 } } });
  });

  it('takes the one the server prefers, never a doubtful one', async () => {
    const wrong = { ...hit(product(food('Sauce piquante', '3000000000052', 20), 20)), doubtful: true as const };
    const search = async () => ({ products: [wrong, hit(known[SAUCE] as ProductResponse)] });
    expect((await matchItem({ ...online, search } as Api, said, [])).food?.code).toBe(SAUCE);
  });
});
