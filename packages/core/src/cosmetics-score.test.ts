import { afterEach, describe, expect, it } from 'vitest';

import { buildCareIndex, careSheet, type Glossary, type ListData, type ListEntry } from './cosmetics';
import { betterCare, careCandidate, careScore, spfIn, type CareCandidate } from './cosmetics-score';
import { setLanguageSource } from './i18n';

const line = (list: ListEntry['list'], name: string, more: Partial<ListEntry> = {}): ListEntry => ({ list, ref: name, name, names: [name], cas: [], ...more });
const lists: ListData = {
  sources: [],
  entries: [
    line('annex-II', 'LILIAL'),
    line('annex-II', 'QUATERNIUM-15'),
    line('annex-II', 'FORMALDEHYDE'),
    line('ed-I', 'BUTYLPARABEN'),
    line('ed-I', 'NONOXYNOL-9'),
    ...['BHT', 'METHYLPARABEN', 'PROPYLPARABEN', 'SODIUM FLUORIDE', 'TRICLOSAN'].map((n) => line('ed-II', n)),
    ...['LINALOOL', 'LIMONENE', 'CITRAL', 'GERANIOL', 'EUGENOL', 'COUMARIN'].map((n) => line('annex-III', n, { allergen: true })),
    ...['PHENOXYETHANOL', 'SORBIC ACID', 'BENZOIC ACID', 'CHLORPHENESIN'].map((n) => line('annex-V', n, { max: '1%' })),
    ...['OCTOCRYLENE', 'HOMOSALATE'].map((n) => line('annex-VI', n, { max: '10%' })),
  ],
};
const plain = ['AQUA', 'GLYCERIN', 'DIMETHICONE', 'TOCOPHEROL', 'PANTHENOL', 'CETYL ALCOHOL', 'PETROLATUM', 'ALUMINUM CHLOROHYDRATE', 'CALCIUM FLUORIDE', 'PARFUM', 'SODIUM MONOFLUOROPHOSPHATE'];
const glossary: Glossary = plain.map((n) => [n, []]);
const index = buildCareIndex(lists, glossary);
const BASE = 'AQUA, GLYCERIN, DIMETHICONE, TOCOPHEROL, PANTHENOL';
const sheet = (more = '') => careSheet(more ? `${BASE}, ${more}` : BASE, index);
const score = (more?: string) => careScore(sheet(more)).score;

afterEach(() => setLanguageSource(() => 'en'));

describe('score of a cosmetic', () => {
  it('is set by the worst ingredient', () => {
    expect([score(), score('PHENOXYETHANOL'), score('BHT'), score('BUTYLPARABEN'), score('LILIAL'), score('FORMALDEHYDE')]).toEqual([100, 99, 65, 40, 10, 10]);
    expect(['', 'BHT', 'BUTYLPARABEN', 'LILIAL'].map((m) => careScore(sheet(m)).label)).toEqual(['excellent', 'good', 'poor', 'bad']);
  });

  it('goes down with each other serious ingredient', () => {
    expect(score('BHT, METHYLPARABEN')).toBe(60);
    expect(score('BUTYLPARABEN, NONOXYNOL-9, BHT')).toBe(25);
    expect(score('LILIAL, QUATERNIUM-15')).toBe(0);
    expect(score('BHT, METHYLPARABEN, PROPYLPARABEN, TRICLOSAN, SODIUM FLUORIDE, LINALOOL')).toBe(44);
  });

  it('keeps legal uses cheap: a sunscreen, a preservative, perfume allergens', () => {
    expect(score('OCTOCRYLENE, HOMOSALATE, PHENOXYETHANOL')).toBe(97);
    const everything = 'LINALOOL, LIMONENE, CITRAL, GERANIOL, EUGENOL, COUMARIN, PHENOXYETHANOL, SORBIC ACID, BENZOIC ACID, CHLORPHENESIN, OCTOCRYLENE, HOMOSALATE';
    expect(careScore(sheet(everything))).toMatchObject({ score: 90, label: 'excellent' });
  });

  it('gives reasons that add up to what is missing', () => {
    for (const more of ['', 'BHT, LINALOOL', 'LILIAL, FORMALDEHYDE, BUTYLPARABEN, LINALOOL', 'BUTYLPARABEN, BHT, CITRAL']) {
      const { score: points, reasons } = careScore(sheet(more));
      expect(reasons.reduce((sum, r) => sum + r.points, points ?? 0)).toBe(100);
    }
    expect(careScore(sheet('LINALOOL, FORMALDEHYDE, LILIAL')).reasons.map((r) => r.text)).toEqual([
      'FORMALDEHYDE: banned in the EU',
      'LILIAL: banned in the EU',
    ]);
  });

  it('does not depend on the length of the list', () => {
    expect(careScore(careSheet(plain.join(', '), index)).score).toBe(100);
  });

  it('is absent without a list that can be trusted, and says why', () => {
    expect(careScore(careSheet(null, index))).toEqual({ score: null, label: null, reasons: [], note: 'No score without the ingredient list.' });
    expect(careScore(careSheet(`${BASE}, LILIAL…`, index))).toMatchObject({ score: null, note: 'No score: the list is incomplete or can’t be read well enough.' });
    expect(careScore(careSheet('AQUA, PARFUM', index)).score).toBeNull();
    expect(careScore(sheet('BLURB, ZORGOL')).note).toBe('No score: 2 names out of 7 are not recognised.');
    expect(careScore(sheet('BLURB'))).toMatchObject({ score: 100, note: 'One name was not recognised: it doesn’t count.' });
    expect(careScore(careSheet('AQUA, GLYCERIN', index))).toMatchObject({ score: null, note: 'No score: only 2 names on this list, it is probably incomplete.' });
  });

  it('speaks French', () => {
    setLanguageSource(() => 'fr');
    expect(careScore(sheet('BUTYLPARABEN, LINALOOL')).reasons.map((r) => r.text)).toEqual(['BUTYLPARABEN\u00a0: perturbateur endocrinien reconnu', 'Un ingrédient limité par la loi']);
  });
});

it('reads a sun protection factor, not an age', () => {
  expect(['Crème SPF 50+', 'Lait solaire IP30', 'Sun stick 50+', 'Crème anti-âge 50+', 'Gel douche 250 ml'].map(spfIn)).toEqual([50, 30, 50, null, null]);
});

describe('better products', () => {
  const candidate = (code: string, more = '', product: Partial<{ name: string; brand: string | null; popularity: number; local: boolean }> = {}) =>
    careCandidate({ code, name: `Product ${code}`, brand: 'Brand', popularity: 1, local: true, ...product }, sheet(more)) as CareCandidate;
  const codes = (more: string, candidates: CareCandidate[], target: { name?: string; brand?: string; kind?: string } = {}) =>
    betterCare({ code: 'me', name: 'Mine', brand: 'Own', kind: 'body-cream', ...target, sheet: sheet(more) }, candidates).map((a) => a.candidate.code);

  it('gain at least ten points, sold in France first, then the most scanned among ties', () => {
    const list = [
      candidate('abroad', 'CETYL ALCOHOL', { local: false, popularity: 999 }),
      candidate('rare', ''),
      candidate('popular', 'LINALOOL, CITRAL', { popularity: 50 }),
      candidate('lower', 'LINALOOL, LIMONENE, CITRAL, GERANIOL, EUGENOL, COUMARIN', { popularity: 500 }),
      candidate('close', 'BHT, METHYLPARABEN'),
      candidate('me'),
    ];
    expect(codes('BHT', list)).toEqual(['popular', 'rare', 'lower', 'abroad']);
    expect(codes('', list)).toEqual([]);
  });

  it('need a brand and a list read in full', () => {
    const short = careCandidate({ code: 'short', name: 'x', brand: 'Brand', popularity: 1, local: true }, careSheet('PETROLATUM', index)) as CareCandidate;
    expect(codes('BHT', [candidate('unread', 'BLURB'), candidate('nobrand', '', { brand: null }), short])).toEqual([]);
    expect(careCandidate({ code: 'x', name: 'x', brand: 'B', popularity: 1, local: true }, careSheet(null, index))).toBeNull();
  });

  it('never trade away fluoride or sun protection', () => {
    expect(codes('SODIUM FLUORIDE', [candidate('without'), candidate('with', 'SODIUM MONOFLUOROPHOSPHATE')], { kind: 'toothpaste' })).toEqual(['with']);
    const sun = [candidate('30', 'OCTOCRYLENE', { name: 'Lait SPF 30' }), candidate('50', 'OCTOCRYLENE, PARFUM', { name: 'Lait SPF 50+' }), candidate('nofilter', '', { name: 'Huile SPF 50' })];
    expect(codes('BHT', sun, { name: 'Crème solaire SPF50', kind: 'sunscreen' })).toEqual(['50']);
    expect(codes('BHT', sun, { name: 'Crème solaire', kind: 'baby-sunscreen' })).toEqual(['30', '50']);
  });

  it('need a form of fluoride that protects teeth, not a trace of calcium fluoride', () => {
    const list = [candidate('trace', 'CALCIUM FLUORIDE'), candidate('real', 'SODIUM MONOFLUOROPHOSPHATE')];
    expect(codes('SODIUM FLUORIDE', list, { kind: 'mouthwash' })).toEqual(['real']);
  });

  it('keep the UV filters of a day cream, not those that protect a perfume', () => {
    const list = [candidate('with', 'HOMOSALATE'), candidate('without')];
    expect(codes('OCTOCRYLENE, BHT', list, { kind: 'face-cream' })).toEqual(['with']);
    expect(codes('OCTOCRYLENE, BHT', list, { kind: 'perfume' })).toEqual(['with', 'without']);
  });

  it('compare antiperspirants with antiperspirants, and plain deodorants with plain ones', () => {
    const list = [candidate('stops', 'ALUMINUM CHLOROHYDRATE'), candidate('plain')];
    expect(codes('ALUMINUM CHLOROHYDRATE, BHT', list, { kind: 'deodorant' })).toEqual(['stops']);
    expect(codes('BHT', list, { kind: 'deodorant' })).toEqual(['plain']);
  });

  it('never repeat a formula, nor bring back the product itself', () => {
    const list = [candidate('a', 'LINALOOL', { name: 'One' }), candidate('b', 'LINALOOL', { name: 'Two' }), candidate('old', '', { name: 'Mine!', brand: 'OWN' })];
    expect(codes('BHT', list)).toEqual(['a']);
  });

  it('say that the fluoride stays', () => {
    const target = { code: 'me', name: 'Mine', brand: 'Own', kind: 'toothpaste', sheet: sheet('SODIUM FLUORIDE, BHT') };
    expect(betterCare(target, [candidate('a', 'SODIUM MONOFLUOROPHOSPHATE')])[0]?.reason).toBe('Without BHT');
    expect(betterCare({ ...target, sheet: sheet('SODIUM FLUORIDE') }, [candidate('a', 'SODIUM MONOFLUOROPHOSPHATE')])[0]?.reason).toBe('Another form of fluoride');
  });

  it('say what they do without, and show one size only', () => {
    const twice = [candidate('a', '', { name: 'Same' }), candidate('b', '', { name: 'same' })];
    const found = betterCare({ code: 'me', name: 'Mine', brand: 'Own', kind: 'body-cream', sheet: sheet('BHT, METHYLPARABEN, PROPYLPARABEN') }, twice);
    expect(found.map((a) => a.reason)).toEqual(['Without BHT, METHYLPARABEN and 1 more']);
    expect(betterCare({ code: 'me', name: 'Mine', brand: 'Own', kind: 'body-cream', sheet: careSheet('AQUA', index) }, twice)).toEqual([]);
  });
});
