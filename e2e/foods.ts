import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * A few foods for the journeys, with the schema of pipeline/mizan_pipeline/build.py. The reference
 * entries carry the codes packages/core/src/common-foods.ts asks for, with rounded values; the
 * branded one is made up.
 */
const FOODS = [
  // code, name, brand, kcal, protein, carbs, fat
  ['990000171477', 'Chicken breast, cooked', 'USDA', 165, 31, 0, 3.6],
  ['990000173944', 'Bananas, raw', 'USDA', 89, 1.1, 23, 0.3],
  ['990000171287', 'Egg, whole, raw', 'USDA', 143, 12.6, 0.7, 9.5],
  ['2000000000017', 'Crunchy granola', 'Test Farm', 450, 10, 60, 18],
] as const;

export function makeFoodsDb(dir: string): string {
  const path = join(dir, 'foods.sqlite');
  const db = new DatabaseSync(path);
  db.exec(`
    CREATE TABLE products (
      code TEXT NOT NULL UNIQUE, name TEXT NOT NULL, brand TEXT, quantity TEXT, serving_size TEXT,
      serving_g REAL, kcal REAL, protein REAL, carbs REAL, sugars REAL, fat REAL, sat_fat REAL,
      fiber REAL, salt REAL, fvl REAL, alcohol REAL, polyols REAL, nutriscore_grade TEXT, nutriscore_score INTEGER, nova INTEGER,
      additives TEXT, category TEXT, categories TEXT, stores TEXT, countries TEXT, quality_errors TEXT, img_key TEXT,
      img_rev INTEGER, popularity INTEGER NOT NULL DEFAULT 0, ingredients TEXT);
    CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE VIRTUAL TABLE products_fts USING fts5(name, brand, content='products', content_rowid='rowid',
      tokenize='unicode61 remove_diacritics 2', prefix='2 3');
  `);
  const insert = db.prepare('INSERT INTO products (code, name, brand, kcal, protein, carbs, fat) VALUES (?, ?, ?, ?, ?, ?, ?)');
  for (const food of FOODS) insert.run(...food);
  db.exec('INSERT INTO products_fts (rowid, name, brand) SELECT rowid, name, brand FROM products');
  db.prepare("INSERT INTO meta VALUES ('product_count', ?), ('built_at', '2026-01-01T00:00:00+00:00')").run(String(FOODS.length));
  db.close();
  return path;
}
