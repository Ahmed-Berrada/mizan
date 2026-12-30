import { isValidBarcode, type Product } from '@mizan/core';

import { OutboundError, type FetchText } from './outbound';
import { RateLimiter } from './ratelimit';

/**
 * A barcode the food pack doesn't have, asked to Open Food Facts itself. Their weekly export
 * leaves out products that are on the site. Only the barcode is sent.
 */

const FIELDS =
  'code,product_name,product_name_fr,product_name_en,brands,quantity,serving_size,serving_quantity,nutriments,nutriscore_grade,nutriscore_score,nova_group,additives_tags,ingredients_text_fr,ingredients_text,compared_to_category,categories_tags,countries_tags,data_quality_errors_tags,image_front_url,obsolete';
const TIMEOUT_MS = 8000;
const MAX_BYTES = 1024 * 1024;
const FOUND_MS = 24 * 60 * 60 * 1000;
const MISSING_MS = 10 * 60 * 1000;
const MAX_KEPT = 500;

type Raw = Record<string, unknown>;
const text = (value: unknown, max = 200): string | null => (typeof value === 'string' ? value.replace(/\p{C}/gu, ' ').trim().slice(0, max) || null : null);
/** Impossible values count as unknown: the journal refuses them (events.ts in packages/core). */
const amount = (value: unknown): number | null => {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
  return n >= 0 && n <= 1000 ? Math.round(n * 100) / 100 : null;
};
const integer = (value: unknown, min: number, max: number): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : null;
/** 'en:Plant-based foods' -> 'plant-based-foods', as pipeline/mizan_pipeline/normalize.py. */
const slug = (tag: string): string =>
  tag
    .replace(/^[a-z]{2,3}:/, '')
    .normalize('NFKD')
    .replace(/\P{ASCII}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const tags = (value: unknown): string[] =>
  Array.isArray(value) ? value.slice(0, 100).flatMap((t) => (typeof t === 'string' && slug(t) ? [slug(t).slice(0, 100)] : [])) : [];

/** The answer of the site as a product of the pack, or null when it can't be used. */
export function toProduct(code: string, answer: unknown): Product | null {
  const raw = (answer as { product?: Raw } | null)?.product;
  if (!raw || typeof raw !== 'object' || raw.obsolete === 'on' || raw.obsolete === true) return null;
  const name = text(raw.product_name_fr) ?? text(raw.product_name) ?? text(raw.product_name_en);
  if (!name) return null;
  const nutriments = (raw.nutriments ?? {}) as Raw;
  const per = (key: string) => amount(nutriments[`${key}_100g`]);
  const grade = typeof raw.nutriscore_grade === 'string' && /^[a-e]$/.test(raw.nutriscore_grade) ? raw.nutriscore_grade : null;
  const image = /\/(front(?:_[a-z]{2})?)\.(\d{1,6})\.\d+\.jpg$/.exec(text(raw.image_front_url, 500) ?? '');
  return {
    code,
    name,
    brand: text(text(raw.brands)?.split(',')[0], 100),
    quantity: text(raw.quantity),
    servingSize: text(raw.serving_size),
    servingG: amount(raw.serving_quantity),
    per100g: {
      kcal: per('energy-kcal'),
      protein: per('proteins'),
      carbs: per('carbohydrates'),
      sugars: per('sugars'),
      fat: per('fat'),
      satFat: per('saturated-fat'),
      fiber: per('fiber'),
      salt: per('salt'),
      fvl: per('fruits-vegetables-legumes-estimate-from-ingredients'),
      alcohol: per('alcohol'),
      polyols: per('polyols'),
    },
    nutriscore: grade ? { grade, points: integer(raw.nutriscore_score, -20, 60) } : null,
    nova: integer(raw.nova_group, 1, 4),
    additives: [...new Set(tags(raw.additives_tags))].sort(),
    category: typeof raw.compared_to_category === 'string' ? slug(raw.compared_to_category) || null : null,
    categories: tags(raw.categories_tags).slice(-5),
    stores: [],
    countries: tags(raw.countries_tags),
    qualityErrors: tags(raw.data_quality_errors_tags),
    image: image ? { key: image[1] as string, rev: Number(image[2]) } : null,
    popularity: 0,
    ingredients: (text(raw.ingredients_text_fr, 1500) ?? text(raw.ingredients_text, 1500))?.replace(/<[^>]*>|[_*]/g, '') || null,
  };
}

export class ProductLookup {
  private readonly kept = new Map<string, { until: number; product: Product | null }>();
  private readonly limit: RateLimiter;

  /** `fetchText`: null when the server may not ask outside. */
  constructor(
    private readonly fetchText: FetchText | null,
    private readonly now: () => number = Date.now,
  ) {
    this.limit = new RateLimiter(20, 60_000, now);
  }

  async product(code: string): Promise<Product | null> {
    // A misread or invented number is never sent.
    if (!this.fetchText || !isValidBarcode(code)) return null;
    const known = this.kept.get(code);
    if (known && known.until > this.now()) return known.product;
    if (this.limit.hit('lookup') > 0) return null;
    let product: Product | null = null;
    try {
      product = toProduct(code, JSON.parse(await this.fetchText(`https://world.openfoodfacts.org/api/v2/product/${code}?fields=${FIELDS}`, MAX_BYTES, TIMEOUT_MS)));
    } catch (error) {
      if (!(error instanceof OutboundError && error.status === 404)) {
        // Not an answer: ask again next time.
        console.error('product lookup failed', error instanceof Error ? error.message : '');
        return null;
      }
    }
    this.kept.delete(code);
    this.kept.set(code, { product, until: this.now() + (product ? FOUND_MS : MISSING_MS) });
    if (this.kept.size > MAX_KEPT) this.kept.delete(this.kept.keys().next().value as string);
    return product;
  }
}
