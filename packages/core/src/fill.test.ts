import { describe, expect, it } from 'vitest';

import { asUnknown, energyGap, fillFromMacros, fillFromSimilar, nameWords, similarTo } from './fill';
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
