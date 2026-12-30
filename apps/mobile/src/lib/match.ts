/**
 * Which food of the database each spoken name is: one of mine first, then the generic entry, then
 * a search. Only real entries are offered; a name nothing answers stays unmatched.
 */
import { bestMatch, commonFood, emptyRecipeOf, energyFromMacros, foodWords, genderless, spokenGrams, type CommonFood, type LoggedFood, type MizanEvent, type SpokenItem } from '@mizan/core';

import { ApiError, type Api, type ProductResponse, type SearchHit } from './api';
import { foodOfHit, isReference, isSuspect, oneServing, toLoggedFood } from './food';
import { language } from './i18n';
import { cachedProduct, cacheProduct } from './localdb';
import { foodName } from './names';
import type { RecentFood } from './recent';

/** More words than this beyond what was said, and it is probably another dish. */
const EXTRA_MINE = 3;
const EXTRA_SEARCH = 5;

export interface Found {
  food: LoggedFood;
  servingG: number | null;
  /** Calories worked out from similar products, not read on a label. */
  guessed?: boolean;
}

/** A product by its code, from the server or else from what the phone kept. */
export async function fetchFood(api: Api, code: string): Promise<Found | null> {
  let body: ProductResponse | null;
  try {
    body = await api.product(code);
    await cacheProduct(body);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    body = await cachedProduct(code);
  }
  const food = body ? toLoggedFood(body) : null;
  return food ? { food, servingG: oneServing(body?.product.servingG ?? null), guessed: Boolean(body?.product.filled) } : null;
}

/** What a food kept at 0 kcal really holds. */
export type RealFood =
  /** `guessed`: from a food of the same name, or from similar products. `from`: that food. */
  | { state: 'known'; food: LoggedFood; guessed: boolean; from?: LoggedFood }
  /** Water, tea: it really has none. */
  | { state: 'zero' }
  /** It has some, but nobody says how many. */
  | { state: 'unknown' };

/** Looks a suspect food up by its code, then in its own macros, then by its name. Throws when the server can't be asked. */
export async function realFood(api: Api, food: LoggedFood): Promise<RealFood> {
  if (food.code) {
    let body: ProductResponse | null;
    try {
      body = await api.product(food.code);
      await cacheProduct(body);
    } catch (error) {
      body = error instanceof ApiError && error.status === 404 ? null : await cachedProduct(food.code);
      if (!body && !(error instanceof ApiError && error.status === 404)) throw error;
    }
    const now = body ? toLoggedFood(body) : null;
    if (now) return now.per100g.kcal < 5 ? { state: 'zero' } : { state: 'known', food: now, guessed: body?.product.filled?.from === 'similar' };
  }
  const own = energyFromMacros(food);
  if (own) return { state: 'known', food: own, guessed: false };
  const from = (await searchFood(api, food.name))?.food;
  if (!from) return { state: 'unknown' };
  // Same name and code as before: only what it holds changes.
  return from.per100g.kcal < 5 ? { state: 'zero' } : { state: 'known', food: { ...food, per100g: from.per100g }, guessed: true, from };
}

/** The same for a dish at 0 kcal: unknown when all its ingredients were, unless the server says they are waters. */
export async function realDish(api: Api, dish: LoggedFood, events: MizanEvent[]): Promise<RealFood> {
  const recipe = emptyRecipeOf(dish, events);
  if (!recipe) return { state: 'zero' };
  const real = await Promise.all(recipe.ingredients.map((i) => realFood(api, i.food)));
  return { state: real.every((r) => r.state === 'zero') ? 'zero' : 'unknown' };
}

export interface Match {
  item: SpokenItem;
  food: LoggedFood | null;
  grams: number;
  estimated: boolean;
  guessed?: boolean;
  /** The server couldn't be asked, so "not found" means nothing. */
  offline?: boolean;
}

const wordsOf = (name: string) => foodWords(name).map(genderless);
const sameStart = (a: string, b: string) => wordsOf(a)[0] === wordsOf(b)[0];
const lastOf = (mine: RecentFood[], food: LoggedFood) =>
  mine.find((m) => (food.code ? m.food.code === food.code : m.food.name === food.name))?.grams;

/** The amount of an item once its food is known. */
export function amountFor(item: SpokenItem, found: Found, mine: RecentFood[]) {
  const last = lastOf(mine, found.food);
  return spokenGrams(item, commonFood(item.name), { serving: found.servingG, ...(last === undefined ? {} : { last }) });
}

/** One question to the server, which says which one it would take: a reference food, or my usual brand for what is sold in packs. */
export async function searchFood(api: Api, name: string): Promise<Found | null> {
  const { products } = await api.search(name.slice(0, 100), 50);
  const hit =
    products.find((h) => h.preferred) ??
    products.find((h) => isReference(h.product)) ??
    bestMatch<SearchHit>(name, products.filter((h) => h.kcal !== null && !h.doubtful), (h) => h.product.name, EXTRA_SEARCH);
  const food = hit ? foodOfHit(hit) : null;
  return hit && food ? { food, servingG: oneServing(hit.product.servingG), guessed: Boolean(hit.product.filled) } : null;
}

/** Words that leave an everyday food what it is: "riz basmati cuit" is rice, "riz au lait" isn't. */
const NEUTRAL = new Set(['nature', 'plain', 'cuit', 'cuite', 'cooked', 'cru', 'crue', 'raw', 'frai', 'fraiche', 'fresh', 'bio', 'organic', 'basmati', 'thai', 'blanc', 'white', 'complet', 'entier', 'whole'].map(genderless));
const sameFood = (common: CommonFood, said: string, food: LoggedFood) => {
  if (food.code && (food.code === common.ciqual || food.code === common.usda)) return true;
  const name = foodName(food.name);
  if (commonFood(name) === common) return true;
  const wanted = wordsOf(said);
  return wordsOf(name).every((w) => wanted.includes(w) || NEUTRAL.has(w));
};

/** `mine`: favourites, recipes and recent foods, the ones to prefer first. */
export async function matchItem(api: Api, item: SpokenItem, mine: RecentFood[]): Promise<Match> {
  const common = commonFood(item.name, language());
  const likely = mine.filter((m) => sameStart(item.name, foodName(m.food.name)) && (!common || sameFood(common, item.name, m.food)));
  const own = bestMatch(item.name, likely, (m) => foodName(m.food.name), EXTRA_MINE);
  let found: Found | null = own ? { food: own.food, servingG: null } : null;
  if (own && isSuspect(own.food)) {
    const real = await realFood(api, own.food).catch(() => null);
    if (real?.state === 'known') found = { food: real.food, servingG: null, guessed: real.guessed };
    else if (real?.state === 'unknown') found = null;
  }
  const generic = async () => {
    const code = language() === 'fr' ? (common?.ciqual ?? common?.usda) : (common?.usda ?? common?.ciqual);
    return code ? fetchFood(api, code) : null;
  };
  if (!found && !common?.packaged) found = await generic();
  let offline = false;
  found ??= await searchFood(api, item.name).catch((error: unknown) => {
    offline = error instanceof ApiError && (error.offline || error.locked);
    return null;
  });
  if (!found && common?.packaged) found = await generic();
  if (!found) return { item, food: null, grams: 0, estimated: false, offline };
  return { item, food: found.food, guessed: found.guessed ?? false, ...amountFor(item, found, mine) };
}
