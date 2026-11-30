import { describe, expect, it } from 'vitest';

import { checkProduct, expectedKcal } from './quality';
import { makeProduct } from './testing';

const codes = (p: Parameters<typeof checkProduct>[0]) => checkProduct(p).issues.map((i) => i.code);

describe('checkProduct', () => {
  it('trusts consistent data', () => {
    // 4*5 + 4*15 + 9*2 + 2*1 = 100
    const report = checkProduct(makeProduct());
    expect(report).toMatchObject({ confidence: 'high', issues: [], kcal: 100, kcalCorrected: false });
  });

  it('flags energy that does not match the macros', () => {
    expect(codes(makeProduct({ per100g: { kcal: 300 } }))).toEqual(['energy_mismatch']);
    expect(checkProduct(makeProduct({ per100g: { kcal: 300 } })).confidence).toBe('low');
  });

  it('accounts for alcohol before flagging a mismatch', () => {
    // Beer: 4*0.5 + 4*3.5 + 0 + 7*3.9 ≈ 43 kcal
    const beer = makeProduct({ per100g: { kcal: 43, protein: 0.5, carbs: 3.5, fat: 0, fiber: 0, alcohol: 3.9 } });
    expect(codes(beer)).toEqual([]);
  });

  it('corrects kJ typed as kcal, and says so', () => {
    const report = checkProduct(makeProduct({ per100g: { kcal: 418.4 } }));
    expect(report).toMatchObject({ kcal: 100, kcalCorrected: true, confidence: 'medium' });
    expect(report.issues[0]?.code).toBe('energy_looks_like_kj');
  });

  it('flags impossible values', () => {
    expect(codes(makeProduct({ per100g: { kcal: 990, protein: 0, carbs: 0, fat: 110, fiber: 0, salt: 0 } }))).toEqual(
      expect.arrayContaining(['energy_over_max', 'macros_over_100g']),
    );
    expect(codes(makeProduct({ per100g: { sugars: 30 } }))).toContain('sugars_over_carbs');
    expect(codes(makeProduct({ per100g: { satFat: 5 } }))).toContain('sat_fat_over_fat');
    expect(codes(makeProduct({ per100g: { kcal: 200, protein: 0, carbs: 0, fat: 0, fiber: 0 } }))).toContain('energy_without_macros');
    expect(codes(makeProduct({ per100g: { salt: -1 } }))).toContain('negative_value');
  });

  it('treats missing data as missing, not as zero', () => {
    const report = checkProduct(makeProduct({ per100g: { kcal: null, fat: null } }));
    expect(report.issues.map((i) => i.code)).toEqual(['missing_energy', 'missing_macros']);
    expect(expectedKcal(makeProduct({ per100g: { fat: null } }).per100g)).toBeNull();
  });

  it('adds Open Food Facts flags as a single minor issue', () => {
    const report = checkProduct(makeProduct({ qualityErrors: ['nutrition-value-total-over-105'] }));
    expect(report.confidence).toBe('medium');
    expect(report.issues.map((i) => i.code)).toEqual(['off_error']);
  });
});

describe('category outliers', () => {
  const spreads = { kcal: { n: 300, median: 540, mad: 15 }, sugars: { n: 300, median: 55, mad: 4 } };

  it('flags values implausible for the category as a minor issue', () => {
    const fake = makeProduct({ per100g: { kcal: 545, protein: 6, carbs: 58, sugars: 5, fat: 31, fiber: 3, satFat: 10 } });
    const report = checkProduct(fake, spreads);
    expect(report.issues.map((i) => i.code)).toContain('category_outlier');
    expect(report.issues.find((i) => i.code === 'category_outlier')?.message).toContain('sugars 5 vs 55 typical');
  });

  it('leaves typical products alone', () => {
    const typical = makeProduct({ per100g: { kcal: 539, protein: 6.3, carbs: 57.5, sugars: 56.3, fat: 30.9, fiber: 0, satFat: 10.6 } });
    expect(checkProduct(typical, spreads).issues).toEqual([]);
  });
});

describe('duplicate consensus', () => {
  const consensus = { n: 16, kcal: 42, sugars: 10.6, fat: 0, satFat: 0, salt: 0, protein: 0 };
  const cola = (sugars: number) =>
    makeProduct({ consensus, per100g: { kcal: 42, protein: 0, carbs: 10.6, sugars, fat: 0, fiber: 0, satFat: 0, salt: 0 } });

  it('flags an entry that disagrees with its duplicates', () => {
    const report = checkProduct(cola(0));
    expect(report.confidence).toBe('low');
    expect(report.issues.map((i) => i.message).join()).toContain('sugars 0 vs 10.6');
  });

  it('accepts entries that agree, and values I corrected myself', () => {
    expect(checkProduct(cola(10.6)).issues).toEqual([]);
    expect(checkProduct({ ...cola(0), corrected: ['sugars'] }).issues).toEqual([]);
  });
});
