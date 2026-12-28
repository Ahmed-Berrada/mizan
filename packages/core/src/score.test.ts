import { describe, expect, it } from 'vitest';

import { additiveInfo, healthScore, labelFor } from './score';
import { makeProduct } from './testing';

describe('healthScore', () => {
  it('gives 100 to a clean, minimally processed, grade-A product', () => {
    expect(healthScore(makeProduct())).toMatchObject({ score: 100, label: 'excellent', confidence: 'high', missing: [] });
  });

  it('explains every deduction and the parts add up', () => {
    const s = healthScore(makeProduct({ nutriscore: { grade: 'c', points: 5 }, nova: 4 }));
    // nutrition 30/60 + additives 25/25 + processing 0/15 = 55
    expect(s.score).toBe(55);
    const reasons = s.parts.flatMap((p) => p.deductions.map((d) => d.reason));
    expect(reasons).toEqual(['Nutri-Score C', 'NOVA 4: ultra-processed food']);
    const lost = s.parts.flatMap((p) => p.deductions).reduce((a, d) => a + d.points, 0);
    expect(lost).toBe(100 - 55);
  });

  it('caps the additive part when a high-risk additive is present', () => {
    expect(additiveInfo('e250')?.risk).toBe('high');
    const s = healthScore(makeProduct({ additives: ['e250'] }));
    expect(s.parts.find((p) => p.key === 'additives')?.points).toBe(10);
    expect(s.score).toBe(85);
  });

  it('rescales and lowers confidence when NOVA is missing', () => {
    const s = healthScore(makeProduct({ nutriscore: { grade: 'b', points: 1 }, nova: null, additives: ['e122'] }));
    // (45 + 25) / 85 = 82.4 → 82
    expect(s).toMatchObject({ score: 82, guaranteed: 70, missing: ['processing'], confidence: 'medium' });
  });

  it("doesn't read an unknown ingredient list as no additives", () => {
    const s = healthScore(makeProduct({ nutriscore: { grade: 'b', points: 1 }, nova: null }));
    expect(s.parts.find((p) => p.key === 'additives')?.points).toBeNull();
    expect(s).toMatchObject({ score: 75, guaranteed: 45, missing: ['additives', 'processing'], confidence: 'medium' });
    // NOVA known: the ingredients were read, so an empty list means none.
    expect(healthScore(makeProduct({ additives: [], nova: 3 })).missing).toEqual([]);
  });

  it('flags the score as stale when I corrected a nutrient the Nutri-Score uses', () => {
    const s = healthScore(makeProduct({ corrected: ['sugars', 'carbs'] }));
    expect(s.confidence).toBe('low');
    expect(s.stale?.nutrients).toEqual(['sugars']);
    expect(s.stale?.reason).toContain('sugars');
    expect(healthScore(makeProduct({ corrected: ['carbs'] }))).toMatchObject({ stale: null, confidence: 'high' });
    expect(healthScore(makeProduct())).toMatchObject({ stale: null, guaranteed: 100 });
    expect(healthScore(makeProduct({ nutriscore: null, corrected: ['sugars'] }))).toMatchObject({ stale: null, guaranteed: null });
  });

  it('refuses to score without nutrition data', () => {
    expect(healthScore(makeProduct({ nutriscore: null }))).toMatchObject({ score: null, label: null, confidence: 'low' });
  });

  it('marks scores built on bad data as low confidence', () => {
    expect(healthScore(makeProduct({ per100g: { kcal: 300 } })).confidence).toBe('low');
  });

  it('lists notable nutrient levels', () => {
    const s = healthScore(makeProduct({ per100g: { kcal: 539, protein: 6.3, carbs: 57.5, sugars: 56.3, fat: 30.9, satFat: 10.6, fiber: 0, salt: 0.1 } }));
    expect(s.highlights).toEqual(['High in sugars (56.3 g/100 g)', 'High in saturated fat (10.6 g/100 g)', 'High in fat (30.9 g/100 g)']);
  });

  it('caps grade D and E foods whatever their additives and processing', () => {
    const e = healthScore(makeProduct({ nutriscore: { grade: 'e', points: 26 }, nova: 3 }));
    // 0 + 25 + 8 = 33 → capped at 24
    expect(e.score).toBe(24);
    expect(e.parts[0]?.deductions.at(-1)?.reason).toBe("Capped: Nutri-Score E can't score above 24");
    expect(healthScore(makeProduct({ nutriscore: { grade: 'd', points: 12 } })).score).toBe(49);
  });

  it('labels bands', () => {
    expect([90, 60, 30, 10].map(labelFor)).toEqual(['excellent', 'good', 'poor', 'bad']);
  });
});
