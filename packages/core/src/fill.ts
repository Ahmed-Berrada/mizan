import type { Per100g, Product } from './product';
import type { LoggedFood } from './events';
import { checkProduct, expectedKcal, type QualityIssueCode } from './quality';
import { foodWords, genderless } from './spoken';

/**
 * Products whose label nobody filled in: Open Food Facts then says nothing, or zero everywhere.
 * Zero calories is only believed for what really has none; anything else is worked out from its
 * own macros, else from products of the same name, else left unknown. Never a false zero.
 */

/** Dry or sweetening things whose macros don't become calories as such, and water: never worked out. */
const NOT_BY_MACROS =
  /(^|-)(waters|eaux|teas?|thes?|infusions?|tisanes?|rooibos|chamomile|coffees?|cafes?|coffee-capsules|salts|sels|stevia|sweeteners?|edulcorants?|sugar-substitutes|creatine|vitamins?|bicarbonates?|vinegars?|vinaigres?|yeasts?|levures?|poudres-a-lever|chewing-gums?)$/;
const NOT_BY_MACROS_NAME =
  /^(eau|sel|fleur de sel|the|thes|tisane|infusion|cafe|arome|vinaigre|bicarbonate|levure|poudre a lever|edulcorant|stevia|creatine|verveine|camomille|tilleul|rooibos|chamomile|water|salt|sea salt|tea|coffee|vinegar|sweetener|baking)\b|\b(eau (minerale?|de source|gazeuse|plate)|mineral water|spring water|sparkling water|stevia|sucralose|erythritol|edulcorants?|sweetener|creatine)\b/;
/** Drinks sold as having no sugar: a zero is right unless their macros say otherwise. */
const ZERO_DRINK =
  /(^|-)(diet|light|sugar-free|without-sugar|unsweetened|artificially-sweetened)(-|$).*(^|-)(colas?|sodas?|drinks?|beverages?|teas?|waters|lemonades?)(-|$)|^(.*-)?(soft-drink|drink|beverages?|sodas?|lemonade)-(without-sugar|with-artificial-sweeteners).*/;
const ZERO_DRINK_NAME = /^(volvic|cristaline|evian|badoit|perrier|vittel|contrex|hepar|san pellegrino|salvetat|quezac|vichy celestins|saint-yorre|thonon|mont roucous)(?: (?:eau|naturelle?|gazeuse|petillante|plate|fines bulles|\d).*)?$|\b(cola|coca|pepsi|soda|sprite|fanta|schweppes|limonade|lemonade|ice ?tea|boisson|drink)\b.*\b(zero|light|diet|max|sans sucres?|sugar.?free)\b|\bzero\b/;

const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '');

const matches = (p: Pick<Product, 'name' | 'category' | 'categories'>, category: RegExp, name: RegExp): boolean =>
  // "tunas-in-water" isn't water.
  [p.category ?? '', ...p.categories].some((c) => !c.includes('-in-') && category.test(c)) || name.test(plain(p.name));
const macrosSayNothing = (p: Pick<Product, 'name' | 'category' | 'categories'>) => matches(p, NOT_BY_MACROS, NOT_BY_MACROS_NAME);

/** Zero, or nearly, is what this kind of product has: similar products with calories say nothing about it. */
export const mayHaveNoEnergy = (p: Pick<Product, 'name' | 'category' | 'categories'>): boolean => macrosSayNothing(p) || matches(p, ZERO_DRINK, ZERO_DRINK_NAME);

/** Any drink: a sugar-free soda really has 2 kcal, whatever its label leaves out. */
const DRINK = /(^|-)(beverages?|drinks?|sodas?|colas?|lemonades?|waters?|eaux?|boissons?|juices?|teas?|coffees?|beers?|kombuchas?)(-|$)/;
const isDrink = (p: Pick<Product, 'category' | 'categories'>): boolean =>
  [p.category ?? '', ...p.categories].some((c) => !/-in-|foods-and-beverages/.test(c) && DRINK.test(c));

/** Under this, "0" and "1" are what people type to get past a form. */
const TINY_KCAL = 5;
/** Macros worth at least this many kcal contradict a zero. */
const REAL_KCAL = 20;

export type EnergyGap = 'none' | 'macros' | 'unknown';

/** Is the energy usable, can it be worked out from the macros, or is it unknown? */
export function energyGap(p: Pick<Product, 'name' | 'category' | 'categories' | 'per100g' | 'corrected'>): EnergyGap {
  const { kcal, protein, carbs, fat } = p.per100g;
  if (p.corrected?.includes('kcal') || (kcal !== null && kcal >= TINY_KCAL)) return 'none';
  const expected = expectedKcal(p.per100g);
  if (!macrosSayNothing(p) && expected !== null && expected >= REAL_KCAL && expected <= 900) return 'macros';
  if (kcal === null) return 'unknown';
  if (mayHaveNoEnergy(p)) return 'none';
  const macros = [protein, carbs, fat];
  const blank = kcal === 0 && macros.every((v) => v === null || v === 0);
  const ones = kcal > 0 && macros.every((v) => v === kcal);
  if (blank || ones) return 'unknown';
  // Next to nothing, and nothing to check it against: believed of a drink that says so, not of crisps.
  const known = 4 * (protein ?? 0) + 4 * (carbs ?? 0) + 9 * (fat ?? 0);
  return macros.includes(null) && (kcal === 0 || known >= REAL_KCAL || !isDrink(p)) ? 'unknown' : 'none';
}

const median = (values: number[]): number => {
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
};

/** Fewer say too little; further apart than this (as a share of the median), they aren't one food. */
const MIN_PEERS = 3;
const MAX_SPREAD = 0.2;
const ESTIMATED = ['kcal', 'protein', 'carbs', 'sugars', 'fat', 'satFat', 'fiber', 'salt'] as const satisfies readonly (keyof Per100g)[];

/** Words that make another food of the same one: none may be on one side only. */
const extraWords = (wanted: string[], name: string) => foodWords(name).filter((w) => /\D/.test(w) && !wanted.includes(w)).length;

/** Products to compare with: reliable values, and a name that says little more. */
export function similarTo(p: Product, candidates: Product[]): Product[] {
  const wanted = nameWords(p);
  return candidates.filter(
    (c) => c.code !== p.code && energyGap(c) === 'none' && (c.per100g.kcal ?? 0) >= TINY_KCAL && extraWords(wanted, c.name) <= 2 && !checkProduct(c).issues.some((i) => i.severity === 'major'),
  );
}

/** What the product is, without its brand, numbers and pack size. */
export function nameWords(p: Pick<Product, 'name' | 'brand'>): string[] {
  const brand = new Set(foodWords(p.brand ?? ''));
  const all = foodWords(p.name).filter((w) => /^[a-z]{3,}$/.test(w));
  const rest = all.filter((w) => !brand.has(w));
  return [...new Set(rest.length ? rest : all)].slice(0, 6);
}

/** Medians of similar products, or null when they are too few or too different. */
export function fillFromSimilar(p: Product, peers: Product[]): Product | null {
  const energies = peers.flatMap((c) => (c.per100g.kcal === null ? [] : [c.per100g.kcal]));
  if (energies.length < MIN_PEERS) return null;
  const middle = median(energies);
  if (median(energies.map((v) => Math.abs(v - middle))) > MAX_SPREAD * middle) return null;
  const per100g = { ...p.per100g };
  for (const key of ESTIMATED) {
    if (p.corrected?.includes(key)) continue;
    const values = peers.flatMap((c) => (c.per100g[key] === null ? [] : [c.per100g[key]]));
    per100g[key] = values.length >= MIN_PEERS ? Math.round(median(values) * 10) / 10 : null;
  }
  return { ...p, per100g, filled: { from: 'similar', n: energies.length } };
}

export function fillFromMacros<P extends Pick<Product, 'per100g'>>(p: P): P & Pick<Product, 'filled'> {
  const kcal = expectedKcal(p.per100g);
  return kcal === null ? p : { ...p, per100g: { ...p.per100g, kcal: Math.round(kcal) }, filled: { from: 'macros' } };
}

/** The same product with its made-up zeros turned back into "unknown". */
export function asUnknown(p: Product): Product {
  const per100g = { ...p.per100g };
  for (const key of ESTIMATED) if (!p.corrected?.includes(key) && (key === 'kcal' || (per100g[key] ?? 0) <= 1)) per100g[key] = null;
  return { ...p, per100g };
}

/** A food of my journal as a product: what the journal doesn't keep is unknown. */
const unlabelled = ({ name, per100g }: LoggedFood) => ({ name, category: null, categories: [], per100g: { ...per100g, fvl: null, alcohol: null, polyols: null } });

/**
 * A food of my journal kept at 0 kcal, or nearly, that surely isn't: its macros say otherwise, or
 * nothing in its name explains the zero. Its category isn't kept, so of a brand of water only the
 * server can tell.
 */
export function zeroToCheck(food: LoggedFood): boolean {
  // Calories I typed myself, or the sum of a recipe: nobody knows better. An empty label leaves exactly 0.
  if (food.code === null && (food.brand === 'Recipe' || food.per100g.kcal > 0)) return false;
  return food.per100g.kcal < TINY_KCAL && (energyGap(unlabelled(food)) !== 'none' || !mayHaveNoEnergy(unlabelled(food)));
}

/** The same food with the energy its macros give, or null when they say nothing. */
export function energyFromMacros(food: LoggedFood): LoggedFood | null {
  if (energyGap(unlabelled(food)) !== 'macros') return null;
  return { ...food, per100g: { ...food.per100g, kcal: fillFromMacros(unlabelled(food)).per100g.kcal ?? food.per100g.kcal } };
}

/** What makes the energy of a brand product impossible to believe. */
const NOT_BELIEVED: ReadonlySet<QualityIssueCode> = new Set(['energy_mismatch', 'energy_without_macros', 'energy_over_max', 'macros_over_100g', 'negative_value', 'disagrees_with_duplicates']);
/** Further than this from similar products (share of their median), and by more than this many kcal, it is another food or an error. */
const FAR = 0.4;
const FAR_KCAL = 40;

/** The energy of products that agree with each other, or null when they don't, or are too few. */
export function agreedKcal(peers: Product[]): number | null {
  const energies = peers.flatMap((p) => (p.per100g.kcal === null ? [] : [p.per100g.kcal]));
  if (energies.length < MIN_PEERS) return null;
  const middle = median(energies);
  return median(energies.map((v) => Math.abs(v - middle))) > MAX_SPREAD * middle ? null : middle;
}

export const farFrom = (kcal: number, typical: number): boolean => Math.abs(kcal - typical) > Math.max(FAR_KCAL, FAR * typical);

/**
 * Why a brand product is refused: next to no energy, energy that its macros don't give, or far
 * from `typical`, the energy similar products agree on. null when nothing speaks against it.
 */
export function energyDoubt(p: Product, typical: number | null = null): 'none' | 'macros' | 'similar' | null {
  if (p.corrected?.includes('kcal')) return null;
  const { kcal, issues } = checkProduct(p);
  const nothing = mayHaveNoEnergy(p) || (isDrink(p) && energyGap(p) === 'none');
  if (kcal === null || (kcal < TINY_KCAL && !nothing)) return 'none';
  if (issues.some((i) => NOT_BELIEVED.has(i.code))) return 'macros';
  return typical !== null && !nothing && farFrom(kcal, typical) ? 'similar' : null;
}

/** My usual shop: its own products stand for packaged foods (docs/DATA-QUALITY.md). */
const DEFAULT_BRAND = /\bcarrefour\b/i;
export const isDefaultBrand = (p: Pick<Product, 'brand'>): boolean => DEFAULT_BRAND.test(p.brand ?? '');

/** Groups of the CIQUAL table (first three digits) sold in packs: sauces, cakes, biscuits, breakfast cereals, snacks, desserts. */
const PACKED_GROUPS = /^990100(011|023|024|032|038|039)|^9901000040(04|37|38|50)$/;
/** Is this reference food something bought in a pack? Fresh and plain foods aren't. */
export const isPackedReference = ({ code, name }: Pick<Product, 'code' | 'name'>): boolean =>
  !/\b(faite? maison|crue?s?|frais|fraiches?)\b/.test(plain(name)) && (/preemball/.test(plain(name)) || PACKED_GROUPS.test(code));

/** Said of a food, it leaves it what it is. */
const SAYS_LITTLE = new Set(['nature', 'plain', 'bio', 'organic', 'classic', 'classique', 'original', 'extra', 'aliment', 'moyen', 'france', 'francai', 'francaise'].map(genderless));

/**
 * How many words of a product's name say more than what was asked, its brand aside; Infinity when
 * it starts as another food. Whole words only: "gaufrettes" aren't "gaufres". `isSauce`: what was
 * asked is a sauce, so the word adds nothing; "Sauce nems" isn't a nem.
 */
export function wordsBeyond(asked: string[], p: Pick<Product, 'name' | 'brand'>, isSauce = false): number {
  const wanted = asked.map(genderless);
  const brand = new Set(foodWords(p.brand ?? ''));
  const said = foodWords(p.name).filter((w) => !brand.has(w) && /[a-z]{2}/.test(w));
  const telling = said.filter((w) => asked.includes(w) || !(SAYS_LITTLE.has(genderless(w)) || (isSauce && w === 'sauce')));
  // Gender is only forgiven further on: "colines" are candies, "colin" is a fish.
  if (!telling.length || !asked.includes(telling[0] as string)) return Infinity;
  return telling.filter((w) => !wanted.includes(genderless(w))).length;
}
