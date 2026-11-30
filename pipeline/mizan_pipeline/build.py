"""Build Mizan's offline food pack (one SQLite file) from the Open Food Facts parquet dump.

Usage:
    uv run python -m mizan_pipeline.build --parquet ~/.cache/mizan/raw/food.parquet \
        [--out ~/.cache/mizan/out/foods.sqlite] [--limit 10000]
"""

from __future__ import annotations

import argparse
import sqlite3
import time
from datetime import UTC, datetime
from pathlib import Path

import duckdb

from mizan_pipeline.ciqual import add_ciqual
from mizan_pipeline.consensus import add_consensus
from mizan_pipeline.normalize import additive_codes, front_image, pick_text, slugify, stores_for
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
  popularity INTEGER NOT NULL DEFAULT 0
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
      coalesce(unique_scans_n, 0) AS popularity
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
    )


def build(parquet: Path, out: Path, limit: int | None = None) -> int:
    out.parent.mkdir(parents=True, exist_ok=True)
    out.unlink(missing_ok=True)
    db = sqlite3.connect(out)
    db.executescript("PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF;" + SCHEMA)
    placeholders = ",".join("?" * 29)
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


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--parquet", type=Path, required=True)
    parser.add_argument("--out", type=Path, default=Path("~/.cache/mizan/out/foods.sqlite"))
    parser.add_argument("--limit", type=int, default=None)
    parser.add_argument("--usda", type=Path, default=None, help="USDA SR Legacy CSV zip to add")
    parser.add_argument(
        "--ciqual", type=Path, default=None, help="folder with CIQUAL alim.xml and compo.xml"
    )
    args = parser.parse_args()
    count = build(args.parquet.expanduser(), args.out.expanduser(), args.limit)
    out = args.out.expanduser()
    if args.usda:
        count += add_usda(args.usda.expanduser(), out)
    if args.ciqual:
        folder = args.ciqual.expanduser()
        count += add_ciqual(folder / "alim.xml", folder / "compo.xml", out)
    print("consistency groups...", flush=True)
    add_consensus(out)
    size_mb = args.out.expanduser().stat().st_size / 1e6
    print(f"done: {count:,} products, {size_mb:,.0f} MB -> {args.out.expanduser()}")


if __name__ == "__main__":
    main()
