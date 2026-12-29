import { num, t } from './i18n';
import type { Per100g, Product } from './product';

/**
 * Data-quality checks on product data (see docs/DATA-QUALITY.md). Pure and deterministic:
 * the same product always gets the same verdict, with every issue listed.
 */
export type QualityIssueCode =
  | 'missing_energy'
  | 'energy_from_macros'
  | 'estimated_from_similar'
  | 'missing_macros'
  | 'energy_mismatch'
  | 'energy_looks_like_kj'
  | 'alcohol_unknown'
  | 'energy_over_max'
  | 'macros_over_100g'
  | 'sugars_over_carbs'
  | 'sat_fat_over_fat'
  | 'energy_without_macros'
  | 'negative_value'
  | 'off_error'
  | 'category_outlier'
  | 'disagrees_with_duplicates';

export type Severity = 'minor' | 'major';
export type Confidence = 'high' | 'medium' | 'low';

export interface QualityIssue {
  code: QualityIssueCode;
  severity: Severity;
  message: string;
}

export interface QualityReport {
  confidence: Confidence;
  issues: QualityIssue[];
  /** Calories to use: corrected when the fix is unambiguous (kJ typed as kcal), else as given. */
  kcal: number | null;
  /** True when `kcal` differs from the source value. */
  kcalCorrected: boolean;
}

/** Robust statistics of one nutrient within a product's comparison category (from the pipeline). */
export interface NutrientStats {
  n: number;
  median: number;
  mad: number;
}
export type CategoryStats = Partial<Record<'kcal' | 'sugars' | 'fat' | 'satFat' | 'salt' | 'protein', NutrientStats>>;

/** A value is unusual when it is > 4 robust SDs from the category median AND far in absolute terms. */
const OUTLIER_Z = 4;
const OUTLIER_MIN_DIFF: Record<keyof CategoryStats, number> = {
  kcal: 120,
  sugars: 15,
  fat: 12,
  satFat: 6,
  salt: 1.2,
  protein: 8,
};
const NUTRIENT_NAME: Record<keyof CategoryStats, () => string> = {
  kcal: () => t('energy'),
  sugars: () => t('sugars'),
  fat: () => t('fat'),
  satFat: () => t('saturated fat'),
  salt: () => t('salt'),
  protein: () => t('protein'),
};

/** Nutrients that are implausible for the category, e.g. a hazelnut spread with almost no sugar. */
export function categoryOutliers(n: Per100g, stats: CategoryStats): string[] {
  const out: string[] = [];
  for (const key of Object.keys(OUTLIER_MIN_DIFF) as (keyof CategoryStats)[]) {
    const s = stats[key];
    const value = n[key];
    if (!s || value === null) continue;
    const diff = Math.abs(value - s.median);
    const robustSd = 1.4826 * s.mad;
    if (diff > OUTLIER_MIN_DIFF[key] && (robustSd === 0 || diff / robustSd > OUTLIER_Z)) {
      out.push(t('{name} {value} vs {median} typical', { name: NUTRIENT_NAME[key](), value: num(value), median: num(s.median) }));
    }
  }
  return out;
}

/** Absolute tolerance per nutrient before an entry disagrees with its duplicates. */
const CONSENSUS_TOLERANCE = { kcal: 40, sugars: 5, fat: 5, satFat: 3, salt: 0.5, protein: 5 } as const;

const KJ_PER_KCAL = 4.184;
/** Pure fat is ~900 kcal/100 g; allow a little rounding. */
const MAX_KCAL = 905;

/** Atwater energy from macros, including alcohol (7 kcal/g) and polyols (2.4 kcal/g). */
export function expectedKcal(n: Per100g): number | null {
  if (n.protein === null || n.carbs === null || n.fat === null) return null;
  return (
    4 * n.protein +
    4 * n.carbs +
    9 * n.fat +
    2 * (n.fiber ?? 0) +
    7 * (n.alcohol ?? 0) +
    2.4 * (n.polyols ?? 0) -
    // Polyols are often counted inside carbohydrates already; avoid double counting.
    4 * Math.min(n.polyols ?? 0, n.carbs)
  );
}

/** % by volume → grams. The source mixes both: Open Food Facts gives % vol, USDA and CIQUAL grams. */
const ETHANOL_DENSITY = 0.789;

const NON_ALCOHOLIC = /non-alcoholic|alcohol-free|without-alcohol|sans-alcool/;
const ALCOHOLIC =
  /(^|-)(alcoholic|beers?|bieres?|ales?|lagers?|stouts?|ipa|wines?|vins?|champagnes?|prosecco|cava|ciders?|cidres?|spirits?|liquors?|liqueurs?|eaux-de-vie|vodkas?|gins?|rums?|whisk(y|ey|ies|eys)|bourbons?|cognacs?|armagnacs?|brand(y|ies)|tequilas?|mezcals?|vermouths?|pastis|sake|grappa|calvados)(-|$)/;
const ALCOHOL_FLAVOURED = /vinegar|ginger-beer|root-beer|sauce|chocolate|bonbon|cand(y|ies)|-in-|mustard|vin-?aigre|ice-cream|cake/;

/** true/false when the categories settle it, null when they say nothing. */
function isAlcoholicDrink(categories: string[]): boolean | null {
  if (categories.some((c) => NON_ALCOHOLIC.test(c))) return false;
  return categories.some((c) => ALCOHOLIC.test(c) && !ALCOHOL_FLAVOURED.test(c)) ? true : null;
}

const issue = (code: QualityIssueCode, severity: Severity, message: string): QualityIssue => ({
  code,
  severity,
  message,
});

export function checkProduct(
  product: Pick<Product, 'per100g' | 'qualityErrors' | 'consensus' | 'corrected' | 'filled'> & Partial<Pick<Product, 'category' | 'categories'>>,
  stats?: CategoryStats,
): QualityReport {
  const n = product.per100g;
  const issues: QualityIssue[] = [];
  let kcal = n.kcal;
  let kcalCorrected = false;

  const values = Object.values(n).filter((v): v is number => v !== null);
  if (values.some((v) => v < 0)) issues.push(issue('negative_value', 'major', t('A nutrient value is negative.')));

  if (product.filled?.from === 'macros') issues.push(issue('energy_from_macros', 'minor', t('Calories were missing: worked out from protein, carbohydrates and fat.')));
  if (product.filled?.from === 'similar') {
    issues.push(issue('estimated_from_similar', 'major', t('The label isn’t filled in: values estimated from {n} similar products.', { n: product.filled.n })));
  }

  if (n.kcal === null) issues.push(issue('missing_energy', 'major', t('Energy (kcal) is missing.')));
  if (n.protein === null || n.carbs === null || n.fat === null) {
    issues.push(issue('missing_macros', 'major', t('Protein, carbohydrates or fat is missing.')));
  }

  const expected = expectedKcal(n);
  if (n.kcal !== null && expected !== null) {
    const given = n.kcal;
    const alcohol = n.alcohol ?? 0;
    // Alcohol may be in grams or in % by volume: any energy between the two readings is fine.
    const lowest = expected - 7 * alcohol * (1 - ETHANOL_DENSITY);
    const off = given > expected ? given - expected : Math.max(0, lowest - given);
    const mismatch = off > Math.max(40, 0.2 * given);
    const looksLikeKj = given > 60 && [expected, lowest].some((e) => Math.abs(given - KJ_PER_KCAL * e) < 0.05 * given);

    // Missing alcohol (7 kcal/g, 79 g at most) can look exactly like kJ typed as kcal.
    const alcoholic = isAlcoholicDrink([product.category ?? '', ...(product.categories ?? [])]);
    const fewMacros = (n.protein ?? 0) + (n.carbs ?? 0) + (n.fat ?? 0) < 10;
    const alcoholMissing = alcoholic ? alcohol === 0 : alcoholic === null && n.alcohol === null && fewMacros;
    const alcoholCouldExplain = alcoholMissing && given > expected && given - expected <= 7 * 79;

    if (alcoholic && alcoholCouldExplain && (mismatch || looksLikeKj)) {
      issues.push(issue('alcohol_unknown', 'minor', t("Alcohol content is missing, so the energy can't be checked.")));
    } else if (looksLikeKj && !alcoholCouldExplain) {
      kcal = Math.round((given / KJ_PER_KCAL) * 10) / 10;
      kcalCorrected = true;
      issues.push(
        issue('energy_looks_like_kj', 'minor', t('Energy looks like kJ entered as kcal; using {kcal} kcal.', { kcal: num(kcal) })),
      );
    } else if (n.kcal > 20 && alcohol === 0 && n.protein === 0 && n.carbs === 0 && n.fat === 0) {
      issues.push(issue('energy_without_macros', 'major', t('Energy is given but all macros are zero.')));
    } else if (mismatch) {
      issues.push(
        issue(
          'energy_mismatch',
          'major',
          `${t("Energy ({kcal} kcal) doesn't match the macros (≈{expected} kcal).", { kcal: num(n.kcal), expected: num(Math.round(expected)) })}${alcoholCouldExplain ? ` ${t('Missing alcohol could explain it.')}` : ''}`,
        ),
      );
    }
  }

  if (kcal !== null && kcal > MAX_KCAL) {
    issues.push(issue('energy_over_max', 'major', t('Energy above {max} kcal per 100 g is impossible.', { max: num(MAX_KCAL) })));
  }

  const mass = (n.protein ?? 0) + (n.carbs ?? 0) + (n.fat ?? 0) + (n.fiber ?? 0) + (n.salt ?? 0);
  if (mass > 105) issues.push(issue('macros_over_100g', 'major', t('Nutrients add up to {mass} g per 100 g.', { mass: num(Math.round(mass)) })));
  if (n.sugars !== null && n.carbs !== null && n.sugars > n.carbs + 0.5) {
    issues.push(issue('sugars_over_carbs', 'major', t('Sugars are higher than total carbohydrates.')));
  }
  if (n.satFat !== null && n.fat !== null && n.satFat > n.fat + 0.5) {
    issues.push(issue('sat_fat_over_fat', 'major', t('Saturated fat is higher than total fat.')));
  }

  // Duplicates of the same product disagree: strong evidence of a data-entry error. Values I
  // corrected myself from the label are trusted over the crowd.
  const fixed = new Set(product.corrected ?? []);
  const consensus = product.consensus;
  if (consensus && consensus.n >= 3) {
    const off: string[] = [];
    for (const key of Object.keys(CONSENSUS_TOLERANCE) as (keyof typeof CONSENSUS_TOLERANCE)[]) {
      const median = consensus[key];
      const value = n[key];
      if (median === null || value === null || fixed.has(key)) continue;
      if (Math.abs(value - median) > Math.max(CONSENSUS_TOLERANCE[key], 0.25 * median)) {
        off.push(t('{name} {value} vs {median}', { name: NUTRIENT_NAME[key](), value: num(value), median: num(median) }));
      }
    }
    if (off.length > 0) {
      issues.push(
        issue('disagrees_with_duplicates', 'major', t('Other entries of this product say otherwise ({values}, {n} entries).', { values: off.join(t('; ')), n: consensus.n })),
      );
    }
  }

  // Unusual for the category: could be a genuinely different recipe or a data error, so it's
  // only a minor issue here; alternatives treat it with extra caution.
  const outliers = stats ? categoryOutliers(n, stats) : [];
  if (outliers.length > 0) {
    issues.push(issue('category_outlier', 'minor', t('Unusual for its category: {values}. Check the label.', { values: outliers.join(t('; ')) })));
  }

  // OFF flags that our own rules don't already cover add one issue (not one per tag).
  if (product.qualityErrors.length > 0 && !issues.some((i) => i.severity === 'major')) {
    issues.push(issue('off_error', 'minor', t('Open Food Facts flags: {flags}.', { flags: product.qualityErrors.join(', ') })));
  }

  const majors = issues.filter((i) => i.severity === 'major').length;
  const confidence: Confidence = majors > 0 ? 'low' : issues.length > 0 ? 'medium' : 'high';
  return { confidence, issues, kcal, kcalCorrected };
}
