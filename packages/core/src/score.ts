import { language, num, t } from './i18n';
import additivesTable from './data/additives.json';
import type { Per100g, Product } from './product';
import { checkProduct, type CategoryStats, type Confidence, type QualityReport } from './quality';

/** Health score: see docs/SCORING.md. Same for everyone, every point explained. */

export type AdditiveRisk = 'high' | 'moderate' | 'none' | 'unknown';

export interface AdditiveInfo {
  name: string;
  nameFr: string | null;
  classes: string[];
  risk: AdditiveRisk;
  efsaUrl: string | null;
}

const ADDITIVES = additivesTable as Record<string, AdditiveInfo>;

export function additiveInfo(code: string): AdditiveInfo | null {
  return ADDITIVES[code] ?? null;
}

export type PartKey = 'nutrition' | 'additives' | 'processing';

export interface Deduction {
  points: number;
  reason: string;
  source?: string;
}

export interface ScorePart {
  key: PartKey;
  max: number;
  /** null when the data needed for this part is missing. */
  points: number | null;
  deductions: Deduction[];
}

export type ScoreLabel = 'excellent' | 'good' | 'poor' | 'bad';

export interface StaleScore {
  /** Corrected nutrients that the Nutri-Score depends on. */
  nutrients: (keyof Per100g)[];
  /** Ready to display. */
  reason: string;
}

export interface HealthScore {
  /** 0–100, or null when there isn't enough data to judge the product. */
  score: number | null;
  /**
   * The score if every missing part were worth 0: what the data proves. Rankings use it, so a
   * product never gains from being poorly documented. Same as `score` when nothing is missing.
   */
  guaranteed: number | null;
  /** Set when the score rests on values I have since corrected from the label. */
  stale: StaleScore | null;
  label: ScoreLabel | null;
  /** Parts that could not be computed; the score is rescaled over the others. */
  missing: PartKey[];
  parts: ScorePart[];
  /** Notable nutrient levels (FSA/UK traffic-light thresholds), for information only. */
  highlights: string[];
  confidence: Confidence;
  quality: QualityReport;
}

export const PART_MAX: Record<PartKey, number> = { nutrition: 60, additives: 25, processing: 15 };

const NUTRISCORE_SOURCE = 'https://www.santepubliquefrance.fr/en/nutri-score';
const NOVA_SOURCE = 'https://world.openfoodfacts.org/nova';
const GRADE_POINTS: Record<string, number> = { a: 60, b: 45, c: 30, d: 15, e: 0 };
/** Highest total score allowed per Nutri-Score grade. */
const GRADE_CAP: Record<string, number> = { d: 49, e: 24 };
const NOVA_POINTS: Record<number, number> = { 1: 15, 2: 12, 3: 8, 4: 0 };
function novaName(nova: number): string {
  if (nova === 1) return t('unprocessed or minimally processed');
  if (nova === 2) return t('processed culinary ingredient');
  if (nova === 3) return t('processed food');
  return t('ultra-processed food');
}

function nutritionPart(product: Product): ScorePart {
  const grade = product.nutriscore?.grade;
  const points = grade ? GRADE_POINTS[grade] : undefined;
  if (points === undefined) return { key: 'nutrition', max: 60, points: null, deductions: [] };
  const lost = 60 - points;
  return {
    key: 'nutrition',
    max: 60,
    points,
    deductions: lost > 0 ? [{ points: lost, reason: `Nutri-Score ${grade?.toUpperCase()}`, source: NUTRISCORE_SOURCE }] : [],
  };
}

/**
 * An empty additive list only means "none" when the ingredients were read. Open Food Facts
 * derives both additives and NOVA from them, so a NOVA group is the proof.
 */
function additivesKnown(product: Product): boolean {
  return product.additives.length > 0 || product.nova !== null;
}

function additivesPart(product: Product): ScorePart {
  if (!additivesKnown(product)) return { key: 'additives', max: 25, points: null, deductions: [] };
  if (product.additives.length === 0) return { key: 'additives', max: 25, points: 25, deductions: [] };
  const deductions: Deduction[] = [];
  let unknownLost = 0;
  let anyHigh = false;
  for (const code of product.additives) {
    const info = additiveInfo(code);
    const label = (language() === 'fr' ? (info?.nameFr ?? info?.name) : info?.name) ?? code.toUpperCase();
    const source = info?.efsaUrl ?? undefined;
    const risk = info?.risk ?? 'unknown';
    if (risk === 'high') {
      anyHigh = true;
      deductions.push({ points: 15, reason: t('{label}: high risk of overexposure (EFSA)', { label }), source });
    } else if (risk === 'moderate') {
      deductions.push({ points: 6, reason: t('{label}: moderate risk of overexposure (EFSA)', { label }), source });
    } else if (risk === 'unknown' && unknownLost < 5) {
      unknownLost += 1;
      deductions.push({ points: 1, reason: t('{label}: no EFSA overexposure assessment', { label }) });
    }
  }
  let points = Math.max(0, 25 - deductions.reduce((s, d) => s + d.points, 0));
  if (anyHigh && points > 10) {
    deductions.push({ points: points - 10, reason: t('Capped: contains a high-risk additive') });
    points = 10;
  }
  return { key: 'additives', max: 25, points, deductions };
}

function processingPart(product: Product): ScorePart {
  const nova = product.nova;
  const points = nova ? NOVA_POINTS[nova] : undefined;
  if (nova === null || points === undefined) return { key: 'processing', max: 15, points: null, deductions: [] };
  const lost = 15 - points;
  return {
    key: 'processing',
    max: 15,
    points,
    deductions: lost > 0 ? [{ points: lost, reason: t('NOVA {nova}: {name}', { nova, name: novaName(nova) }), source: NOVA_SOURCE }] : [],
  };
}

/** Nutrients used by the Nutri-Score (fat counts for oils, fats and nuts), as named to me. */
const NUTRISCORE_INPUTS: Partial<Record<keyof Per100g, () => string>> = {
  kcal: () => t('energy'),
  sugars: () => t('sugars'),
  fat: () => t('fat'),
  satFat: () => t('saturated fat'),
  salt: () => t('salt'),
  protein: () => t('protein'),
  fiber: () => t('fibre'),
  fvl: () => t('fruit and vegetables'),
};

/**
 * The Nutri-Score comes ready-made from the source. It isn't recomputed after a correction:
 * the 2023 algorithm needs the food type, sweeteners and fruit share, which aren't reliable here.
 */
function staleScore(product: Product): StaleScore | null {
  const nutrients = (product.corrected ?? []).filter((k) => NUTRISCORE_INPUTS[k]);
  if (!product.nutriscore || nutrients.length === 0) return null;
  const names = nutrients.map((k) => NUTRISCORE_INPUTS[k]?.()).join(', ');
  return { nutrients, reason: t('You corrected {names}: the Nutri-Score behind this score still uses the old values.', { names }) };
}

function highlights(product: Product): string[] {
  const n = product.per100g;
  const out: string[] = [];
  const high = (v: number | null, limit: number, what: () => string) => {
    if (v !== null && v > limit) out.push(t('High in {what} ({v} g/100 g)', { what: what(), v: num(v) }));
  };
  high(n.sugars, 22.5, () => t('sugars'));
  high(n.satFat, 5, () => t('saturated fat'));
  high(n.fat, 17.5, () => t('fat'));
  high(n.salt, 1.5, () => t('salt'));
  if (n.fiber !== null && n.fiber >= 6) out.push(t('High in fibre ({v} g/100 g)', { v: num(n.fiber) }));
  if (n.protein !== null && n.kcal && n.protein * 4 >= 0.2 * n.kcal) out.push(t('High in protein ({v} g/100 g)', { v: num(n.protein) }));
  return out;
}

export function labelFor(score: number): ScoreLabel {
  if (score >= 75) return 'excellent';
  if (score >= 50) return 'good';
  if (score >= 25) return 'poor';
  return 'bad';
}

export function healthScore(product: Product, stats?: CategoryStats): HealthScore {
  const quality = checkProduct(product, stats);
  const parts = [nutritionPart(product), additivesPart(product), processingPart(product)];
  const missing = parts.filter((p) => p.points === null).map((p) => p.key);
  const base = { parts, missing, highlights: highlights(product), quality, stale: staleScore(product) };

  // Without nutrition there is nothing meaningful to say.
  if (missing.includes('nutrition')) return { ...base, score: null, guaranteed: null, label: null, confidence: 'low' };

  const available = parts.filter((p) => p.points !== null);
  const earned = available.reduce((s, p) => s + (p.points ?? 0), 0);
  const max = available.reduce((s, p) => s + p.max, 0);
  let score = Math.round((earned / max) * 100);
  // Good additives/processing can't make a nutritionally poor food look good.
  const grade = product.nutriscore?.grade;
  const cap = grade ? GRADE_CAP[grade] : undefined;
  if (cap !== undefined && score > cap) {
    parts[0]?.deductions.push({ points: score - cap, reason: t("Capped: Nutri-Score {grade} can't score above {cap}", { grade: grade?.toUpperCase() ?? '', cap }) });
    score = cap;
  }
  const guaranteed = Math.min(score, earned);
  const confidence: Confidence =
    quality.confidence === 'low' || base.stale ? 'low' : quality.confidence === 'medium' || missing.length > 0 ? 'medium' : 'high';
  return { ...base, score, guaranteed, label: labelFor(score), confidence };
}
