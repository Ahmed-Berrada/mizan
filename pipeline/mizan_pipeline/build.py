"""Build Mizan's offline food pack (one SQLite file) from the Open Food Facts parquet dump.

The pack is built and checked under a temporary name, then renamed over the current one: the
server keeps answering from the old file meanwhile, and picks up the new one by itself.

Usage:
    uv run python -m mizan_pipeline.build --parquet ~/.cache/mizan/raw/food.parquet \
        [--out ~/.cache/mizan/out/foods.sqlite] [--limit 10000]
"""

from __future__ import annotations

import argparse
import contextlib
import os
import sqlite3
import time
from datetime import UTC, datetime
from pathlib import Path

import duckdb

from mizan_pipeline.ciqual import add_ciqual
from mizan_pipeline.consensus import add_consensus
from mizan_pipeline.normalize import (
    additive_codes,
    front_image,
    ingredients_text,
    pick_text,
    slugify,
    stores_for,
)
from mizan_pipeline.stats import add_stats
from mizan_pipeline.usda import add_usda

NUTRIENTS = {
    "kcal": "energy-kcal",
    "protein": "proteins",
    "carbs": "carbohydrates",
    "sugars": "sugars",
    "fat": "fat",
    "sat_fat": "saturated-fat",
    "fiber": "fiber",
    "salt": "salt",
    "fvl": "fruits-vegetables-legumes-estimate-from-ingredients",
    "alcohol": "alcohol",
    "polyols": "polyols",
}

SCHEMA = """
CREATE TABLE products (
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  brand TEXT,
  quantity TEXT,
  serving_size TEXT,
  serving_g REAL,
  kcal REAL, protein REAL, carbs REAL, sugars REAL, fat REAL,
  sat_fat REAL, fiber REAL, salt REAL, fvl REAL, alcohol REAL, polyols REAL,
  nutriscore_grade TEXT,
  nutriscore_score INTEGER,
  nova INTEGER,
  additives TEXT,
  category TEXT,
  categories TEXT,
  stores TEXT,
  countries TEXT,
  quality_errors TEXT,
  img_key TEXT,
  img_rev INTEGER,
  popularity INTEGER NOT NULL DEFAULT 0,
  ingredients TEXT
);
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
"""

POST = """
CREATE INDEX products_category ON products (category, nutriscore_score);
CREATE VIRTUAL TABLE products_fts USING fts5(
  name, brand, content='products', content_rowid='rowid',
  tokenize='unicode61 remove_diacritics 2', prefix='2 3'
);
INSERT INTO products_fts (rowid, name, brand) SELECT rowid, name, brand FROM products;
INSERT INTO products_fts (products_fts) VALUES ('optimize');
"""


def _select_sql(parquet: Path, limit: int | None) -> str:
    nutrient_cols = ",\n".join(
        f"list_filter(nutriments, lambda x: x.name = '{off}')[1].\"100g\" AS {col}"
        for col, off in NUTRIENTS.items()
    )
    return f"""
    SELECT
      code, product_name, brands, quantity, serving_size,
      TRY_CAST(serving_quantity AS DOUBLE) AS serving_g,
      {nutrient_cols},
      nutriscore_grade, nutriscore_score, nova_group, additives_tags,
      compared_to_category, categories_tags[-5:] AS categories_tags,
      stores_tags, brands_tags, countries_tags, data_quality_errors_tags,
      list_transform(images, lambda x: {{'key': x.key, 'rev': x.rev}}) AS images,
      coalesce(unique_scans_n, 0) AS popularity,
      -- Only for products sold in France: the others would double the size of the pack.
      CASE WHEN list_contains(countries_tags, 'en:france') THEN ingredients_text END
        AS ingredients_text
    FROM read_parquet('{parquet}')
    WHERE code IS NOT NULL AND len(product_name) > 0 AND NOT coalesce(obsolete, false)
    {f"LIMIT {limit}" if limit else ""}
    """


def _tags(values: list[str] | None) -> str | None:
    return " ".join(slugify(v) for v in values or [] if v) or None


def _row(r: dict) -> tuple | None:
    name = pick_text(r["product_name"])
    if not name:
        return None
    image = front_image(r["images"])
    grade = r["nutriscore_grade"] if r["nutriscore_grade"] in tuple("abcde") else None
    return (
        r["code"],
        name,
        (r["brands"] or "").split(",")[0].strip() or None,
        r["quantity"],
        r["serving_size"],
        r["serving_g"],
        *(None if r[col] is None else round(r[col], 2) for col in NUTRIENTS),
        grade,
        r["nutriscore_score"] if grade else None,
        r["nova_group"],
        additive_codes(r["additives_tags"]),
        slugify(r["compared_to_category"]) if r["compared_to_category"] else None,
        _tags(r["categories_tags"]),
        " ".join(stores_for(r["stores_tags"], r["brands_tags"])) or None,
        _tags(r["countries_tags"]),
        _tags(r["data_quality_errors_tags"]),
        image[0] if image else None,
        image[1] if image else None,
        r["popularity"],
        ingredients_text(r["ingredients_text"]),
    )


def build(parquet: Path, out: Path, limit: int | None = None) -> int:
    out.parent.mkdir(parents=True, exist_ok=True)
    out.unlink(missing_ok=True)
    db = sqlite3.connect(out)
    db.executescript("PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF;" + SCHEMA)
    placeholders = ",".join("?" * 30)
    seen: set[str] = set()
    count = 0
    started = time.monotonic()

    reader = duckdb.connect().sql(_select_sql(parquet, limit)).to_arrow_reader(batch_size=50_000)
    for batch in reader:
        rows = []
        for r in batch.to_pylist():
            row = _row(r)
            if row and row[0] not in seen:
                seen.add(row[0])
                rows.append(row)
        db.executemany(f"INSERT INTO products VALUES ({placeholders})", rows)
        count += len(rows)
        print(f"  {count:>9,} products  ({time.monotonic() - started:.0f}s)", flush=True)

    print("indexing + full-text search...", flush=True)
    db.executescript(POST)
    db.executemany(
        "INSERT INTO meta VALUES (?, ?)",
        [
            ("schema_version", "2"),
            ("built_at", datetime.now(UTC).isoformat(timespec="seconds")),
            ("product_count", str(count)),
            ("source", "Open Food Facts (https://world.openfoodfacts.org)"),
            ("license", "ODbL 1.0 (database), DbCL 1.0 (contents)"),
        ],
    )
    db.commit()
    db.close()
    print("category statistics...", flush=True)
    add_stats(out)
    db = sqlite3.connect(out)
    db.execute("VACUUM")
    db.close()
    return count


class BadPackError(Exception):
    """The file isn't a usable food pack."""


FOOD_TABLES = ("category_stats", "product_consensus")


def check_pack(path: Path, tables: tuple[str, ...] = FOOD_TABLES) -> int:
    """Check that the server can use this pack. Returns its product count, also saved in `meta`."""
    try:
        with contextlib.closing(sqlite3.connect(path)) as db, db:
            problem = db.execute("PRAGMA quick_check(1)").fetchone()[0]
            if problem != "ok":
                raise BadPackError(f"{path}: {problem}")
            count = db.execute("SELECT count(*) FROM products").fetchone()[0]
            if count == 0:
                raise BadPackError(f"{path}: no products")
            for table in tables:
                db.execute(f"SELECT 1 FROM {table} LIMIT 1")
            name = db.execute("SELECT name FROM products LIMIT 1").fetchone()[0]
            word = max(
                "".join(c if c.isalnum() else " " for c in name).split(), key=len, default=""
            )
            search = "SELECT 1 FROM products_fts WHERE products_fts MATCH ? LIMIT 1"
            if word and not db.execute(search, (f'"{word}"',)).fetchone():
                raise BadPackError(f"{path}: full-text search finds nothing")
            db.execute("INSERT OR REPLACE INTO meta VALUES ('product_count', ?)", (str(count),))
            return count
    except sqlite3.Error as error:
        raise BadPackError(f"{path}: {error}") from error


def publish(
    draft: Path,
    out: Path,
    *,
    allow_smaller: bool = False,
    tables: tuple[str, ...] = FOOD_TABLES,
) -> int:
    """Check a finished draft and put it in place of the current pack in one step."""
    count = check_pack(draft, tables)
    if out.exists() and not allow_smaller:
        try:
            with contextlib.closing(sqlite3.connect(out)) as db:
                current = db.execute("SELECT count(*) FROM products").fetchone()[0]
        except sqlite3.Error:
            current = 0  # The current file is broken: anything valid is better.
        if count < current / 2:
            raise BadPackError(
                f"{count} products, {current} in the current pack: kept the current one "
                "(--allow-smaller to replace it anyway)"
            )
    with draft.open("rb") as f:
        os.fsync(f.fileno())
    draft.replace(out)
    return count


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--parquet", type=Path, required=True)
    parser.add_argument("--out", type=Path, default=Path("~/.cache/mizan/out/foods.sqlite"))
    parser.add_argument("--limit", type=int, default=None)
    parser.add_argument("--usda", type=Path, default=None, help="USDA SR Legacy CSV zip to add")
    parser.add_argument(
        "--ciqual", type=Path, default=None, help="folder with CIQUAL alim.xml and compo.xml"
    )
    parser.add_argument(
        "--allow-smaller",
        action="store_true",
        help="replace the current pack even with less than half its products",
    )
    args = parser.parse_args()
    out: Path = args.out.expanduser()
    draft = out.with_name(f"{out.name}.building")
    try:
        build(args.parquet.expanduser(), draft, args.limit)
        if args.usda:
            add_usda(args.usda.expanduser(), draft)
        if args.ciqual:
            folder = args.ciqual.expanduser()
            add_ciqual(folder / "alim.xml", folder / "compo.xml", draft)
        print("consistency groups...", flush=True)
        add_consensus(draft)
        print("checking...", flush=True)
        count = publish(draft, out, allow_smaller=args.allow_smaller)
    except BadPackError as error:
        raise SystemExit(f"not published: {error}") from error
    finally:
        draft.unlink(missing_ok=True)
    print(f"done: {count:,} products, {out.stat().st_size / 1e6:,.0f} MB -> {out}")


if __name__ == "__main__":
    main()
