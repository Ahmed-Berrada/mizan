import type { BeautyProduct } from '@mizan/core';
import Database from 'better-sqlite3-multiple-ciphers';
import { statSync } from 'node:fs';

import { codeVariants, toFtsQuery } from './foods';

interface Row {
  code: string;
  name: string;
  brand: string | null;
  quantity: string | null;
  ingredients: string | null;
  img_key: string | null;
  img_rev: number | null;
  list_img_key: string | null;
  list_img_rev: number | null;
  countries: string | null;
  popularity: number;
  /** Absent from databases built before 2026-12-29. */
  kind?: string | null;
}

/** One product of a kind, with its ingredient list. */
export interface KindRow {
  code: string;
  name: string;
  brand: string | null;
  ingredients: string;
  popularity: number;
  local: boolean;
}

/** Photo names come from the dump and end up in an address: nothing but plain names. */
const image = (key: string | null, rev: number | null) => (key && rev && /^[\w-]{1,40}$/.test(key) ? { key, rev } : null);

const toProduct = (r: Row): BeautyProduct => ({
  code: r.code,
  name: r.name,
  brand: r.brand,
  quantity: r.quantity,
  ingredients: r.ingredients,
  image: image(r.img_key, r.img_rev),
  listImage: image(r.list_img_key, r.list_img_rev),
  kind: r.kind ?? null,
});

class BeautyPack {
  private readonly db: Database.Database;
  private readonly byCode: Database.Statement<[string], Row>;
  private readonly searchStmt: Database.Statement<[string, number], Row>;
  private readonly hasKinds: boolean;
  readonly count: number;

  constructor(path: string) {
    this.db = new Database(path, { readonly: true, fileMustExist: true });
    try {
      this.db.pragma('query_only = ON');
      this.byCode = this.db.prepare('SELECT * FROM products WHERE code = ?');
      // Best match first; popular products and those with an ingredient list go up.
      this.searchStmt = this.db.prepare(`
        SELECT p.* FROM products_fts f JOIN products p ON p.rowid = f.rowid
        WHERE products_fts MATCH ?
        ORDER BY bm25(products_fts, 2.0, 1.0) - ln(1 + p.popularity) * 0.5 + (p.ingredients IS NULL) * 2
        LIMIT ?`);
      this.hasKinds = this.db.prepare("SELECT 1 FROM pragma_table_info('products') WHERE name = 'kind'").get() !== undefined;
      this.count = (this.db.prepare('SELECT count(*) AS n FROM products').get() as { n: number }).n;
      if (this.count === 0) throw new Error('no products in it');
    } catch (error) {
      this.db.close();
      throw error;
    }
  }

  product(code: string): BeautyProduct | null {
    for (const variant of codeVariants(code)) {
      const row = this.byCode.get(variant);
      if (row) return toProduct(row);
    }
    return null;
  }

  search(text: string, limit: number): BeautyProduct[] {
    const query = toFtsQuery(text);
    return query ? this.searchStmt.all(query, limit).map(toProduct) : [];
  }

  kinds(): string[] {
    if (!this.hasKinds) return [];
    return this.db.prepare<[], string>('SELECT DISTINCT kind FROM products WHERE kind IS NOT NULL').pluck().all();
  }

  ofKind(kind: string): KindRow[] {
    if (!this.hasKinds) return [];
    const rows = this.db.prepare<[string], Row>('SELECT * FROM products WHERE kind = ? AND ingredients IS NOT NULL').all(kind);
    return rows.map(({ code, name, brand, ingredients, popularity, countries }) => ({
      code,
      name,
      brand,
      ingredients: ingredients ?? '',
      popularity,
      local: (countries ?? '').split(' ').includes('france'),
    }));
  }

  close(): void {
    this.db.close();
  }
}

const CHECK_EVERY_MS = 5_000;

/**
 * The cosmetics database, optional: the server works without it, and picks it up when the file
 * appears or is replaced. A broken file changes nothing.
 */
export class BeautyDb {
  private pack: BeautyPack | null = null;
  private seen: string | null = null;
  private checkedAt = -Infinity;

  constructor(
    private readonly path: string | undefined,
    private readonly now: () => number = Date.now,
  ) {}

  private get current(): BeautyPack | null {
    if (!this.path || this.now() - this.checkedAt < CHECK_EVERY_MS) return this.pack;
    this.checkedAt = this.now();
    try {
      const st = statSync(this.path, { throwIfNoEntry: false });
      const id = st ? `${st.ino}:${st.size}:${st.mtimeMs}` : null;
      if (id === null || id === this.seen) return this.pack;
      this.seen = id;
      const next = new BeautyPack(this.path);
      this.pack?.close();
      this.pack = next;
      console.info(`cosmetics loaded: ${next.count} products`);
    } catch (error) {
      console.error('cosmetics: the file is unusable, keeping what we have', error);
    }
    return this.pack;
  }

  product(code: string): BeautyProduct | null {
    return this.current?.product(code) ?? null;
  }

  search(text: string, limit: number): BeautyProduct[] {
    return this.current?.search(text, limit) ?? [];
  }

  kinds(): string[] {
    return this.current?.kinds() ?? [];
  }

  /** Every product of a kind that has an ingredient list. */
  ofKind(kind: string): KindRow[] {
    return this.current?.ofKind(kind) ?? [];
  }

  /** Changes when the file is replaced: what was worked out from it is out of date. */
  get version(): string | null {
    return this.current ? this.seen : null;
  }

  get count(): number {
    return this.current?.count ?? 0;
  }

  close(): void {
    this.pack?.close();
    this.pack = null;
  }
}
