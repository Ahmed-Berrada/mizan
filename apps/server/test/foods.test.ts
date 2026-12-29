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
