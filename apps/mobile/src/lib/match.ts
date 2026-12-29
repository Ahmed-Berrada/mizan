/**
 * Which food of the database each spoken name is: one of mine first, then the generic entry, then
 * a search. Only real entries are offered; a name nothing answers stays unmatched.
 */
import { bestMatch, commonFood, foodWords, spokenGrams, type CommonFood, type LoggedFood, type SpokenItem } from '@mizan/core';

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

export interface Match {
  item: SpokenItem;
  food: LoggedFood | null;
  grams: number;
  estimated: boolean;
  guessed?: boolean;
  /** The server couldn't be asked, so "not found" means nothing. */
  offline?: boolean;
}

const sameStart = (a: string, b: string) => foodWords(a)[0] === foodWords(b)[0];
const lastOf = (mine: RecentFood[], food: LoggedFood) =>
  mine.find((m) => (food.code ? m.food.code === food.code : m.food.name === food.name))?.grams;

/** The amount of an item once its food is known. */
export function amountFor(item: SpokenItem, found: Found, mine: RecentFood[]) {
  const last = lastOf(mine, found.food);
  return spokenGrams(item, commonFood(item.name), { serving: found.servingG, ...(last === undefined ? {} : { last }) });
}

/** One question to the server, which puts the reference foods of my language first. */
async function searched(api: Api, item: SpokenItem): Promise<Found | null> {
  const { products } = await api.search(/thé/i.test(item.name) ? item.name : foodWords(item.name).join(' '), 50);
  const hit = products.find((h) => isReference(h.product)) ?? bestMatch<SearchHit>(item.name, products.filter((h) => h.kcal !== null), (h) => h.product.name, EXTRA_SEARCH);
  const food = hit ? foodOfHit(hit) : null;
  return hit && food ? { food, servingG: oneServing(hit.product.servingG), guessed: Boolean(hit.product.filled) } : null;
}

/** Words that leave an everyday food what it is: "riz basmati cuit" is rice, "riz au lait" isn't. */
const NEUTRAL = new Set(['nature', 'plain', 'cuit', 'cuite', 'cooked', 'cru', 'crue', 'raw', 'frai', 'fraiche', 'fresh', 'bio', 'organic', 'basmati', 'thai', 'blanc', 'white', 'complet', 'entier', 'whole']);
const sameFood = (common: CommonFood, said: string, food: LoggedFood) => {
  if (food.code && (food.code === common.ciqual || food.code === common.usda)) return true;
  const name = foodName(food.name);
  if (commonFood(name) === common) return true;
  const wanted = foodWords(said);
  return foodWords(name).every((w) => wanted.includes(w) || NEUTRAL.has(w));
};

/** `mine`: favourites, recipes and recent foods, the ones to prefer first. */
export async function matchItem(api: Api, item: SpokenItem, mine: RecentFood[]): Promise<Match> {
  const common = commonFood(item.name);
  const likely = mine.filter((m) => sameStart(item.name, foodName(m.food.name)) && (!common || sameFood(common, item.name, m.food)));
  const own = bestMatch(item.name, likely, (m) => foodName(m.food.name), EXTRA_MINE);
  let found: Found | null = own ? { food: own.food, servingG: null } : null;
  if (own?.food.code && isSuspect(own.food)) found = (await fetchFood(api, own.food.code).catch(() => null)) ?? found;
  if (!found && common) {
    const code = language() === 'fr' ? (common.ciqual ?? common.usda) : (common.usda ?? common.ciqual);
    if (code) found = await fetchFood(api, code);
  }
  let offline = false;
  found ??= await searched(api, item).catch((error: unknown) => {
    offline = error instanceof ApiError && (error.offline || error.locked);
    return null;
  });
  if (!found) return { item, food: null, grams: 0, estimated: false, offline };
  return { item, food: found.food, guessed: found.guessed ?? false, ...amountFor(item, found, mine) };
}
