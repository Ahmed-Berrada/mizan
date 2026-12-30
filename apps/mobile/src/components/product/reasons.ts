import type { HealthScore, Per100g, Product, ScorePart } from '@mizan/core';

import { msg, num, t, tn } from '@/lib/i18n';

/** The nutrient levels of `highlights` in packages/core/src/score.ts, per 100 g. A test keeps them in step. */
export const HIGH = { sugars: 22.5, satFat: 5, fat: 17.5, salt: 1.5 } as const;
export const HIGH_FIBER = 6;
/** Protein is high when it gives at least this share of the energy. */
export const PROTEIN_SHARE = 0.2;

export type Tone = 'bad' | 'poor' | 'good';

export interface Reason {
  key: string;
  title: string;
  word: string;
  amount: string;
  tone: Tone;
  source?: string;
  /** A scale from 0 to twice the mark, only where the score has a mark in grams. */
  gauge?: { value: number; limit: number };
}

export const PART_TITLE: Record<ScorePart['key'], string> = {
  nutrition: msg('Nutrition'),
  additives: msg('Additives'),
  processing: msg('Processing'),
};

const OVER = [
  ['sugars', msg('Sugars'), msg('Too sweet')],
  ['satFat', msg('Saturated fat'), msg('Too much saturated fat')],
  ['fat', msg('Fat'), msg('Too much fat')],
  ['salt', msg('Salt'), msg('Too salty')],
] as const;

const grams = (v: number) => `${num(Math.round(v * 10) / 10)} g`;

function overMarks(n: Per100g): (Reason & { ratio: number })[] {
  return OVER.flatMap(([key, title, word]) => {
    const value = n[key];
    const limit = HIGH[key];
    return value !== null && value > limit ? [{ key, title: t(title), word: t(word), amount: grams(value), tone: 'bad' as const, gauge: { value, limit }, ratio: value / limit }] : [];
  }).sort((a, b) => b.ratio - a.ratio);
}

function goodMarks(n: Per100g): Reason[] {
  const out: Reason[] = [];
  if (n.fiber !== null && n.fiber >= HIGH_FIBER) {
    out.push({ key: 'fiber', title: t('Fibre'), word: t('Lots of fibre'), amount: grams(n.fiber), tone: 'good', gauge: { value: n.fiber, limit: HIGH_FIBER } });
  }
  if (n.protein !== null && n.kcal && n.protein * 4 >= PROTEIN_SHARE * n.kcal) {
    out.push({ key: 'protein', title: t('Protein'), word: t('Lots of protein'), amount: grams(n.protein), tone: 'good' });
  }
  return out;
}

function fullWord(part: ScorePart, product: Product): string {
  if (part.key === 'nutrition') return `Nutri-Score ${product.nutriscore?.grade.toUpperCase() ?? ''}`;
  if (part.key === 'processing') return t('Barely processed');
  return product.additives.length === 0 ? t('No additive') : t('No additive takes points off');
}

/**
 * Why the score is what it is, from what the score itself counts and the nutrient marks.
 * `main` is the two that weigh the most: the nutrition points are shown by the nutrient furthest
 * over its mark when there is one. A nutrient over its mark lowers nothing by itself: it only explains
 * lost nutrition points. When none are lost, it goes to `notes`.
 */
export function scoreReasons(product: Product, health: HealthScore): { lowers: Reason[]; raises: Reason[]; notes: Reason[]; main: Reason[] } {
  const nutrition = health.parts.find((part) => part.key === 'nutrition');
  const lost = nutrition?.deductions.length ?? 0;
  const marked = overMarks(product.per100g);
  const over = lost ? marked : [];
  const good = goodMarks(product.per100g);
  const known = nutrition?.points != null;
  const deductions = health.parts.flatMap((part) =>
    part.deductions.map((d) => ({
      part: part.key,
      points: d.points,
      reason: {
        key: d.reason,
        title: t(PART_TITLE[part.key]),
        word: d.reason,
        amount: tn(d.points, '−{n} point', '−{n} points'),
        tone: d.points * 2 >= part.max ? ('bad' as const) : ('poor' as const),
        source: d.source,
      } satisfies Reason,
    })),
  );
  const raises = [
    ...(known ? good : []),
    ...health.parts
      .filter((part) => part.points === part.max)
      .map((part) => ({ key: part.key, title: t(PART_TITLE[part.key]), word: fullWord(part, product), amount: `${part.points} / ${part.max}`, tone: 'good' as const })),
  ];
  const ranked = [...deductions].sort((a, b) => b.points - a.points);
  const [worst, ...others] = over;
  const shown = ranked.findIndex((d) => d.part === 'nutrition');
  const heavy = ranked.map((d, i) => (i === shown && worst ? worst : d.reason));
  if (shown < 0 && worst) heavy.push(worst);
  const notes = [
    ...(lost ? [] : marked.map(({ key, title, amount }) => ({ key, title, amount, word: t('High, but takes no point off'), tone: 'poor' as const }))),
    ...(known ? [] : good),
  ];
  return { lowers: [...over, ...deductions.map((d) => d.reason)], raises, notes, main: [...heavy, ...others, ...raises, ...notes].slice(0, 2) };
}
