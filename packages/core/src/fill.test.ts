import { describe, expect, it } from 'vitest';

import { agreedKcal, asUnknown, energyDoubt, energyGap, fillFromMacros, fillFromSimilar, isDefaultBrand, isPackedReference, nameWords, similarTo, wordsBeyond } from './fill';
import type { Per100g } from './product';
import { checkProduct } from './quality';
import { makeProduct } from './testing';

const blank: Partial<Per100g> = { kcal: 0, protein: 0, carbs: 0, sugars: 0, fat: 0, satFat: 0, fiber: 0, salt: 0 };
const thigh = (code: string, per100g: Partial<Per100g> = {}, name = 'Haut de cuisse de poulet') =>
  makeProduct({ code, name, brand: null, category: 'chicken-thighs', per100g: { kcal: 212, protein: 17, carbs: 0, sugars: 0, fat: 16, satFat: 4, fiber: null, salt: 0.2, ...per100g } });

describe('energyGap', () => {
  it('sees an empty label, whatever was typed to skip it', () => {
    expect(energyGap(thigh('1', blank))).toBe('unknown');
    expect(energyGap(thigh('1', { kcal: 1, protein: 1, carbs: 1, fat: 1 }))).toBe('unknown');
    expect(energyGap(thigh('1', { kcal: 0, protein: null, carbs: null, fat: null }))).toBe('unknown');
    expect(energyGap(thigh('1', { kcal: null, protein: null, carbs: null, fat: null }))).toBe('unknown');
    expect(energyGap(thigh('1', { kcal: 2, protein: null, carbs: null, fat: null }))).toBe('unknown');
  });

  it('sees macros that contradict a zero', () => {
    expect(energyGap(thigh('1', { kcal: 0 }))).toBe('macros');
    expect(energyGap(thigh('1', { kcal: null }))).toBe('macros');
  });

  it('believes zero where it is real', () => {
    for (const [name, category] of [['Eau minérale naturelle', null], ['Coca-Cola Zero', null], ['Cristaline', 'spring-waters'], ['Thé vert', 'green-teas'], ['Sel de Guérande', 'groceries'], ['Pure Via', 'tabletop-sweeteners']] as const) {
      expect(energyGap(makeProduct({ name, category, per100g: blank })), name).toBe('none');
    }
    // Sweeteners are all carbohydrates, without the calories.
    expect(energyGap(makeProduct({ name: 'Edulcorant', category: 'stevia-sweetener', per100g: { ...blank, carbs: 99 } }))).toBe('none');
  });

  it('believes macros over a word in the name', () => {
    expect(energyGap(makeProduct({ name: 'Compote sans sucre ajouté', category: 'applesauces', per100g: { ...blank, carbs: 9 } }))).toBe('macros');
    expect(energyGap(makeProduct({ name: 'Sardines in water', category: 'sardines-in-water', per100g: { ...blank, protein: 20, fat: 8 } }))).toBe('macros');
  });

  it('does not take a dish for a drink because of one word', () => {
    expect(energyGap(makeProduct({ name: 'Thon à l’eau', category: 'canned-tunas', per100g: blank }))).toBe('unknown');
    expect(energyGap(makeProduct({ name: 'Crackers', category: 'salted-snacks', per100g: blank }))).toBe('unknown');
  });

  it('leaves normal values and my own corrections alone', () => {
    expect(energyGap(thigh('1'))).toBe('none');
    expect(energyGap({ ...thigh('1', blank), corrected: ['kcal'] })).toBe('none');
  });
});

describe('filling', () => {
  it('works the energy out from the macros, and says so', () => {
    const p = fillFromMacros(thigh('1', { kcal: 0 }));
    expect(p.per100g.kcal).toBe(212);
    expect(checkProduct(p).issues.map((i) => i.code)).toEqual(['energy_from_macros']);
  });

  it('takes the medians of similar products, with low confidence', () => {
    const peers = [thigh('2', { kcal: 200 }), thigh('3'), thigh('4', { kcal: 220, fat: 17 })];
    const p = fillFromSimilar(thigh('1', blank), peers);
    expect(p).toMatchObject({ per100g: { kcal: 212, protein: 17, fat: 16, fiber: null }, filled: { from: 'similar', n: 3 } });
    expect(checkProduct(p ?? thigh('1'))).toMatchObject({ kcal: 212, confidence: 'low' });
  });

  it('gives no figure from too few products, or from products that have little in common', () => {
    expect(fillFromSimilar(thigh('1', blank), [thigh('2'), thigh('3')])).toBeNull();
    expect(fillFromSimilar(thigh('1', blank), [thigh('2', { kcal: 40 }), thigh('3', { kcal: 210 }), thigh('4', { kcal: 520 })])).toBeNull();
  });

  it('compares only with reliable products of nearly the same name', () => {
    const wanted = thigh('1', blank);
    const found = similarTo(wanted, [wanted, thigh('2'), thigh('3', blank), thigh('4', { kcal: 600 }), thigh('5', {}, 'Haut de cuisse de poulet basquaise riz légumes sauce')]);
    expect(found.map((p) => p.code)).toEqual(['2']);
  });

  it('never leaves a false zero behind', () => {
    expect(asUnknown(thigh('1', blank)).per100g).toMatchObject({ kcal: null, protein: null, fat: null });
  });

  it('names a food without its brand, numbers and size', () => {
    expect(nameWords({ name: 'Cuisses de poulet Le Gaulois 2x 500 g', brand: 'Le Gaulois' })).toEqual(['cuisse', 'poulet']);
  });
});

describe('next to nothing on a label', () => {
  const label = (name: string, category: string, kcal: number) => makeProduct({ name, category, categories: [category], per100g: { kcal, protein: null, carbs: null, fat: null, sugars: null, satFat: null, fiber: null, salt: null } });

  it('is right for a sugar-free drink, whose other values are missing', () => {
    for (const p of [label('Monster Ultra', 'energy-drinks', 2), label('Red Bull Sugarfree', 'artificially-sweetened-beverages', 3), label('Perrier pamplemousse', 'eau-minerale-gazeuse', 1)]) {
      expect(energyGap(p), p.name).toBe('none');
      expect(energyDoubt(p, 45), p.name).toBeNull();
    }
  });

  it('is not believed of a drink with sugar on its label', () => {
    const juice = label('Suco de uva', 'juices', 1);
    expect(energyGap({ ...juice, per100g: { ...juice.per100g, carbs: 12 } })).toBe('unknown');
  });

  it('says nothing for a food, nor when it is exactly 0', () => {
    expect(energyGap(label('Chips', 'crisps', 2))).toBe('unknown');
    expect(energyGap(label('Boulettes', 'plant-based-foods-and-beverages', 2))).toBe('unknown');
    expect(energyGap(label('Limonade', 'sodas', 0))).toBe('unknown');
  });
});

describe('a brand product is refused', () => {
  const sauce = (per100g: Partial<Per100g> = {}, over = {}) => makeProduct({ name: 'Sauce Sriracha', brand: 'Carrefour', category: 'sriracha-sauces', per100g: { kcal: 139, protein: 0.9, carbs: 32, sugars: 30, fat: 0.5, satFat: 0.1, fiber: 0, salt: 5, ...per100g }, ...over });

  it('under 5 kcal, unless it is water, tea or a diet drink', () => {
    expect(energyDoubt(sauce({ kcal: 0, protein: 0, carbs: 0, fat: 0 }))).toBe('none');
    expect(energyDoubt(sauce({ kcal: 4, protein: 0, carbs: 1, fat: 0 }))).toBe('none');
    expect(energyDoubt(sauce({ kcal: null }))).toBe('none');
    for (const [name, category] of [['Eau de source', 'spring-waters'], ['Thé vert', 'green-teas'], ['Cola zéro', 'diet-cola-soft-drink']] as const) {
      expect(energyDoubt(makeProduct({ name, category, per100g: blank }), 40), name).toBeNull();
    }
  });

  it('when its macros give another energy', () => {
    expect(energyDoubt(sauce({ kcal: 390 }))).toBe('macros');
    expect(energyDoubt(sauce({ kcal: 60 }))).toBe('macros');
  });

  it('far from similar products, but not for a few kcal', () => {
    expect(energyDoubt(sauce(), 110)).toBeNull();
    expect(energyDoubt(sauce(), 300)).toBe('similar');
    expect(energyDoubt(sauce({ kcal: 45, carbs: 10, sugars: 9 }), 20)).toBeNull();
  });

  it('never when I read the label myself', () => {
    expect(energyDoubt(sauce({ kcal: 390 }, { corrected: ['kcal'] }), 100)).toBeNull();
  });

  it('only against products that agree with each other', () => {
    expect(agreedKcal([sauce({ kcal: 100 }), sauce({ kcal: 110 }), sauce({ kcal: 125 })])).toBe(110);
    expect(agreedKcal([sauce({ kcal: 40 }), sauce({ kcal: 210 }), sauce({ kcal: 520 })])).toBeNull();
    expect(agreedKcal([sauce(), sauce()])).toBeNull();
  });
});

describe('my usual brand', () => {
  it('is known by its name, whatever the range', () => {
    expect(['Carrefour', 'CARREFOUR BIO', 'Carrefour Classic’'].every((brand) => isDefaultBrand({ brand }))).toBe(true);
    expect([null, 'Casino', 'Carrefoury'].some((brand) => isDefaultBrand({ brand }))).toBe(false);
  });

  it('stands for what is sold in packs, not for fresh and plain foods', () => {
    const packed = (code: string, name: string) => isPackedReference({ code, name });
    expect(packed('990100011008', 'Ketchup, préemballé')).toBe(true);
    expect(packed('990100011013', 'Moutarde')).toBe(true);
    expect(packed('990100025996', 'Saumon, cuit, sans précision (aliment moyen)')).toBe(false);
    expect(packed('990100009104', 'Riz blanc, cuit, sans sel ajouté')).toBe(false);
    expect(packed('990100011002', 'Mayonnaise, faite maison')).toBe(false);
    expect(packed('990100011500', 'Ail, cru')).toBe(false);
  });

  it('is the same food when its name says little more', () => {
    const beyond = (asked: string, name: string, isSauce = false) => wordsBeyond([asked], { name, brand: 'Carrefour' }, isSauce);
    expect(beyond('sriracha', 'Sauce Sriracha', true)).toBe(0);
    expect(beyond('nem', 'Sauce Nems')).toBe(Infinity);
    expect([beyond('gaufre', 'Gaufrettes'), beyond('macaron', 'Macaroni'), beyond('colin', 'Colines')]).toEqual([Infinity, Infinity, Infinity]);
    expect(beyond('yaourt', 'Yaourt nature Carrefour')).toBe(0);
    expect(beyond('moutarde', 'Moutarde de Dijon')).toBe(1);
    expect(beyond('moutarde', 'Porc moutarde')).toBe(Infinity);
    expect(beyond('sriracha', 'Houmous piquant à la sauce Sriracha')).toBe(Infinity);
  });
});
