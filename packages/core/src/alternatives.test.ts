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

  it('lets the score lead: similarity only decides within 5 points', () => {
    const near = { kcal: 200, protein: 3, carbs: 30, sugars: 20, fat: 7.5, fiber: 1, satFat: 4 };
    const far = { kcal: 30, protein: 1, carbs: 5, sugars: 1, fat: 0.5, fiber: 1 };
    // 100 and very different, 93 (NOVA 3) and close, 85 (NOVA 4) and identical.
    const best = makeProduct({ code: 'best', per100g: far });
    const middle = makeProduct({ code: 'middle', nova: 3, per100g: { ...near, sugars: 10 }, popularity: 1000 });
    const similar = makeProduct({ code: 'similar', nova: 4, per100g: near, popularity: 1000 });
    expect(rankAlternatives(target, [similar, middle, best]).map((r) => r.product.code)).toEqual(['best', 'middle', 'similar']);
    // 100 and 97 (NOVA 2) are within 5 points: the closer product comes first.
    const close = makeProduct({ code: 'close', nova: 2, per100g: near });
    expect(rankAlternatives(target, [best, close]).map((r) => r.product.code)).toEqual(['close', 'best']);
  });

  it('never ranks a product without ingredients above the same one documented', () => {
    for (const nova of [1, 2, 3, 4]) {
      for (const additives of [[], ['e330'], ['e250', 'e330']]) {
        for (const grade of ['a', 'b', 'c']) {
          const known = makeProduct({ code: 'known', nutriscore: { grade, points: 0 }, nova, additives });
          const unknown = makeProduct({ code: 'unknown', nutriscore: { grade, points: 0 }, nova: null, additives: [], popularity: 5000 });
          const codes = rankAlternatives(target, [unknown, known]).map((r) => r.product.code);
          if (codes.includes('unknown')) expect(codes).toEqual(['known', 'unknown']);
          // Nor is it suggested as a better version of the documented one.
          expect(rankAlternatives({ ...known, code: 't' }, [unknown])).toEqual([]);
        }
      }
    }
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
