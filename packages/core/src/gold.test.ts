import { describe, expect, it } from 'vitest';

import gold from './__fixtures__/gold.json';
import type { Product } from './product';
import type { CategoryStats } from './quality';
import { healthScore, type ScoreLabel } from './score';

/**
 * Gold set: real Open Food Facts products (snapshot of 2026-11-30) whose verdicts were checked
 * by hand. A change to the scoring that moves one of these must be deliberate.
 * Extend it with products actually bought (docs/DATA-QUALITY.md).
 */
const EXPECTED: Record<string, { label: ScoreLabel; score: number }> = {
  Nutella: { label: 'bad', score: 24 },
  'Coca-Cola Original': { label: 'bad', score: 10 },
  'Coca-Cola Zero': { label: 'poor', score: 38 },
  Evian: { label: 'excellent', score: 100 },
  Skyr: { label: 'excellent', score: 93 },
  'Emmental râpé': { label: 'poor', score: 48 },
  'Beurre doux': { label: 'bad', score: 24 },
  'Huile olive vierge': { label: 'excellent', score: 82 },
  'HARRYS Pain de mie': { label: 'excellent', score: 100 },
  'Special K Classic': { label: 'good', score: 63 },
  Chocapic: { label: 'good', score: 69 },
  // No NOVA and no additive listed: ingredients unknown, so only the Nutri-Score E counts.
  Prince: { label: 'bad', score: 0 },
  Oreo: { label: 'bad', score: 20 },
  Pringles: { label: 'poor', score: 38 },
  'Thon au naturel': { label: 'excellent', score: 93 },
  'Barilla pates coquillettes bio 500g': { label: 'excellent', score: 85 },
  Lentilles: { label: 'good', score: 70 },
  'Pizza surgelée Royale': { label: 'good', score: 50 },
  'Ketchup Heinze': { label: 'poor', score: 40 },
  Mayonnaise: { label: 'bad', score: 24 },
  AMANDES: { label: 'excellent', score: 100 },
  'Chocolat Noir 70%': { label: 'poor', score: 37 },
  'Kinder bueno': { label: 'bad', score: 22 },
  'Red Bull': { label: 'bad', score: 21 },
  'Galettes riz sésame': { label: 'excellent', score: 78 },
};

const items = gold as unknown as { product: Product; stats: CategoryStats }[];

describe('gold set', () => {
  it.each(items.filter((i) => EXPECTED[i.product.name]).map((i) => [i.product.name, i] as const))('%s', (_name, item) => {
    const h = healthScore(item.product, item.stats);
    expect({ label: h.label, score: h.score }).toEqual(EXPECTED[item.product.name]);
  });

  it('marks partial data honestly', () => {
    const bread = items.find((i) => i.product.name === 'HARRYS Pain de mie');
    expect(bread && healthScore(bread.product, bread.stats)).toMatchObject({ missing: ['additives', 'processing'], confidence: 'medium' });
  });

  it('covers most of the set', () => {
    expect(items.filter((i) => EXPECTED[i.product.name]).length).toBeGreaterThanOrEqual(25);
  });
});
