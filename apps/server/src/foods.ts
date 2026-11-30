import type { CategoryStats, Product } from '@mizan/core';
import Database from 'better-sqlite3-multiple-ciphers';

export type { Product };

interface ProductRow {
  code: string;
  name: string;
  brand: string | null;
  quantity: string | null;
  serving_size: string | null;
  serving_g: number | null;
  kcal: number | null;
  protein: number | null;
  carbs: number | null;
  sugars: number | null;
  fat: number | null;
  sat_fat: number | null;
  fiber: number | null;
  salt: number | null;
  fvl: number | null;
  alcohol: number | null;
  polyols: number | null;
  nutriscore_grade: string | null;
  nutriscore_score: number | null;
  nova: number | null;
  additives: string | null;
  category: string | null;
  categories: string | null;
  stores: string | null;
  countries: string | null;
  quality_errors: string | null;
  img_key: string | null;
  img_rev: number | null;
  popularity: number;
  c_n?: number | null;
  c_kcal?: number | null;
  c_sugars?: number | null;
  c_fat?: number | null;
  c_sat_fat?: number | null;
  c_salt?: number | null;
  c_protein?: number | null;
}

const words = (value: string | null): string[] => (value ? value.split(' ') : []);

function toProduct(row: ProductRow): Product {
  return {
    code: row.code,
    name: row.name,
    brand: row.brand,
    quantity: row.quantity,
    servingSize: row.serving_size,
    servingG: row.serving_g,
    per100g: {
      kcal: row.kcal,
      protein: row.protein,
      carbs: row.carbs,
      sugars: row.sugars,
      fat: row.fat,
      satFat: row.sat_fat,
      fiber: row.fiber,
      salt: row.salt,
      fvl: row.fvl,
      alcohol: row.alcohol,
      polyols: row.polyols,
    },
    nutriscore: row.nutriscore_grade
      ? { grade: row.nutriscore_grade, points: row.nutriscore_score }
      : null,
    nova: row.nova,
    additives: words(row.additives),
    category: row.category,
    categories: words(row.categories),
    stores: words(row.stores),
    countries: words(row.countries),
    qualityErrors: words(row.quality_errors),
    image: row.img_key && row.img_rev ? { key: row.img_key, rev: row.img_rev } : null,
    popularity: row.popularity,
    consensus: row.c_n
      ? {
          n: row.c_n,
          kcal: row.c_kcal ?? null,
          sugars: row.c_sugars ?? null,
          fat: row.c_fat ?? null,
          satFat: row.c_sat_fat ?? null,
          salt: row.c_salt ?? null,
          protein: row.c_protein ?? null,
        }
      : null,
  };
}

/**
 * Turn free text into a safe FTS5 query: each word becomes a quoted prefix term, so user
 * input can never inject FTS operators (NEAR, OR, column filters, parentheses...).
 */
export function toFtsQuery(text: string): string | null {
  const terms = text
    .normalize('NFKC')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 0)
    .slice(0, 8);
  if (terms.length === 0) return null;
  return terms.map((t) => `"${t}"*`).join(' ');
}

export interface FoodMeta {
  productCount: number;
  builtAt: string | null;
}

export class FoodDb {
  private readonly db: Database.Database;
  private readonly byCode: Database.Statement<[string], ProductRow>;
  private readonly searchStmt: Database.Statement<[string, number], ProductRow>;
  private readonly candidatesStmt: Database.Statement<[{ category: string; store: string; limit: number }], ProductRow>;

  constructor(path: string) {
    this.db = new Database(path, { readonly: true, fileMustExist: true });
    this.db.pragma('query_only = ON');
    const hasConsensus = Boolean(
      this.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'product_consensus'").get(),
    );
    // Duplicate-entry medians, when the pack has them (pipeline/mizan_pipeline/consensus.py).
    const withConsensus = hasConsensus
      ? `SELECT p.*, c.n AS c_n, c.kcal AS c_kcal, c.sugars AS c_sugars, c.fat AS c_fat, c.sat_fat AS c_sat_fat,
           c.salt AS c_salt, c.protein AS c_protein
         FROM products p LEFT JOIN product_consensus c ON c.code = p.code`
      : 'SELECT p.* FROM products p';
    this.byCode = this.db.prepare(`${withConsensus} WHERE p.code = ?`);
    // bm25 relevance, boosted by popularity (log-damped); entries without brand, energy or
    // Nutri-Score sink, since they're usually incomplete or junk.
    this.searchStmt = this.db.prepare(`
      SELECT p.* FROM products_fts f JOIN products p ON p.rowid = f.rowid
      WHERE products_fts MATCH ?
      ORDER BY bm25(products_fts, 2.0, 1.0) - ln(1 + p.popularity) * 0.5
        + (p.brand IS NULL) * 4 + (p.kcal IS NULL) * 4 + (p.nutriscore_grade IS NULL) * 2
      LIMIT ?`);
    // Same comparison category, scored products only, best Nutri-Score first. The store filter
    // matches whole words in the space-separated stores column ('' = any store).
    this.candidatesStmt = this.db.prepare(`
      ${withConsensus}
      WHERE p.category = @category AND p.nutriscore_grade IS NOT NULL
        AND (@store = '' OR ' ' || coalesce(p.stores, '') || ' ' LIKE '% ' || @store || ' %')
      ORDER BY p.nutriscore_score, p.popularity DESC
      LIMIT @limit`);
  }

  /** Products from the same comparison category, for alternatives. */
  candidates(category: string, store: string | undefined, limit: number): Product[] {
    return this.candidatesStmt.all({ category, store: store ?? '', limit }).map(toProduct);
  }

  product(code: string): Product | null {
    const row = this.byCode.get(code);
    return row ? toProduct(row) : null;
  }

  search(text: string, limit: number): Product[] {
    const query = toFtsQuery(text);
    if (!query) return [];
    return this.searchStmt.all(query, limit).map(toProduct);
  }

  private readonly statsCache = new Map<string, CategoryStats>();

  /** Median/MAD per nutrient for a comparison category ({} when unknown or too small). */
  categoryStats(category: string | null): CategoryStats {
    if (!category) return {};
    const cached = this.statsCache.get(category);
    if (cached) return cached;
    const hasTable = this.db
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'category_stats'")
      .get();
    const rows = hasTable
      ? (this.db.prepare('SELECT nutrient, n, median, mad FROM category_stats WHERE category = ?').all(category) as {
          nutrient: string;
          n: number;
          median: number;
          mad: number;
        }[])
      : [];
    const key: Record<string, keyof CategoryStats> = {
      kcal: 'kcal',
      sugars: 'sugars',
      fat: 'fat',
      sat_fat: 'satFat',
      salt: 'salt',
      protein: 'protein',
    };
    const stats: CategoryStats = {};
    for (const r of rows) {
      const k = key[r.nutrient];
      if (k) stats[k] = { n: r.n, median: r.median, mad: r.mad };
    }
    if (this.statsCache.size > 5000) this.statsCache.clear();
    this.statsCache.set(category, stats);
    return stats;
  }

  meta(): FoodMeta {
    const rows = this.db.prepare('SELECT key, value FROM meta').all() as {
      key: string;
      value: string;
    }[];
    const meta = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    return { productCount: Number(meta.product_count ?? 0), builtAt: meta.built_at ?? null };
  }

  close(): void {
    this.db.close();
  }
}
