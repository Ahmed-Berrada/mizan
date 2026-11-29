import Database from 'better-sqlite3-multiple-ciphers';

/** One product from the read-only food database built by pipeline/. */
export interface Product {
  code: string;
  name: string;
  brand: string | null;
  quantity: string | null;
  servingSize: string | null;
  servingG: number | null;
  per100g: {
    kcal: number | null;
    protein: number | null;
    carbs: number | null;
    sugars: number | null;
    fat: number | null;
    satFat: number | null;
    fiber: number | null;
    salt: number | null;
    fvl: number | null;
  };
  nutriscore: { grade: string; points: number | null } | null;
  nova: number | null;
  additives: string[];
  category: string | null;
  categories: string[];
  stores: string[];
  countries: string[];
  image: { key: string; rev: number } | null;
  popularity: number;
}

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
  nutriscore_grade: string | null;
  nutriscore_score: number | null;
  nova: number | null;
  additives: string | null;
  category: string | null;
  categories: string | null;
  stores: string | null;
  countries: string | null;
  img_key: string | null;
  img_rev: number | null;
  popularity: number;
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
    image: row.img_key && row.img_rev ? { key: row.img_key, rev: row.img_rev } : null,
    popularity: row.popularity,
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

  constructor(path: string) {
    this.db = new Database(path, { readonly: true, fileMustExist: true });
    this.db.pragma('query_only = ON');
    this.byCode = this.db.prepare('SELECT * FROM products WHERE code = ?');
    // bm25 relevance first, then popularity (log-damped) as a tie-breaker.
    this.searchStmt = this.db.prepare(`
      SELECT p.* FROM products_fts f JOIN products p ON p.rowid = f.rowid
      WHERE products_fts MATCH ?
      ORDER BY bm25(products_fts, 2.0, 1.0) - ln(1 + p.popularity) * 0.5
      LIMIT ?`);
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
