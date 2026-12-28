import { describe, expect, it } from 'vitest';

import {
  buildCareIndex,
  careProducts,
  careSheet,
  casNumbers,
  inciKey,
  listChanges,
  parseIngredients,
  shelfAlerts,
  splitNames,
  type Glossary,
  type ListData,
  type ListEntry,
} from './cosmetics';
import type { CareProduct } from './events';

const names = (text: string) => parseIngredients(text).items.map((i) => i.candidates[0]);

describe('reading a label', () => {
  it('splits on the separators found on packs, not inside chemical names', () => {
    expect(names('Aqua, Glycerin; 1,2-Hexanediol • Parfum')).toEqual(['Aqua', 'Glycerin', '1,2-Hexanediol', 'Parfum']);
    expect(names('AQUA - GLYCERIN - C12-15 ALKYL BENZOATE')).toEqual(['AQUA', 'GLYCERIN', 'C12-15 ALKYL BENZOATE']);
    expect(names('ISODODECANE, DIMETHICONE. DIMETHICONOL, HC BLUE NO. 5, ALCOHOL DENAT.')).toEqual([
      'ISODODECANE', 'DIMETHICONE', 'DIMETHICONOL', 'HC BLUE NO. 5', 'ALCOHOL DENAT',
    ]);
    expect(splitNames("N,N'-DIMETHYL-X,PEG-3,2',2'-DI-Y,CI 77891,77491")).toEqual(["N,N'-DIMETHYL-X", "PEG-3,2',2'-DI-Y", 'CI 77891', '77491']);
  });

  it('drops the heading and what follows the list', () => {
    expect(names('DOVE STICK Ingredients: Aqua, Glycerin, Parfum. Not for sale in USA')).toEqual(['Aqua', 'Glycerin', 'Parfum']);
    expect(names('1121589 H - INGREDIENTS ; AQUA / WATER, PARFUM (F.1.L. 2288697/2). TM')).toEqual(['AQUA / WATER', 'PARFUM']);
    expect(names('Ingrédients / Ingredients : AQUA/WATER, GLYCERIN, PARFUM/FRAGRANCE (F.I.L. Z70044907/1).')).toEqual(['AQUA/WATER', 'GLYCERIN', 'PARFUM/FRAGRANCE']);
    expect(names('Aqua, Aloe Vera*, Parfum. *Ingrédients issus de l’agriculture biologique')).toEqual(['Aqua', 'Aloe Vera', 'Parfum']);
  });

  it('joins the lines of a printed list, and accepts one name per line', () => {
    expect(names('AQUA, SODIUM LAURETH\nSULFATE, COCAMIDO-\nPROPYL BETAINE, PARFUM')).toEqual(['AQUA', 'SODIUM LAURETH SULFATE', 'COCAMIDO-PROPYL BETAINE', 'PARFUM']);
    expect(names('Aqua\r\nGlycerin\r\nParfum')).toEqual(['Aqua', 'Glycerin', 'Parfum']);
  });

  it('reads brackets: translations, lists and missing partners', () => {
    expect(names('AQUA (WATER), BUTYROSPERMUM PARKII (SHEA) BUTTER')).toEqual(['AQUA', 'BUTYROSPERMUM PARKII BUTTER']);
    expect(names('PARFUM (LINALOOL, LIMONENE), TALC')).toEqual(['PARFUM', 'LINALOOL', 'LIMONENE', 'TALC']);
    expect(names('AQUA, PARFUM (FRAGRANCE, GLYCERIN, TALC')).toEqual(['AQUA', 'PARFUM FRAGRANCE', 'GLYCERIN', 'TALC']);
  });

  it('marks nano forms and what the product may contain', () => {
    const { items } = parseIngredients('TITANIUM DIOXIDE (NANO), MICA, [+/- CI 77891, CI 77491]');
    expect(items.map((i) => [i.candidates[0], i.nano, i.mayContain])).toEqual([
      ['TITANIUM DIOXIDE', true, false],
      ['MICA', false, false],
      ['CI 77891', false, true],
      ['CI 77491', false, true],
    ]);
    expect(parseIngredients('MICA, TALC. Peut contenir : CI 77891').items.at(-1)?.mayContain).toBe(true);
  });

  it('says when the text is cut short', () => {
    expect(parseIngredients('Aqua, Glycerin, Sodium…').cut).toBe(true);
    expect(parseIngredients('Aqua, Glycerin').cut).toBe(false);
  });

  it('stays quick and bounded on hostile text', () => {
    const started = Date.now();
    for (const text of ['('.repeat(50_000), ','.repeat(50_000), 'a, '.repeat(20_000), '* '.repeat(20_000), '1,'.repeat(30_000), ' '.repeat(50_000) + 'x', 'F.I.L'.repeat(9000)]) {
      expect(parseIngredients(text).items.length).toBeLessThanOrEqual(300);
    }
    expect(Date.now() - started).toBeLessThan(2000);
    expect(names('Aqua, <img src=x onerror=alert(1)>, Parfum').join()).not.toMatch(/[<>]/);
  });
});

it('compares names without spacing, accents or spelling variants, but keeps numbers apart', () => {
  expect(inciKey('Peg-100  stéarate')).toBe(inciKey('PEG 100 STEARATE'));
  expect(inciKey('Aluminium sulphate')).toBe(inciKey('ALUMINUM SULFATE'));
  expect(inciKey("PEG-3,2'-X")).not.toBe(inciKey('PEG-32-X'));
});

it('reads CAS numbers and checks their last digit', () => {
  expect(casNumbers('69-72-7 / 5949-29-1; 69-72-8, NA')).toEqual(['69-72-7', '5949-29-1']);
});

const entry = (e: Partial<ListEntry> & Pick<ListEntry, 'list' | 'ref' | 'name'>): ListEntry => ({ names: [], cas: [], ...e });
const glossary: Glossary = [
  ['AQUA', ['7732-18-5']],
  ['GLYCERIN', ['56-81-5']],
  ['PARFUM', []],
  ['DIMETHICONE', []],
  ['BUTYLPHENYL METHYLPROPIONAL', ['80-54-6']],
  ['PROPYLPARABEN', ['94-13-3']],
  ['BUTYLPARABEN', ['94-26-8']],
  ['LINALOOL', ['78-70-6']],
  ['CITRUS LIMON PEEL EXTRACT', ['84929-31-7']],
  ['CITRUS LIMON FRUIT EXTRACT', ['84929-31-7']],
  ['COPPER', ['7440-50-8']],
  ['CYCLOMETHICONE', ['556-67-2', '541-02-6']],
  ['CI 77891', []],
  ['SELENIUM DISULFIDE', ['7488-56-4']],
];
const data: ListData = {
  sources: [
    { id: 'annex-II', url: 'https://example.org/II', readAt: '2026-12-28T10:00:00.000Z', updated: '2026-12-17' },
    { id: 'ed-I', url: 'https://example.org/ed', readAt: '2026-12-28T10:00:00.000Z', updated: null },
  ],
  entries: [
    entry({ list: 'annex-II', ref: '1666', name: '2-(4-tert-butylbenzyl) propionaldehyde', names: ['BUTYLPHENYL METHYLPROPIONAL'], cas: ['80-54-6'], cmr: [{ kind: 'reprotoxic', suspected: false }] }),
    entry({ list: 'annex-II', ref: '358', name: 'Furocoumarines except for normal content in natural essences used', names: ['CITRUS LIMON PEEL EXTRACT'], cas: ['298-81-7'], conditional: true }),
    entry({ list: 'annex-II', ref: '1726', name: 'Copper (nano)', cas: ['7440-50-8'], nano: true }),
    entry({ list: 'annex-II', ref: '1388', name: 'Octamethylcyclotetrasiloxane; D4', names: ['CYCLOMETHICONE'], cas: ['556-67-2'] }),
    entry({ list: 'annex-II', ref: '297', name: 'Selenium and its compounds', names: ['SELENIUM DISULFIDE'] }),
    entry({ list: 'annex-III', ref: '49', name: 'Selenium disulphide', names: ['SELENIUM DISULFIDE'], cas: ['7488-56-4'], where: 'Antidandruff shampoos', max: '1%' }),
    entry({ list: 'annex-III', ref: '84', name: 'Linalool', names: ['LINALOOL'], cas: ['78-70-6'], allergen: true }),
    entry({ list: 'annex-IV', ref: '143', name: 'Titanium dioxide', names: ['CI 77891'] }),
    entry({ list: 'annex-V', ref: '12a', name: 'Butyl 4-hydroxybenzoate and its salts', names: ['BUTYLPARABEN', 'PROPYLPARABEN'], max: '0.14%' }),
    entry({ list: 'ed-I', ref: '144', name: 'Butylparaben', cas: ['94-26-8'], effects: 'health' }),
    entry({ list: 'ed-II', ref: '165', name: 'Propyl 4-hydroxybenzoate; Propylparaben', cas: ['94-13-3'], effects: 'environment' }),
  ],
};
const index = buildCareIndex(data, glossary);
const statusOf = (text: string, name: string) => careSheet(text, index).ingredients.find((i) => i.name === name);

describe('the sheet', () => {
  it('leads with the worst status, with its reason, link and date', () => {
    const sheet = careSheet('Aqua, Butylphenyl Methylpropional, Butylparaben, Parfum', index);
    expect(sheet).toMatchObject({ state: 'complete', verdict: 'banned', headline: 'Contains an ingredient banned in the EU.' });
    expect(sheet.ingredients[1]?.findings[0]).toMatchObject({ url: 'https://example.org/II', date: '2026-12-17', reason: expect.stringContaining('unborn child') as string });
    expect(sheet.ingredients[2]).toMatchObject({ status: 'disruptor' });
    expect(sheet.ingredients[2]?.findings.map((f) => f.status)).toEqual(['disruptor', 'limited']);
    expect(sheet.ingredients[2]?.findings[0]?.date).toBe('2026-12-28');
  });

  it('never flatly bans what is banned in some cases only', () => {
    expect(statusOf('Aqua, Citrus Limon Peel Extract', 'CITRUS LIMON PEEL EXTRACT')).toMatchObject({ status: 'limited' });
    expect(statusOf('Aqua, Selenium disulfide', 'SELENIUM DISULFIDE')).toMatchObject({ status: 'limited' });
    expect(statusOf('Aqua, Cyclomethicone', 'CYCLOMETHICONE')?.findings[0]?.reason).toMatch(/One of the forms/);
    expect(statusOf('Aqua, Copper', 'COPPER')).toMatchObject({ status: 'unlisted' });
    expect(statusOf('Aqua, Copper (nano)', 'COPPER')).toMatchObject({ status: 'banned' });
  });

  it('says what a limit is, and names allergens', () => {
    const { headline, ingredients } = careSheet('Aqua, Linalool, CI 77891', index);
    expect(headline).toBe('Nothing banned, no known disruptor. One ingredient has a legal limit.');
    expect(ingredients[1]).toMatchObject({ status: 'limited', allergen: true });
    expect(ingredients[2]).toMatchObject({ status: 'unlisted', findings: [{ reason: 'Colour allowed in cosmetics.' }] });
  });

  it('puts each dose next to its kind of product', () => {
    const acid = entry({ list: 'annex-III', ref: '98', name: 'Salicylic acid', names: ['SALICYLIC ACID'], where: '(a) Rinse-off hair products (b) Other products', max: '(a) 3.0% (b) 2.0%', other: 'Not for children under 3' });
    const own = buildCareIndex({ sources: data.sources, entries: [acid] }, [['SALICYLIC ACID', []], ['AQUA', []]]);
    expect(careSheet('Aqua, Salicylic acid', own).ingredients[1]?.findings[0]).toMatchObject({
      reason: 'Allowed up to a limit that depends on the product.',
      rule: 'Rinse-off hair products: 3.0%. Other products: 2.0%. Not for children under 3',
    });
    expect(statusOf('Aqua, Butylparaben', 'BUTYLPARABEN')?.findings[1]).toMatchObject({ reason: 'Preservative. Allowed up to 0.14%.', rule: null });
  });

  it('shows unknown names and never counts them as fine', () => {
    const sheet = careSheet('Aqua, Glycerin, Parfum, Blurbifol', index);
    expect(sheet.headline).toBe('None of its ingredients is on the lists we read. That is not a proof of safety. One name was not recognised.');
    expect(sheet.ingredients.at(-1)).toMatchObject({ label: 'Blurbifol', name: null, status: 'unknown' });
  });

  it('gives no verdict on a missing, cut or unreadable list', () => {
    expect(careSheet(null, index)).toMatchObject({ state: 'missing', verdict: null, ingredients: [] });
    expect(careSheet('  ', index).state).toBe('missing');
    expect(careSheet('Aqua, Glycerin, Butylparaben, Sod...', index)).toMatchObject({ state: 'partial', verdict: null });
    expect(careSheet('Aqua, Xyzzy, Plugh', index)).toMatchObject({ state: 'partial', verdict: null });
  });

  it('finds names in several languages, glued together or misread by a camera', () => {
    expect(careSheet('EAU/WATER/AQUA, GLYCERIN DIMETHICONE, Cl 77891, LlNALOOL', index).ingredients.map((i) => i.name)).toEqual(['AQUA', 'GLYCERIN', 'DIMETHICONE', 'CI 77891', 'LINALOOL']);
  });

  it('counts an ingredient once', () => {
    expect(careSheet('Aqua, Glycerin, Water, Eau', index).ingredients).toHaveLength(2);
  });
});

const product = (id: string, ingredients: string | null, onShelf = true): CareProduct => ({
  productId: `00000000-0000-4000-8000-00000000000${id}`,
  code: null,
  name: `Product ${id}`,
  brand: null,
  ingredients,
  ingredientsFrom: ingredients ? 'pasted' : null,
  onShelf,
});

it('keeps the latest version of each product', () => {
  const at = (n: number) => `2026-12-0${n}T10:00:00.000Z`;
  const events = [
    { type: 'care_product' as const, occurredAt: at(3), payload: product('1', 'Aqua') },
    { type: 'care_product' as const, occurredAt: at(1), payload: product('1', null) },
    { type: 'care_product' as const, occurredAt: at(4), payload: product('2', null) },
    { type: 'care_product_delete' as const, occurredAt: at(5), payload: { productId: product('2', null).productId } },
  ];
  expect(careProducts(events)).toEqual([product('1', 'Aqua')]);
});

describe('list changes', () => {
  const before = data.entries.filter((e) => e.list === 'annex-V');
  it('ignores rewording and order, reports what matters', () => {
    const reworded = before.map((e) => ({ ...e, name: 'Other title', names: [...e.names].reverse().map((n) => n.toLowerCase()), max: '0,14 %' }));
    expect(listChanges(before, reworded, '2027-01-04T00:00:00.000Z')).toEqual([]);
    const tightened = before.map((e) => ({ ...e, max: '0.1%' }));
    expect(listChanges(before, tightened, '2027-01-04T00:00:00.000Z')).toMatchObject([{ kind: 'changed', id: 'annex-V:12a:changed:2027-01-04' }]);
    expect(listChanges(before, [], '2027-01-04T00:00:00.000Z')).toMatchObject([{ kind: 'removed' }]);
  });

  it('only alerts for an ingredient of a product on my shelf', () => {
    const added = entry({ list: 'annex-II', ref: '1800', name: 'Linalool', names: ['LINALOOL'], cas: ['78-70-6'] });
    const changes = listChanges(data.entries, [...data.entries, added], '2027-01-04T00:00:00.000Z');
    const shelf = [product('1', 'Aqua, Linalool'), product('2', 'Aqua, Glycerin'), product('3', 'Linalool', false), product('4', null)];
    const changed = buildCareIndex({ sources: data.sources, entries: changes.map((c) => c.entry) }, glossary);
    expect(shelfAlerts(changes, shelf, changed)).toMatchObject([
      { ingredient: 'LINALOOL', message: 'Added to the EU list of banned substances.', reason: 'Banned in cosmetics sold in the EU.', products: [{ name: 'Product 1' }] },
    ]);
    expect(shelfAlerts(changes, shelf.slice(1), changed)).toEqual([]);
  });
});
