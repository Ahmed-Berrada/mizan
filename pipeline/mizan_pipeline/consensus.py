"""Cross-entry consistency: the same product is often entered several times in Open Food Facts.

Entries are grouped by normalised brand + name (quantities and punctuation removed). For groups of
3+ entries the median of each nutrient is stored per product in `product_consensus`, so the app
can flag an entry that disagrees with its duplicates (a "Coca-Cola" with 0 g sugar when the
others say 10.6 g).

Usage (also run by build.py):
    uv run python -m mizan_pipeline.consensus ~/.cache/mizan/out/foods.sqlite
"""

from __future__ import annotations

import re
import sqlite3
import statistics
import sys
from pathlib import Path

from mizan_pipeline.normalize import slugify

NUTRIENTS = ("kcal", "sugars", "fat", "sat_fat", "salt", "protein")
MIN_GROUP = 3
_QUANTITY = re.compile(r"\b\d+(?:[.,]\d+)?\s*(?:g|gr|kg|ml|cl|l|x)\b")


def group_key(brand: str | None, name: str) -> str | None:
    """'Coca-Cola', 'Coca-Cola Original 1,5L' -> 'coca-cola|coca-cola-original'."""
    if not brand:
        return None
    b = slugify(brand.split(",")[0])
    n = slugify(_QUANTITY.sub(" ", name.lower()))
    return f"{b}|{n}" if b and n else None


def medians(rows: list[tuple]) -> tuple:
    """rows of (kcal, sugars, ...) -> per-nutrient median (None when < MIN_GROUP values)."""
    out = []
    for i in range(len(NUTRIENTS)):
        values = [r[i] for r in rows if r[i] is not None]
        out.append(round(statistics.median(values), 3) if len(values) >= MIN_GROUP else None)
    return tuple(out)


def add_consensus(db_path: Path) -> int:
    db = sqlite3.connect(db_path)
    db.executescript(
        f"""
        DROP TABLE IF EXISTS product_consensus;
        CREATE TABLE product_consensus (
          code TEXT PRIMARY KEY, n INTEGER NOT NULL,
          {", ".join(f"{c} REAL" for c in NUTRIENTS)}
        ) WITHOUT ROWID;
        CREATE TEMP TABLE keyed (k TEXT NOT NULL, code TEXT NOT NULL,
          {", ".join(f"{c} REAL" for c in NUTRIENTS)});
        """
    )
    cols = ", ".join(NUTRIENTS)
    batch = []
    for code, brand, name, *values in db.execute(f"SELECT code, brand, name, {cols} FROM products"):
        key = group_key(brand, name)
        if key:
            batch.append((key, code, *values))
        if len(batch) >= 100_000:
            db.executemany(f"INSERT INTO keyed VALUES ({','.join('?' * 8)})", batch)
            batch.clear()
    db.executemany(f"INSERT INTO keyed VALUES ({','.join('?' * 8)})", batch)
    db.execute(
        "CREATE TEMP TABLE big AS SELECT k FROM keyed GROUP BY k HAVING count(*) >= ?", (MIN_GROUP,)
    )

    written = 0
    current: str | None = None
    group: list[tuple] = []

    def flush() -> int:
        if len(group) < MIN_GROUP:
            return 0
        med = medians([g[1:] for g in group])
        rows = [(code, len(group), *med) for code, *_ in group]
        db.executemany(f"INSERT INTO product_consensus VALUES ({','.join('?' * 8)})", rows)
        return len(rows)

    query = f"SELECT k, code, {cols} FROM keyed WHERE k IN (SELECT k FROM big) ORDER BY k"
    for key, code, *values in db.execute(query).fetchall():
        if key != current:
            written += flush()
            current, group = key, []
        group.append((code, *values))
    written += flush()
    db.commit()
    db.close()
    return written


def main() -> None:
    print(f"{add_consensus(Path(sys.argv[1]).expanduser())} products in consistency groups")


if __name__ == "__main__":
    main()
