import type { Product } from '@mizan/core';
import Database from 'better-sqlite3-multiple-ciphers';
import { mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import { codeVariants, FoodDb } from '../src/foods';
import { makeFoodsDb, setup } from './helpers';

/** Replace the pack the way pipeline/ does: build next to it, then rename. */
function publish(dir: string, name: string): void {
  const next = makeFoodsDb(dir, 'next.sqlite');
  const db = new Database(next);
  db.prepare("UPDATE products SET name = ? WHERE code = '3017620422003'").run(name);
  db.close();
  renameSync(next, join(dir, 'foods.sqlite'));
}

describe('codeVariants', () => {
  it('expands every UPC-E pattern', () => {
    // Last digit 0-2, 3, 4 and 5-9 of the six-digit body.
    expect(codeVariants('01234505')).toContain('0012000003455');
    expect(codeVariants('04252614')).toEqual(['04252614', '042100005264', '0042100005264']);
    expect(codeVariants('3017620422003')).toEqual(['3017620422003']);
    expect(codeVariants('013000006408')).toEqual(['013000006408', '0013000006408']);
    expect(codeVariants('00013000006408')).toEqual(['00013000006408', '0013000006408']);
    expect(codeVariants('13017620422000')).toEqual(['13017620422000']);
  });
});

describe('food pack reload', () => {
  it('serves a new pack without a restart and without locking the vault', async () => {
    const t = setup();
    const token = await t.pair();
    const name = async () =>
      ((await (await t.request('/api/products/3017620422003', { token })).json()) as { product: { name: string } }).product.name;
    expect(await name()).toBe('Nutella');
    publish(t.dir, 'Nutella v2');
    t.foods.reloadIfChanged();
    expect(await name()).toBe('Nutella v2');
    expect(t.vault.unlocked).toBe(true);
  });

  it('checks for a new pack by itself, at most every few seconds', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mizan-foods-'));
    let now = 0;
    const foods = new FoodDb(makeFoodsDb(dir), () => now);
    publish(dir, 'New');
    expect(foods.product('3017620422003')?.name).toBe('Nutella');
    now += 10_000;
    expect(foods.product('3017620422003')?.name).toBe('New');
  });

  it('keeps the current pack when the new file is missing or unusable', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const dir = mkdtempSync(join(tmpdir(), 'mizan-foods-'));
    const path = makeFoodsDb(dir);
    const foods = new FoodDb(path);
    rmSync(path);
    foods.reloadIfChanged();
    expect(foods.product('3017620422003')?.name).toBe('Nutella');
    writeFileSync(path, 'half a file');
    foods.reloadIfChanged();
    foods.reloadIfChanged();
    expect(foods.product('3017620422003')?.name).toBe('Nutella');
    expect(errors).toHaveBeenCalledTimes(1);
    publish(dir, 'Good again');
    foods.reloadIfChanged();
    expect(foods.product('3017620422003')?.name).toBe('Good again');
    errors.mockRestore();
  });
});

describe('empty labels', () => {
  const row = (code: string, name: string, brand: string | null, kcal: number | null, macros: [number | null, number | null, number | null], countries = 'france') => ({ code, name, brand, kcal, protein: macros[0], carbs: macros[1], fat: macros[2], countries });
  const pack = () => {
    const path = makeFoodsDb(mkdtempSync(join(tmpdir(), 'mizan-foods-')));
    const db = new Database(path);
    const add = db.prepare(
      "INSERT INTO products (code, name, brand, kcal, protein, carbs, fat, countries, category, popularity) VALUES (@code, @name, @brand, @kcal, @protein, @carbs, @fat, @countries, 'chicken-thighs', 1)",
    );
    for (const r of [
      row('2000000000011', 'Haut de cuisse de poulet', 'Casino', 0, [0, 0, 0]),
      row('2000000000028', 'Haut de cuisse de poulet', 'A', 212, [17, 0, 16]),
      row('2000000000035', 'Hauts de cuisses de poulet', 'B', 205, [17, 0.5, 15]),
      row('2000000000042', 'Haut de cuisse de poulet', 'C', 221, [17, 0, 17]),
      row('2000000000059', 'Haut de cuisse de poulet', 'Abroad', 212, [17, 0, 16], 'belgium'),
      row('990100036019', 'Poulet, haut de cuisse, viande crue', 'CIQUAL', 116, [19.7, 0, 4.1]),
      row('2000000000066', 'Licorne grillée', 'X', 0, [0, 0, 0]),
    ]) add.run(r);
    db.exec("INSERT INTO products_fts (products_fts) VALUES ('rebuild')");
    db.close();
    return new FoodDb(path);
  };

  it('are estimated from products of the same name, or left unknown', () => {
    const foods = pack();
    const fill = (code: string) => foods.fill(foods.product(code) as Product);
    expect(fill('2000000000011')).toMatchObject({ per100g: { kcal: 212, protein: 17 }, filled: { from: 'similar', n: 5 } });
    expect(fill('2000000000066').per100g.kcal).toBeNull();
  });

  it('of water stay unknown, and macros I corrected are used as they are', () => {
    const foods = pack();
    const casino = foods.product('2000000000011') as Product;
    const empty = { kcal: null, protein: null, carbs: null, fat: null };
    expect(foods.fill({ ...casino, code: '1', name: 'Eau minérale poulet', category: 'mineral-waters', per100g: { ...casino.per100g, ...empty } }).per100g.kcal).toBeNull();
    const mine = foods.fill({ ...casino, per100g: { ...casino.per100g, protein: 20, carbs: 0, fat: 2 }, corrected: ['protein', 'carbs', 'fat'] });
    expect(mine).toMatchObject({ per100g: { kcal: 98 }, filled: { from: 'macros' } });
  });

  it('come after real ones in a search, the reference food first and the country of the language next', () => {
    const found = pack().search('haut de cuisse de poulet', 10, 'fr');
    expect(found.map((p) => p.per100g.kcal)).not.toContain(0);
    expect(found[0]?.brand).toBe('CIQUAL');
    expect(found.at(-2)?.brand).toBe('Abroad');
    expect(found.at(-1)?.brand).toBe('Casino');
  });

  it('keep the values I corrected myself', () => {
    const foods = pack();
    const mine = (p: Product): Product => (p.brand === 'Casino' ? { ...p, per100g: { ...p.per100g, kcal: 180 }, corrected: ['kcal'] } : p);
    expect(foods.search('haut cuisse poulet', 10, 'fr', mine).find((p) => p.brand === 'Casino')).toMatchObject({ per100g: { kcal: 180 } });
  });
});

describe('search', () => {
  type Row = [code: string, name: string, brand: string | null, kcal: number | null, protein?: number | null, carbs?: number | null, fat?: number | null, category?: string | null, popularity?: number];
  /** Made-up products, and enough labels saying a word for its spelling to be known. */
  const pack = (rows: Row[], common: string[] = []) => {
    const path = makeFoodsDb(mkdtempSync(join(tmpdir(), 'mizan-foods-')));
    const db = new Database(path);
    const add = db.prepare("INSERT INTO products (code, name, brand, kcal, protein, carbs, fat, category, popularity, countries) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'france')");
    for (const [code, name, brand, kcal, protein = 0, carbs = 0, fat = 0, category = null, popularity = 0] of rows) add.run(code, name, brand, kcal, protein, carbs, fat, category, popularity);
    common.forEach((word, w) => {
      for (let i = 0; i < 60; i++) add.run(`21${w}${String(i).padStart(10, '0')}`, `Plat préparé ${word === 'sriracha' && i % 2 ? 'sauce' : 'au'} ${word} numéro ${i}`, 'Filler', 100, 5, 10, 4, null, 0);
    });
    db.exec("INSERT INTO products_fts (products_fts) VALUES ('rebuild')");
    db.close();
    return new FoodDb(path);
  };
  const sauces: Row[] = [
    ['2000000001001', 'Sriracha', 'A', 125, 0, 31, 0, 'sriracha-sauces', 90],
    ['2000000001002', 'Sauce sriracha', 'B', 130, 1.2, 29, 0.6, 'sriracha-sauces', 40],
    ['2000000001003', 'Sauce Sriracha', 'C', 120, 1, 28, 0.5, 'sriracha-sauces', 30],
    ['2000000001010', 'Sauce Sriracha', 'Carrefour', 139, 0.9, 32, 0.5, 'sriracha-sauces', 1],
  ];
  const first = (foods: FoodDb, q: string) => {
    const [top] = foods.search(q, 20, 'fr');
    return top && [top.name, top.brand, top.per100g.kcal, top.preferred ?? false];
  };

  it('puts my usual brand first for what is sold in packs', () => {
    const foods = pack([...sauces, ['990100011008', 'Ketchup, préemballé', 'CIQUAL', 108, 1.2, 23.7, 0.2], ['2000000001020', 'Ketchup', 'Carrefour', 103, 1.1, 24, 0.5], ['2000000001021', 'Ketchup', 'Known', 102, 1.2, 23, 0.1, null, 500]]);
    expect(first(foods, 'sriracha')).toEqual(['Sauce Sriracha', 'Carrefour', 139, true]);
    expect(foods.search('ketchup', 20, 'fr').map((p) => p.brand)).toEqual(['Carrefour', 'CIQUAL', 'Known']);
  });

  it('keeps the reference tables for fresh and plain foods', () => {
    const foods = pack([['990100025996', 'Saumon, cuit, sans précision (aliment moyen)', 'CIQUAL', 205, 23.2, 0.6, 12.2], ['2000000001030', 'Saumon', 'Carrefour', 233, 21, 1, 16, 'salmon-steaks', 50]]);
    expect(first(foods, 'saumon')).toEqual(['Saumon, cuit, sans précision (aliment moyen)', 'CIQUAL', 205, true]);
  });

  it.each([
    ['next to no energy', 2, 0, 0.5, 0],
    ['energy its macros do not give', 400, 0.9, 32, 0.5],
    ['energy far from similar sauces', 300, 1, 73, 0.4],
    ['no macros', 139, null, null, null],
  ] as const)('refuses my usual brand with %s', (_, kcal, protein, carbs, fat) => {
    const foods = pack([...sauces.slice(0, 3), ['2000000001010', 'Sauce Sriracha', 'Carrefour', kcal, protein, carbs, fat, 'sriracha-sauces', 1]]);
    const found = foods.search('sriracha', 20, 'fr');
    expect(found[0]?.brand).toBe('A');
    expect(found.some((p) => p.preferred)).toBe(false);
  });

  it('lists wrong labels last and says so, whatever the brand', () => {
    const foods = pack([...sauces, ['2000000001004', 'Sriracha', 'Wrong', 700, 1, 30, 0, 'sriracha-sauces', 900]]);
    expect(foods.search('sriracha', 20, 'fr').at(-1)).toMatchObject({ brand: 'Wrong', doubtful: true });
  });

  it('leaves another brand alone when its name was typed', () => {
    const foods = pack([['2000000001040', 'Tartinella', 'Tartinella', 539, 6, 57, 31, null, 800], ['2000000001041', 'Tartinella muffin', 'Carrefour', 400, 6, 50, 20]]);
    expect(first(foods, 'tartinella')?.[1]).toBe('Tartinella');
  });

  it('keeps water, tea and diet cola at 0, neither unknown nor doubtful', () => {
    const foods = pack([
      ['990100018066', 'Eau du robinet', 'CIQUAL', 0],
      ['990100018020', 'Thé infusé, sans sucres ajoutés', 'CIQUAL', 0.4, 0.1],
      ['990100018060', 'Cola, sans sucres ajoutés, avec édulcorants', 'CIQUAL', 1, 0, 0.25],
      ['2000000001050', 'Cola zéro', 'Carrefour', 0, 0, 0, 0, 'diet-cola-soft-drink'],
      ['2000000001051', 'Eau de source', 'Carrefour', 0, 0, 0, 0, 'spring-waters'],
    ]);
    for (const q of ['eau', 'eau de source', 'thé', 'coca zéro', 'cola zéro']) {
      const found = foods.search(q, 20, 'fr');
      expect(found.length, q).toBeGreaterThan(0);
      expect(found.filter((p) => p.doubtful || (p.per100g.kcal ?? 9) > 1), q).toEqual([]);
    }
  });

  it('forgives one slip, the plural, the gender and small words', () => {
    const foods = pack([...sauces, ['990100036006', 'Poulet, cuisse, viande rôtie/cuite au four', 'CIQUAL', 171, 24.8, 0, 8], ['2000000001060', 'Hauts de cuisse de poulet', 'A', 212, 17, 0, 16], ['2000000001061', 'Filet de cabillaud', 'A', 78, 18, 0.5, 0.6]], ['sriracha', 'cabillaud']);
    expect(first(foods, 'siracha')?.slice(1)).toEqual(['Carrefour', 139, true]);
    expect(foods.search('filets cabilaud', 20, 'fr').map((p) => p.name)).toEqual(['Filet de cabillaud']);
    for (const q of ['hautes cuisses de poulet', 'haut cuisse poulet', 'hautes cuisses de poulets']) {
      expect(foods.search(q, 20, 'fr').map((p) => p.per100g.kcal), q).toEqual([171, 212]);
    }
  });

  it('never puts another food in the place of the one I said', () => {
    const foods = pack([
      ['2000000001080', 'Colines', 'Carrefour', 369, 1, 90, 1, 'candies', 50],
      ['990100026129', 'Lieu jaune ou colin, cru', 'CIQUAL', 75.5, 17, 0, 0.8],
      ['990100026192', 'Lieu jaune ou colin, cuit', 'CIQUAL', 97.8, 22, 0, 1],
      ['2000000001081', 'Gaufrettes', 'Carrefour', 533, 5, 60, 30, 'wafers', 50],
      ['990100023850', 'Gaufre bruxelloise ou liégeoise nature, artisanale', 'CIQUAL', 301, 6, 37, 14],
      ['2000000001082', 'Sauce Nems', 'Carrefour', 123, 1, 29, 0.1, 'sauces', 50],
      ['990100025674', 'Nem ou pâté impérial, préemballé, cuit (aliment moyen)', 'CIQUAL', 216, 8, 21, 11],
      ['2000000001083', 'Gigot de mouton moutarde', 'Carrefour', 136, 18, 1, 6.7, null, 50],
      ['990100021006', 'Mouton, gigot cru', 'CIQUAL', 225, 18, 0, 17],
    ]);
    expect(['colin', 'gaufre', 'nems', 'gigot'].map((q) => first(foods, q)?.slice(1))).toEqual([
      ['CIQUAL', 97.8, true],
      ['CIQUAL', 301, true],
      ['CIQUAL', 216, true],
      ['CIQUAL', 225, true],
    ]);
  });

  it('takes the drink rather than its powder, the syrup rather than the drink made of it, beef rather than horse, the fish of a fillet', () => {
    const foods = pack([
      ['990100018151', 'Café au lait, café crème ou cappuccino, instantané ou non, sans sucres ajoutés, prêt à boire', 'CIQUAL', 21.5, 1.4, 2.5, 0.7],
      ['990100018160', 'Café au lait ou cappuccino, poudre soluble', 'CIQUAL', 416, 12, 68, 10],
      ['990100018058', "Boisson préparée à partir de sirop à diluer type menthe, fraise, etc, sucré, dilué dans l'eau", 'CIQUAL', 31.2, 0, 7.7, 0],
      ['2000000001090', 'Sirop de fraise', 'Carrefour', 309, 0, 77, 0, 'syrups', 50],
      ['990100006100', 'Boeuf, entrecôte, partie maigre grillée/poêlée', 'CIQUAL', 198, 27, 0, 10],
      ['990100006908', 'Cheval, entrecôte grillée/poêlée', 'CIQUAL', 169, 28, 0, 6],
      ['990100026192', 'Lieu jaune ou colin, cuit', 'CIQUAL', 97.8, 22, 0, 1],
      ['2000000001091', 'Filet de colin', 'Breaded', 170, 12, 15, 7, null, 50],
    ]);
    expect(['cappuccino', 'sirop de fraise', 'entrecôte', 'filet de colin', 'entrecôte de cheval'].map((q) => foods.search(q, 20, 'fr')[0]?.per100g.kcal)).toEqual([21.5, 309, 198, 97.8, 169]);
  });

  it('never takes a dry product for the dish, nor a breaded fillet for a plain one', () => {
    const foods = pack([
      ['990100025400', 'Risotto aux fromages, préemballé', 'CIQUAL', 134, 3, 18, 5],
      ['2000000001100', 'Risotto', 'Carrefour', 347, 8, 76, 1, 'risottos', 50],
      ['990100026200', 'Merlan, frit', 'CIQUAL', 187, 20, 5, 9],
      ['990100026201', 'Merlan, cuit à la vapeur, sans sel ajouté', 'CIQUAL', 92, 21, 0, 0.8],
    ]);
    expect(['risotto', 'filet de merlan'].map((q) => foods.search(q, 20, 'fr')[0]?.per100g.kcal)).toEqual([134, 92]);
  });

  it('takes the plate rather than the packet, unless it was asked for or there is no other', () => {
    const foods = pack([
      ['990100020535', 'Lentille corail, sèche', 'CIQUAL', 328, 24, 49, 2],
      ['990100020589', "Lentille corail, bouillie/cuite à l'eau", 'CIQUAL', 123, 9, 18, 0.5],
      ['990100009640', 'Blé de Khorasan, cru', 'CIQUAL', 342, 15, 60, 2],
      ['990100009641', 'Blé de Khorasan complet soufflé', 'CIQUAL', 378, 15, 70, 3],
      ['990100012500', 'Crottin de chèvre, au lait cru', 'CIQUAL', 384, 20, 1, 33],
      ['990100012501', 'Crottin de Chavignol (fromage de chèvre)', 'CIQUAL', 318, 19, 1, 26],
      ['990100030300', 'Saucisson sec', 'CIQUAL', 418, 26, 3, 34],
      ['990100030700', "Saucisson à l'ail", 'CIQUAL', 276, 16, 3, 22],
      ['990100013160', 'Canneberge ou cranberry, séchée, sucrée', 'CIQUAL', 333, 0.2, 80, 1],
      ['990100002075', 'Jus de canneberge ou cranberry', 'CIQUAL', 49.8, 0.2, 12, 0.1],
      ['990100025947', 'Bouillon de volaille, déshydraté reconstitué', 'CIQUAL', 7.19, 0.5, 0.6, 0.3],
      ['2000000001110', 'Bouillon de poule', 'Carrefour', 248, 9, 20, 14, null, 50],
      ['990100001006', 'Vin doux', 'CIQUAL', 148, 0.1, 12, 0],
      ['2000000001111', 'Sauce au porto', 'Carrefour', 383, 2, 12, 36, 'sauces', 50],
      ['990100025955', 'Soupe asiatique, avec pâtes, préemballée à réchauffer', 'CIQUAL', 33.5, 1.5, 5, 0.6],
      ['2000000001112', 'Soupe de nouilles', 'Dry', 371, 9, 70, 6, null, 50],
      ['990100009085', 'Nouilles asiatiques cuisinées (boeuf, poulet, légumes…) non instantanées', 'CIQUAL', 140, 6, 18, 4],
      ['2000000001113', 'Nouilles chinoises', 'Dry', 361, 12, 72, 2, null, 50],
    ]);
    const kcal = (q: string) => foods.search(q, 20, 'fr')[0]?.per100g.kcal;
    expect(['lentilles corail', 'lentilles corail sèches', 'blé de khorasan', 'crottin de chèvre', 'cranberry', 'jus de cranberry', 'saucisson'].map(kcal)).toEqual([123, 328, 342, 384, 333, 49.8, 418]);
    expect(['bouillon de poule', 'porto', 'soupe de nouilles', 'nouilles chinoises'].map(kcal)).toEqual([7.19, 148, 33.5, 140]);
  });

  it('ranks the same before and after the standings are in memory, in both languages', async () => {
    const foods = pack([
      ['2000000001120', 'Compote maison', null, 60, 0, 14, 0],
      ['2000000001121', 'Compote', 'A', 61, 0, 14, 0, null, 3],
      ['2000000001122', 'Compote', 'B', 62, 0, 14, 0, null, 90],
      ['2000000001123', 'Compote de poire', 'C', null, null, null, null],
      ['2000000001124', 'Compote', 'D', 64, 0, 14, 0, null, 3],
    ]);
    const all = () => (['fr', 'en'] as const).map((l) => foods.search('compote', 20, l).map((p) => p.code));
    const before = all();
    expect(before[0]).toHaveLength(5);
    await foods.ready;
    expect(all()).toEqual(before);
  });

  it('does not correct a word that labels do use', () => {
    const foods = pack([['2000000001070', 'Cabriou', 'A', 300, 20, 1, 24]], ['cabrioux']);
    expect(foods.search('cabriou', 5, 'fr')[0]?.name).toBe('Cabriou');
  });

  it('survives anything typed', () => {
    const foods = pack(sauces);
    for (const q of ['', '"', '*', 'a', 'de la', 'NEAR(sriracha)', 'name:sriracha OR', "l'", '^', '🍅', 'sauce-', '(((']) expect(() => foods.search(q, 5, 'fr'), q).not.toThrow();
  });
});
