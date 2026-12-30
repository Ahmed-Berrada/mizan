import Database from 'better-sqlite3-multiple-ciphers';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createApp } from '../src/app';
import { BeautyDb } from '../src/beauty';
import { CareOptions } from '../src/careoptions';
import { shippedGlossary, shippedLists } from '../src/caredata';
import { FoodDb } from '../src/foods';
import { ProductLookup } from '../src/lookup';
import type { PhotoReader } from '../src/ocr';
import type { FetchText } from '../src/outbound';
import { Push } from '../src/push';
import { speechReader, type SpeechReader } from '../src/speech';
import { Vault } from '../src/vault';
import { CareWatch } from '../src/watch';

export const PASS = 'correct horse battery staple';
export const LOGIN = 'me@example.com';

/** A tiny food database with the same schema as the pipeline output. */
export function makeFoodsDb(dir: string, name = 'foods.sqlite'): string {
  const path = join(dir, name);
  const db = new Database(path);
  db.exec(`
    CREATE TABLE products (
      code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, brand TEXT, quantity TEXT, serving_size TEXT,
      serving_g REAL, kcal REAL, protein REAL, carbs REAL, sugars REAL, fat REAL, sat_fat REAL,
      fiber REAL, salt REAL, fvl REAL, alcohol REAL, polyols REAL, nutriscore_grade TEXT, nutriscore_score INTEGER, nova INTEGER,
      additives TEXT, category TEXT, categories TEXT, stores TEXT, countries TEXT, quality_errors TEXT, img_key TEXT,
      img_rev INTEGER, popularity INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE VIRTUAL TABLE products_fts USING fts5(name, brand, content='products', content_rowid='rowid',
      tokenize='unicode61 remove_diacritics 2', prefix='2 3');
  `);
  const insert = db.prepare(`INSERT INTO products (code, name, brand, kcal, protein, nutriscore_grade,
    nutriscore_score, nova, additives, category, stores, img_key, img_rev, popularity)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  insert.run('3017620422003', 'Nutella', 'Ferrero', 539, 6.3, 'e', 26, 4, 'e322', 'cocoa-and-hazelnuts-spreads', 'carrefour auchan', 'front_fr', 12, 5000);
  insert.run('3033490004743', 'Skyr nature', 'Danone', 57, 10, 'a', -4, 1, null, 'skyrs', 'lidl', null, null, 900);
  insert.run('2000000000001', 'Skyr à la fraise', 'Milbona', 80, 9, 'b', 1, 3, 'e412', 'skyrs', 'lidl', null, null, 300);
  for (const code of ['0013000006408', '0042100005264', '20000001', '01234565', '0012345000065']) {
    db.prepare('INSERT INTO products (code, name, category) VALUES (?, ?, ?)').run(code, `Item ${code}`, 'items');
  }
  db.exec(`CREATE TABLE product_consensus (code TEXT PRIMARY KEY, n INTEGER NOT NULL, kcal REAL, sugars REAL, fat REAL,
      sat_fat REAL, salt REAL, protein REAL);
    INSERT INTO product_consensus VALUES ('3017620422003', 4, 539, 56.3, 30.9, 10.6, 0.107, 6.3);`);
  db.exec(`UPDATE products SET carbs = 4, sugars = 4, fat = 0.2, sat_fat = 0.1, fiber = 0, salt = 0.1 WHERE code = '3033490004743';
    UPDATE products SET carbs = 11, sugars = 10, fat = 0.5, sat_fat = 0.3, fiber = 0, salt = 0.1 WHERE code = '2000000000001';
    UPDATE products SET carbs = 57.5, sugars = 56.3, fat = 30.9, sat_fat = 10.6, fiber = 0, salt = 0.1 WHERE code = '3017620422003';`);
  db.exec(`INSERT INTO products_fts (rowid, name, brand) SELECT rowid, name, brand FROM products;
    INSERT INTO meta VALUES ('product_count', '3'), ('built_at', '2026-11-29T20:00:00+00:00');`);
  db.close();
  return path;
}

/** A tiny cosmetics database with the same schema as pipeline/mizan_pipeline/beauty.py. */
export function makeBeautyDb(dir: string, { kinds = true } = {}): string {
  const path = join(dir, 'beauty.sqlite');
  const db = new Database(path);
  db.exec(`
    CREATE TABLE products (code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, brand TEXT, quantity TEXT, ingredients TEXT,
      countries TEXT, img_key TEXT, img_rev INTEGER, list_img_key TEXT, list_img_rev INTEGER, popularity INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE VIRTUAL TABLE products_fts USING fts5(name, brand, content='products', content_rowid='rowid',
      tokenize='unicode61 remove_diacritics 2', prefix='2 3');`);
  const insert = db.prepare('INSERT INTO products VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  insert.run('3600551119922', 'Lait de toilette', 'Mixa', '250 ml', 'AQUA/WATER, GLYCERIN, BUTYLPHENYL METHYLPROPIONAL, PARFUM/FRAGRANCE, DIMETHICONE', 'france', 'front_fr', 4, 'ingredients_fr', 7, 300);
  insert.run('3600000000017', 'Shampooing karité', 'Dop', null, null, 'france', '../../evil', 1, null, null, 5);
  if (kinds) {
    db.exec("ALTER TABLE products ADD COLUMN kind TEXT; UPDATE products SET kind = 'shampoo' WHERE code = '3600000000017'; UPDATE products SET kind = 'body-cream' WHERE code = '3600551119922'");
    const more = db.prepare('INSERT INTO products (code, name, brand, ingredients, countries, img_key, img_rev, popularity, kind) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
    const clean = 'AQUA, GLYCERIN, CETEARYL ALCOHOL, DIMETHICONE, TOCOPHEROL';
    more.run('3600000000024', 'Lait corps doux', 'Marque A', clean, 'france belgium', 'front_fr', 3, 10, 'body-cream');
    more.run('3600000000031', 'Body lotion', 'Brand B', `${clean}, PANTHENOL`, 'germany', null, null, 900, 'body-cream');
    more.run('3600000000048', 'Shampooing doux', 'Marque A', clean, 'france', null, null, 900, 'shampoo');
  }
  db.exec('INSERT INTO products_fts (rowid, name, brand) SELECT rowid, name, brand FROM products');
  db.close();
  return path;
}

const lists = shippedLists();
const glossary = shippedGlossary();

export function setup(allowedLogins: string[] = [LOGIN], options: { readPhoto?: PhotoReader; watch?: CareWatch; kinds?: boolean; lookup?: FetchText; readSpeech?: SpeechReader; push?: (dataDir: string, vault: Vault) => Push } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'mizan-test-'));
  const foods = new FoodDb(makeFoodsDb(dir));
  let clock = 1_000_000;
  const vault = new Vault({ dataDir: join(dir, 'data'), memoryKib: 1024, now: () => clock });
  const releasesDir = join(dir, 'releases');
  const beauty = new BeautyDb(makeBeautyDb(dir, { kinds: options.kinds }));
  const offline = () => Promise.reject(new Error('no network in tests'));
  const watch = options.watch ?? new CareWatch({ dataDir: join(dir, 'data'), lists, glossary, fetchText: offline, on: false });
  const readPhoto = options.readPhoto ?? (() => Promise.resolve({ ok: false as const, reason: 'no_reader' as const }));
  const push = options.push?.(join(dir, 'data'), vault) ?? new Push({ dataDir: join(dir, 'data'), vault, post: offline, contact: 'mailto:me@example.com' });
  const app = createApp({ vault, foods, beauty, watch, options: new CareOptions(beauty, watch), readPhoto, lookup: new ProductLookup(options.lookup ?? null), readSpeech: options.readSpeech ?? speechReader(''), push, allowedLogins, releasesDir });

  const request = (path: string, init: RequestInit & { token?: string; login?: string | null } = {}) => {
    const headers = new Headers(init.headers);
    const login = init.login === undefined ? LOGIN : init.login;
    if (login) headers.set('tailscale-user-login', login);
    if (init.token) headers.set('authorization', `Bearer ${init.token}`);
    if (init.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
    return app.request(path, { ...init, headers });
  };
  const json = (path: string, method: string, body: unknown, extra: { token?: string; login?: string | null } = {}) =>
    request(path, { method, body: JSON.stringify(body), ...extra });

  /** Init the vault and pair one device; returns its token. */
  const pair = async (): Promise<string> => {
    await json('/api/init', 'POST', { passphrase: PASS });
    const res = await json('/api/devices', 'POST', { passphrase: PASS, name: 'phone' });
    return ((await res.json()) as { token: string }).token;
  };

  return {
    dir,
    app,
    foods,
    releasesDir,
    vault,
    request,
    json,
    pair,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}
