import type { Per100g, Product } from './product';
import { checkProduct, expectedKcal } from './quality';
import { foodWords } from './spoken';

/**
 * Products whose label nobody filled in: Open Food Facts then says nothing, or zero everywhere.
 * Zero calories is only believed for what really has none; anything else is worked out from its
 * own macros, else from products of the same name, else left unknown. Never a false zero.
 */

/** Dry or sweetening things whose macros don't become calories as such, and water: never worked out. */
const NOT_BY_MACROS =
  /(^|-)(waters|eaux|teas?|thes?|infusions?|tisanes?|rooibos|chamomile|coffees?|cafes?|coffee-capsules|salts|sels|stevia|sweeteners?|edulcorants?|sugar-substitutes|creatine|vitamins?|bicarbonates?|vinegars?|vinaigres?|yeasts?|levures?|poudres-a-lever|chewing-gums?)$/;
const NOT_BY_MACROS_NAME =
  /^(eau|sel|fleur de sel|the|thes|tisane|infusion|cafe|arome|vinaigre|bicarbonate|levure|poudre a lever|edulcorant|stevia|creatine|water|salt|sea salt|tea|coffee|vinegar|sweetener|baking)\b|\b(eau (minerale?|de source|gazeuse|plate)|mineral water|spring water|sparkling water|stevia|sucralose|erythritol|edulcorants?|sweetener|creatine)\b/;
/** Drinks sold as having no sugar: a zero is right unless their macros say otherwise. */
const ZERO_DRINK =
  /(^|-)(diet|light|sugar-free|without-sugar|unsweetened|artificially-sweetened)(-|$).*(^|-)(colas?|sodas?|drinks?|beverages?|teas?|waters|lemonades?)(-|$)|^(.*-)?(soft-drink|drink|beverages?|sodas?|lemonade)-(without-sugar|with-artificial-sweeteners).*/;
const ZERO_DRINK_NAME = /\b(cola|coca|pepsi|soda|sprite|fanta|schweppes|limonade|lemonade|ice ?tea|boisson|drink)\b.*\b(zero|light|diet|max|sans sucres?|sugar.?free)\b|\bzero\b/;

const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '');

const matches = (p: Pick<Product, 'name' | 'category' | 'categories'>, category: RegExp, name: RegExp): boolean =>
  // "tunas-in-water" isn't water.
  [p.category ?? '', ...p.categories].some((c) => !c.includes('-in-') && category.test(c)) || name.test(plain(p.name));
const macrosSayNothing = (p: Product) => matches(p, NOT_BY_MACROS, NOT_BY_MACROS_NAME);

/** Zero, or nearly, is what this kind of product has: similar products with calories say nothing about it. */
export const mayHaveNoEnergy = (p: Product): boolean => macrosSayNothing(p) || matches(p, ZERO_DRINK, ZERO_DRINK_NAME);

/** Under this, "0" and "1" are what people type to get past a form. */
const TINY_KCAL = 5;
/** Macros worth at least this many kcal contradict a zero. */
const REAL_KCAL = 20;

export type EnergyGap = 'none' | 'macros' | 'unknown';

/** Is the energy usable, can it be worked out from the macros, or is it unknown? */
export function energyGap(p: Product): EnergyGap {
  const { kcal, protein, carbs, fat } = p.per100g;
  if (p.corrected?.includes('kcal') || (kcal !== null && kcal >= TINY_KCAL)) return 'none';
  const expected = expectedKcal(p.per100g);
  if (!macrosSayNothing(p) && expected !== null && expected >= REAL_KCAL && expected <= 900) return 'macros';
  if (kcal === null) return 'unknown';
  if (mayHaveNoEnergy(p)) return 'none';
  const macros = [protein, carbs, fat];
  const blank = kcal === 0 && macros.every((v) => v === null || v === 0);
  const ones = kcal > 0 && macros.every((v) => v === kcal);
  return blank || ones || (kcal === 0 && macros.includes(null)) ? 'unknown' : 'none';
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

export function fillFromMacros(p: Product): Product {
  const kcal = expectedKcal(p.per100g);
  return kcal === null ? p : { ...p, per100g: { ...p.per100g, kcal: Math.round(kcal) }, filled: { from: 'macros' } };
}

/** The same product with its made-up zeros turned back into "unknown". */
export function asUnknown(p: Product): Product {
  const per100g = { ...p.per100g };
  for (const key of ESTIMATED) if (!p.corrected?.includes(key) && (key === 'kcal' || (per100g[key] ?? 0) <= 1)) per100g[key] = null;
  return { ...p, per100g };
}
