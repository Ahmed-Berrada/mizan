import { describe, expect, it } from 'vitest';

import { macroSimilarity, rankAlternatives } from './alternatives';
import { makeProduct } from './testing';

const target = makeProduct({
  code: '1',
  nutriscore: { grade: 'd', points: 12 },
  nova: 4,
  additives: ['e250'],
  per100g: { kcal: 200, protein: 3, carbs: 30, sugars: 20, fat: 7.5, fiber: 1, satFat: 4, salt: 0.5 },
});

describe('rankAlternatives', () => {
  it('only suggests clearly better, trustworthy products, best first', () => {
    const better = makeProduct({ code: '2', per100g: { kcal: 190, protein: 6, carbs: 28, sugars: 8, fat: 6, fiber: 1, satFat: 1 } });
    const barelyBetter = makeProduct({ code: '3', nutriscore: { grade: 'd', points: 11 }, nova: 4, additives: ['e250'] });
    const badData = makeProduct({ code: '4', per100g: { kcal: 900 } });
    const result = rankAlternatives(target, [barelyBetter, badData, better]);
    expect(result.map((r) => r.product.code)).toEqual(['2']);
    expect(result[0]?.reasons).toEqual(expect.arrayContaining(['less sugar', 'more protein', 'not ultra-processed', 'fewer additives']));
  });

  it('prefers the more similar product when scores are equal', () => {
    const similar = makeProduct({ code: 'similar', per100g: { kcal: 195, protein: 4, carbs: 30, sugars: 5, fat: 7, fiber: 1 } });
    const different = makeProduct({ code: 'different', per100g: { kcal: 30, protein: 1, carbs: 5, sugars: 1, fat: 0.5, fiber: 1 } });
    expect(rankAlternatives(target, [different, similar]).map((r) => r.product.code)).toEqual(['similar', 'different']);
  });

  it('filters by store and skips duplicates and the product itself', () => {
    const lidl = makeProduct({ code: 'l', stores: ['lidl'] });
    const aldi = makeProduct({ code: 'a', stores: ['aldi'] });
    const res = rankAlternatives(target, [target, lidl, lidl, aldi], { store: 'lidl' });
    expect(res.map((r) => r.product.code)).toEqual(['l']);
    expect(res[0]?.reasons).toContain('at lidl');
  });

  it('returns nothing for an unscorable product', () => {
    expect(rankAlternatives(makeProduct({ nutriscore: null }), [makeProduct({ code: '9' })])).toEqual([]);
  });

  it('measures macro similarity between 0 and 1', () => {
    expect(macroSimilarity(target, target)).toBe(1);
    expect(macroSimilarity(target, makeProduct())).toBeLessThan(1);
  });
});

describe('rankAlternatives data caution', () => {
  it('skips unbranded products and rarely scanned outliers', () => {
    const noBrand = makeProduct({ code: 'nb', brand: null });
    const stats = { sugars: { n: 100, median: 20, mad: 2 } };
    const rareOutlier = makeProduct({ code: 'ro', per100g: { sugars: 0 } });
    const popularOutlier = makeProduct({ code: 'po', per100g: { sugars: 0 }, popularity: 50 });
    const res = rankAlternatives(target, [noBrand, rareOutlier, popularOutlier], { stats });
    expect(res.map((r) => r.product.code)).toEqual(['po']);
  });
});
