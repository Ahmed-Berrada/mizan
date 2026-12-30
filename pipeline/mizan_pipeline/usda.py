"""Add USDA FoodData Central SR Legacy generic foods (public domain) to an existing food pack.

Generic foods have no barcode, so each gets a synthetic code in the GS1 "99" prefix range,
which is reserved for coupons and never used by real products: 9900 + fdc_id (8 digits).

Usage:
    curl -L -o sr.zip https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip
    uv run python -m mizan_pipeline.usda sr.zip ~/.cache/mizan/out/foods.sqlite
"""

from __future__ import annotations

import csv
import io
import sqlite3
import sys
import zipfile
from collections import defaultdict
from pathlib import Path

NUTRIENT_IDS = {
    "1008": "kcal",
    "1003": "protein",
    "1005": "carbs",
    "2000": "sugars",
    "1004": "fat",
    "1258": "sat_fat",
    "1079": "fiber",
    "1093": "sodium_mg",
    "1018": "alcohol",
}
CODE_PREFIX = "9900"


def usda_code(fdc_id: str) -> str:
    return CODE_PREFIX + fdc_id.zfill(8)


def to_row(fdc_id: str, description: str, n: dict[str, float], serving_g: float | None) -> tuple:
    """One products row. US carbohydrates include fibre; EU labels (our convention) don't."""
    carbs = n.get("carbs")
    fiber = n.get("fiber")
    carbs_eu = None if carbs is None else round(max(carbs - (fiber or 0), 0), 2)
    salt = None if n.get("sodium_mg") is None else round(n["sodium_mg"] * 2.5 / 1000, 3)
    return (
        usda_code(fdc_id),
        description,
        "USDA",
        None,
        "1 serving" if serving_g else None,
        serving_g,
        n.get("kcal"),
        n.get("protein"),
        carbs_eu,
        n.get("sugars"),
        n.get("fat"),
        n.get("sat_fat"),
        fiber,
        salt,
        None,
        n.get("alcohol"),
        None,
        None,
        None,
        None,
        None,
        "generic-foods",
        "generic usda",
        None,
        None,
        None,
        None,
        None,
        50,
    )


def _csv(zf: zipfile.ZipFile, name: str) -> csv.DictReader:
    path = next(
        i.filename for i in zf.infolist() if i.filename.endswith("/" + name) or i.filename == name
    )
    return csv.DictReader(io.TextIOWrapper(zf.open(path), "utf-8"))


def read_foods(zip_path: Path) -> list[tuple]:
    zf = zipfile.ZipFile(zip_path)
    foods = {r["fdc_id"]: r["description"] for r in _csv(zf, "food.csv")}
    nutrients: dict[str, dict[str, float]] = defaultdict(dict)
    for r in _csv(zf, "food_nutrient.csv"):
        key = NUTRIENT_IDS.get(r["nutrient_id"])
        if key and r["fdc_id"] in foods and r["amount"]:
            nutrients[r["fdc_id"]][key] = round(float(r["amount"]), 3)
    serving: dict[str, float] = {}
    for r in _csv(zf, "food_portion.csv"):
        if r["fdc_id"] not in serving and r["gram_weight"]:
            serving[r["fdc_id"]] = float(r["gram_weight"])
    return [
        to_row(fdc_id, desc, nutrients[fdc_id], serving.get(fdc_id))
        for fdc_id, desc in foods.items()
        if nutrients[fdc_id].get("kcal") is not None
    ]


def add_usda(zip_path: Path, db_path: Path) -> int:
    rows = read_foods(zip_path)
    db = sqlite3.connect(db_path)
    with db:
        old = db.execute(
            "SELECT rowid, name, brand FROM products WHERE code LIKE ?", (CODE_PREFIX + "%",)
        ).fetchall()
        for rowid, name, brand in old:
            db.execute(
                "INSERT INTO products_fts (products_fts, rowid, name, brand) "
                "VALUES ('delete', ?, ?, ?)",
                (rowid, name, brand),
            )
        db.execute("DELETE FROM products WHERE code LIKE ?", (CODE_PREFIX + "%",))
        placeholders = ",".join("?" * len(rows[0]))
        db.executemany(f"INSERT INTO products VALUES ({placeholders}, NULL)", rows)
        db.execute(
            "INSERT INTO products_fts (rowid, name, brand) "
            "SELECT rowid, name, brand FROM products WHERE code LIKE ?",
            (CODE_PREFIX + "%",),
        )
        db.execute("INSERT OR REPLACE INTO meta VALUES ('usda_count', ?)", (str(len(rows)),))
    db.close()
    return len(rows)


def main() -> None:
    count = add_usda(Path(sys.argv[1]).expanduser(), Path(sys.argv[2]).expanduser())
    print(f"{count} USDA generic foods added")


if __name__ == "__main__":
    main()
