"""Per-category nutrient statistics (median and MAD) used to spot implausible products.

A hazelnut spread with 5 g of sugar or a regular cola with none is internally consistent but
abnormal for its category; comparing with robust statistics of the category catches it.

Usage (also run at the end of build.py):
    uv run python -m mizan_pipeline.stats ~/.cache/mizan/out/foods.sqlite
"""

from __future__ import annotations

import sqlite3
import statistics
import sys
from collections import defaultdict
from pathlib import Path

NUTRIENTS = ("kcal", "sugars", "fat", "sat_fat", "salt", "protein")
MIN_PRODUCTS = 20


def median_mad(values: list[float]) -> tuple[float, float]:
    """Median and median absolute deviation (unscaled)."""
    med = statistics.median(values)
    return med, statistics.median(abs(v - med) for v in values)


def compute(rows: list[tuple]) -> list[tuple[str, str, int, float, float]]:
    """rows: (category, kcal, sugars, fat, sat_fat, salt, protein) -> stats rows."""
    by_category: dict[str, dict[str, list[float]]] = defaultdict(lambda: defaultdict(list))
    for category, *values in rows:
        for nutrient, value in zip(NUTRIENTS, values, strict=True):
            if value is not None and 0 <= value <= 1000:
                by_category[category][nutrient].append(float(value))
    out = []
    for category, nutrients in by_category.items():
        for nutrient, values in nutrients.items():
            if len(values) >= MIN_PRODUCTS:
                med, mad = median_mad(values)
                out.append((category, nutrient, len(values), round(med, 3), round(mad, 3)))
    return out


def add_stats(db_path: Path) -> int:
    db = sqlite3.connect(db_path)
    db.executescript(
        """
        DROP TABLE IF EXISTS category_stats;
        CREATE TABLE category_stats (
          category TEXT NOT NULL, nutrient TEXT NOT NULL, n INTEGER NOT NULL,
          median REAL NOT NULL, mad REAL NOT NULL, PRIMARY KEY (category, nutrient)
        ) WITHOUT ROWID;
        """
    )
    rows = db.execute(
        f"SELECT category, {', '.join(NUTRIENTS)} FROM products WHERE category IS NOT NULL"
    ).fetchall()
    stats = compute(rows)
    db.executemany("INSERT INTO category_stats VALUES (?, ?, ?, ?, ?)", stats)
    db.commit()
    db.close()
    return len(stats)


def main() -> None:
    count = add_stats(Path(sys.argv[1]).expanduser())
    print(f"{count} category/nutrient stats written")


if __name__ == "__main__":
    main()
