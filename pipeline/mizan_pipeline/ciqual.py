"""Add the ANSES CIQUAL 2025 table (French generic foods, CC BY 4.0) to an existing food pack.

Source: https://zenodo.org/records/17550133 (alim_*.xml and compo_*.xml).
Codes: 9901 + alim_code (GS1 coupon prefix, never a real barcode), next to USDA's 9900.

Usage:
    uv run python -m mizan_pipeline.ciqual alim.xml compo.xml ~/.cache/mizan/out/foods.sqlite
"""

from __future__ import annotations

import re
import sqlite3
import sys
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path

CODE_PREFIX = "9901"
CONSTITUENTS = {
    "328": "kcal",
    "25000": "protein",
    "31000": "carbs",
    "32000": "sugars",
    "40000": "fat",
    "40302": "sat_fat",
    "34100": "fiber",
    "10004": "salt",
    "60000": "alcohol",
    "34000": "polyols",
}
_NUMBER = re.compile(r"^\s*(<)?\s*(\d+(?:[.,]\d+)?)\s*$")


def parse_value(raw: str | None) -> float | None:
    """CIQUAL contents: '12,3' → 12.3, 'traces' → 0, '< 0,5' → 0.25 (half the limit), '-' → None."""
    if raw is None:
        return None
    text = raw.strip().lower()
    if text in ("", "-"):
        return None
    if text == "traces":
        return 0.0
    m = _NUMBER.match(text)
    if not m:
        return None
    value = float(m.group(2).replace(",", "."))
    return round(value / 2, 3) if m.group(1) else value


def ciqual_code(alim_code: str) -> str:
    return CODE_PREFIX + alim_code.strip().zfill(8)


def _text(el: ET.Element, tag: str) -> str | None:
    child = el.find(tag)
    return child.text.strip() if child is not None and child.text else None


def read_foods(alim_xml: Path, compo_xml: Path) -> list[tuple]:
    names: dict[str, str] = {}
    for el in ET.parse(alim_xml).getroot():
        code, name = _text(el, "alim_code"), _text(el, "alim_nom_fr")
        if code and name:
            names[code] = name
    nutrients: dict[str, dict[str, float]] = defaultdict(dict)
    for _, el in ET.iterparse(compo_xml):
        if el.tag != "COMPO":
            continue
        key = CONSTITUENTS.get(_text(el, "const_code") or "")
        code = _text(el, "alim_code")
        if key and code in names:
            value = parse_value(_text(el, "teneur"))
            if value is not None:
                nutrients[code][key] = value
        el.clear()
    return [
        to_row(code, name, nutrients[code])
        for code, name in names.items()
        if "kcal" in nutrients[code]
    ]


def to_row(code: str, name: str, n: dict[str, float]) -> tuple:
    return (
        ciqual_code(code),
        name,
        "CIQUAL",
        None,
        None,
        None,
        n.get("kcal"),
        n.get("protein"),
        n.get("carbs"),
        n.get("sugars"),
        n.get("fat"),
        n.get("sat_fat"),
        n.get("fiber"),
        n.get("salt"),
        None,
        n.get("alcohol"),
        n.get("polyols"),
        None,
        None,
        None,
        None,
        "generic-foods",
        "generic ciqual",
        None,
        "france",
        None,
        None,
        None,
        80,
    )


def add_ciqual(alim_xml: Path, compo_xml: Path, db_path: Path) -> int:
    rows = read_foods(alim_xml, compo_xml)
    db = sqlite3.connect(db_path)
    like = CODE_PREFIX + "%"
    with db:
        for rowid, name, brand in db.execute(
            "SELECT rowid, name, brand FROM products WHERE code LIKE ?", (like,)
        ).fetchall():
            db.execute(
                "INSERT INTO products_fts (products_fts, rowid, name, brand) "
                "VALUES ('delete', ?, ?, ?)",
                (rowid, name, brand),
            )
        db.execute("DELETE FROM products WHERE code LIKE ?", (like,))
        db.executemany(f"INSERT INTO products VALUES ({','.join('?' * 29)}, NULL)", rows)
        db.execute(
            "INSERT INTO products_fts (rowid, name, brand) "
            "SELECT rowid, name, brand FROM products WHERE code LIKE ?",
            (like,),
        )
        db.execute("INSERT OR REPLACE INTO meta VALUES ('ciqual_count', ?)", (str(len(rows)),))
    db.close()
    return len(rows)


def main() -> None:
    alim, compo, db = (Path(a).expanduser() for a in sys.argv[1:4])
    print(f"{add_ciqual(alim, compo, db)} CIQUAL generic foods added")


if __name__ == "__main__":
    main()
