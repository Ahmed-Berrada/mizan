import { t } from './i18n';
import type { Product } from './product';
import type { CategoryStats } from './quality';
import { healthScore, type HealthScore } from './score';

/**
 * Better alternatives to a product, from candidates in the same category.
 * Health comes first, counting only what the data proves (`guaranteed`), so a product never
 * gains from missing data. Macro similarity only decides between products within 5 points, so
 * a swap stays realistic (a yoghurt for a yoghurt, not for water).
 */
export interface RankedAlternative {
  product: Product;
  health: HealthScore;
  similarity: number;
  reasons: string[];
}

export interface AlternativeOptions {
  /** Only products sold at this canonical store (e.g. 'lidl'). */
  store?: string;
  /** Minimum score improvement worth suggesting. */
  minGain?: number;
  limit?: number;
  /** Category statistics, to catch implausible candidates. */
  stats?: CategoryStats;
}

/** 0–1, 1 = same macro profile. Distance over kcal/100 and protein, carbs, fat /10 (per 100 g). */
export function macroSimilarity(a: Product, b: Product): number {
  const v = (p: Product) => [
    (p.per100g.kcal ?? 0) / 100,
    (p.per100g.protein ?? 0) / 10,
    (p.per100g.carbs ?? 0) / 10,
    (p.per100g.fat ?? 0) / 10,
  ];
  const [x, y] = [v(a), v(b)];
  const d = Math.sqrt(x.reduce((s, xi, i) => s + (xi - (y[i] ?? 0)) ** 2, 0));
  return 1 / (1 + d);
}

function reasonsFor(target: Product, targetScore: number, alt: Product, altHealth: HealthScore, store?: string): string[] {
  const out = [t('+{n} points', { n: (altHealth.score ?? 0) - targetScore })];
  const was = target.per100g;
  const a = alt.per100g;
  const less = (tv: number | null, av: number | null, what: () => string, min: number) => {
    if (tv !== null && av !== null && tv - av >= min) out.push(what());
  };
  less(was.sugars, a.sugars, () => t('less sugar'), 3);
  less(was.satFat, a.satFat, () => t('less saturated fat'), 1);
  less(was.salt, a.salt, () => t('less salt'), 0.3);
  if (was.protein !== null && a.protein !== null && a.protein - was.protein >= 3) out.push(t('more protein'));
  if (target.nova === 4 && alt.nova !== null && alt.nova < 4) out.push(t('not ultra-processed'));
  if (target.additives.length > alt.additives.length) out.push(t('fewer additives'));
  if (store && alt.stores.includes(store)) out.push(t('at {store}', { store }));
  return out;
}

/** Scores this close are a tie: similarity decides. */
const TIE_POINTS = 5;

/** Among equally similar products: the best documented, then the best score, then the best known. */
function compareTied(a: RankedAlternative, b: RankedAlternative): number {
  return (
    b.similarity - a.similarity ||
    a.health.missing.length - b.health.missing.length ||
    (b.health.guaranteed ?? 0) - (a.health.guaranteed ?? 0) ||
    Number(b.health.confidence === 'high') - Number(a.health.confidence === 'high') ||
    b.product.popularity - a.product.popularity
  );
}

export function rankAlternatives(target: Product, candidates: Product[], options: AlternativeOptions = {}): RankedAlternative[] {
  const { store, minGain = 5, limit = 10, stats } = options;
  const targetScore = healthScore(target, stats).score;
  if (targetScore === null) return [];

  const seen = new Set<string>([target.code]);
  const pool: RankedAlternative[] = [];
  for (const product of candidates) {
    if (seen.has(product.code)) continue;
    seen.add(product.code);
    if (store && !product.stores.includes(store)) continue;
    // Suggestions must be real, findable products with trustworthy data.
    if (!product.brand) continue;
    const health = healthScore(product, stats);
    if (health.guaranteed === null || health.confidence === 'low') continue;
    const unusual = health.quality.issues.some((i) => i.code === 'category_outlier');
    if (unusual && product.popularity < 5) continue;
    if (health.guaranteed - targetScore < minGain) continue;
    const similarity = macroSimilarity(target, product);
    pool.push({ product, health, similarity, reasons: reasonsFor(target, targetScore, product, health, store) });
  }

  // Each step takes the most similar product among those within 5 points of the best one left,
  // so nothing is ever placed above a product that beats it by more than that.
  const points = (r: RankedAlternative) => r.health.guaranteed ?? 0;
  const ranked: RankedAlternative[] = [];
  while (pool.length > 0 && ranked.length < limit) {
    const best = Math.max(...pool.map(points));
    const next = pool.filter((r) => best - points(r) <= TIE_POINTS).sort(compareTied)[0] as RankedAlternative;
    ranked.push(next);
    pool.splice(pool.indexOf(next), 1);
  }
  return ranked;
}
