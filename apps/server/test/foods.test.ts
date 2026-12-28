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
