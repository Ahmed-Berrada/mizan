"""Build the read-only cosmetics database from the Open Beauty Facts parquet dump.

Same method as the food pack (build.py): built and checked under a temporary name, then renamed.

Usage:
    uv run python -m mizan_pipeline.beauty --parquet ~/.cache/mizan/raw/beauty.parquet \
        [--out ~/.cache/mizan/out/beauty.sqlite]
"""

from __future__ import annotations

import argparse
import contextlib
import re
import sqlite3
from datetime import UTC, datetime
from pathlib import Path

import duckdb

from mizan_pipeline.build import BadPackError, publish
from mizan_pipeline.kinds import product_kind
from mizan_pipeline.normalize import front_image, pick_text, slugify

SCHEMA = """
CREATE TABLE products (
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  brand TEXT,
  quantity TEXT,
  ingredients TEXT,
  countries TEXT,
  img_key TEXT,
  img_rev INTEGER,
  list_img_key TEXT,
  list_img_rev INTEGER,
  popularity INTEGER NOT NULL DEFAULT 0,
  -- What it is (kinds.py): 'shampoo', 'baby-shampoo'... NULL when unknown or doubtful.
  kind TEXT
);
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
"""

POST = """
CREATE VIRTUAL TABLE products_fts USING fts5(
  name, brand, content='products', content_rowid='rowid',
  tokenize='unicode61 remove_diacritics 2', prefix='2 3'
);
INSERT INTO products_fts (rowid, name, brand) SELECT rowid, name, brand FROM products;
INSERT INTO products_fts (products_fts) VALUES ('optimize');
"""

SELECT = """
SELECT
  code, product_name, brands, quantity, ingredients_text, countries_tags, categories_tags,
  list_transform(images, lambda x: {'key': x.key, 'rev': x.rev}) AS images,
  coalesce(unique_scans_n, 0) AS popularity
FROM read_parquet(?)
WHERE code IS NOT NULL AND NOT coalesce(obsolete, false)
ORDER BY popularity DESC, code
"""

MAX_LIST = 10_000
_LETTER = re.compile(r"[^\W\d_]")
_LATIN = re.compile(r"[A-Za-z\u00c0-\u024f]")
_CONTROL = re.compile(r"[\x00-\x08\x0b-\x1f\x7f]")


def _clean(value: str | None, limit: int) -> str | None:
    return _CONTROL.sub(" ", value or "").strip()[:limit] or None


def ingredient_list(entries: list[dict] | None) -> str | None:
    """The list as printed ("main"), else French, English, any. Translations to other
    alphabets are skipped: official ingredient names are Latin or English."""

    def readable(text: str) -> bool:
        letters = len(_LETTER.findall(text))
        return letters >= 3 and len(_LATIN.findall(text)) > letters * 0.7

    found = [e for e in entries or [] if e.get("text") and readable(e["text"])]
    order = {"main": 0, "fr": 1, "en": 2}
    best = min(found, key=lambda e: order.get(e.get("lang"), 3), default=None)
    return _clean(best["text"], MAX_LIST) if best else None


def list_image(images: list[dict] | None) -> tuple[str, int] | None:
    """(key, rev) of the photo of the ingredient list, French first."""
    found = {i["key"]: i.get("rev") for i in images or [] if i.get("rev")}
    keys = sorted(k for k in found if str(k).startswith("ingredients_"))
    keys.sort(key=lambda k: {"ingredients_fr": 0, "ingredients_en": 1}.get(k, 2))
    return (keys[0], int(found[keys[0]])) if keys else None


def _titles(names: list[dict] | None) -> list[str]:
    """Every name of the product, the ones pick_text prefers first."""
    order = {"fr": 0, "main": 1, "en": 2}
    known = [e for e in names or [] if e.get("text")]
    return [e["text"] for e in sorted(known, key=lambda e: order.get(e.get("lang"), 3))]


def _row(r: dict) -> tuple | None:
    code = r["code"]
    if not re.fullmatch(r"\d{6,14}", code):
        return None
    ingredients = ingredient_list(r["ingredients_text"])
    photo = list_image(r["images"])
    brand = _clean((r["brands"] or "").split(",")[0], 100)
    name = _clean(pick_text(r["product_name"]), 200)
    if not name:
        # A list without a name is still worth a scan.
        if not (ingredients or photo):
            return None
        name = brand or "Unnamed cosmetic"
    front = front_image(r["images"]) or (None, None)
    return (
        code,
        name,
        brand,
        _clean(r["quantity"], 60),
        ingredients,
        " ".join(slugify(c) for c in r["countries_tags"] or [] if c)[:500] or None,
        *front,
        *(photo or (None, None)),
        r["popularity"],
        product_kind(r["categories_tags"], _titles(r["product_name"]), brand),
    )


def build(parquet: Path, out: Path) -> int:
    out.parent.mkdir(parents=True, exist_ok=True)
    out.unlink(missing_ok=True)
    seen: set[str] = set()
    with contextlib.closing(sqlite3.connect(out)) as db, db:
        db.executescript(SCHEMA)
        reader = duckdb.connect().sql(SELECT, params=[str(parquet)]).to_arrow_reader(20_000)
        for batch in reader:
            rows = []
            for r in batch.to_pylist():
                row = _row(r)
                if row and row[0] not in seen:  # Most scanned first: the first one wins.
                    seen.add(row[0])
                    rows.append(row)
            db.executemany(f"INSERT INTO products VALUES ({','.join('?' * 12)})", rows)
        db.executescript(POST)
        db.executemany(
            "INSERT INTO meta VALUES (?, ?)",
            [
                ("schema_version", "2"),
                ("built_at", datetime.now(UTC).isoformat(timespec="seconds")),
                ("source", "Open Beauty Facts (https://world.openbeautyfacts.org)"),
                ("license", "ODbL 1.0 (database), DbCL 1.0 (contents)"),
            ],
        )
    return len(seen)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--parquet", type=Path, required=True)
    parser.add_argument("--out", type=Path, default=Path("~/.cache/mizan/out/beauty.sqlite"))
    parser.add_argument("--allow-smaller", action="store_true")
    args = parser.parse_args()
    out: Path = args.out.expanduser()
    draft = out.with_name(f"{out.name}.building")
    try:
        build(args.parquet.expanduser(), draft)
        count = publish(draft, out, allow_smaller=args.allow_smaller, tables=())
    except BadPackError as error:
        raise SystemExit(f"not published: {error}") from error
    finally:
        draft.unlink(missing_ok=True)
    print(f"done: {count:,} cosmetics, {out.stat().st_size / 1e6:,.0f} MB -> {out}")


if __name__ == "__main__":
    main()
