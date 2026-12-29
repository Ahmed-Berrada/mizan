import sqlite3
from pathlib import Path

import duckdb
import pytest

from mizan_pipeline import beauty


def make_parquet(path: Path, rows: list[str]) -> Path:
    """A tiny dump with the columns beauty.py reads."""
    duckdb.connect().execute(f"COPY ({' UNION ALL '.join(rows)}) TO '{path}' (FORMAT parquet)")
    return path


def product(code: str, name: str = "Shampoo", text: str | None = "Aqua, Glycerin", scans: int = 1):
    names = f"[{{'lang': 'main', 'text': '{name}'}}]" if name else "NULL"
    texts = f"[{{'lang': 'main', 'text': '{text}'}}]" if text else "NULL"
    typed = "STRUCT(lang VARCHAR, \"text\" VARCHAR)[]"
    return f"""
      SELECT '{code}' AS code, {names}::{typed} AS product_name, 'Dop,L''Oréal' AS brands,
        '400 ml' AS quantity, {texts}::{typed} AS ingredients_text,
        ['en:france'] AS countries_tags, ['en:hair', 'en:shampoos'] AS categories_tags,
        [{{'key': 'front_fr', 'rev': 4}}, {{'key': 'ingredients_en', 'rev': 9}}] AS images,
        {scans} AS unique_scans_n, false AS obsolete"""


def rows(path: Path) -> list[tuple]:
    db = sqlite3.connect(path)
    try:
        return db.execute("SELECT * FROM products ORDER BY code").fetchall()
    finally:
        db.close()


def run(monkeypatch, *args: object) -> None:
    monkeypatch.setattr("sys.argv", ["beauty", *map(str, args)])
    beauty.main()


def test_builds_the_cosmetics_database(tmp_path, monkeypatch):
    out = tmp_path / "beauty.sqlite"
    dump = [product("3600000000017"), product("3600000000024", name="", text=None)]
    run(monkeypatch, "--parquet", make_parquet(tmp_path / "b.parquet", dump), "--out", out)
    first, second = rows(out)
    assert first == (
        "3600000000017", "Shampoo", "Dop", "400 ml", "Aqua, Glycerin", "france",
        "front_fr", 4, "ingredients_en", 9, 1, "shampoo",
    )  # fmt: skip
    assert second[1] == "Dop"  # no name, but a photo of the list
    assert [p.name for p in tmp_path.iterdir() if "building" in p.name] == []


def test_ignores_codes_that_are_not_barcodes_and_duplicates(tmp_path, monkeypatch):
    out = tmp_path / "beauty.sqlite"
    dump = [
        product("abc"),
        product("3600000000017", "Old", scans=1),
        product("3600000000017", "New", scans=9),
    ]
    run(monkeypatch, "--parquet", make_parquet(tmp_path / "b.parquet", dump), "--out", out)
    assert [row[1] for row in rows(out)] == ["New"]


def test_refuses_an_empty_dump(tmp_path, monkeypatch):
    dump = make_parquet(tmp_path / "b.parquet", [product("abc")])
    with pytest.raises(SystemExit, match="no products"):
        run(monkeypatch, "--parquet", dump, "--out", tmp_path / "beauty.sqlite")


def test_ingredient_list_prefers_the_printed_text_and_skips_translations():
    zh = {"lang": "main", "text": "水, 甘油, 香精"}
    fr = {"lang": "fr", "text": "AQUA, GLYCERIN"}
    assert beauty.ingredient_list([zh, fr]) == "AQUA, GLYCERIN"
    assert beauty.ingredient_list([zh]) is None
    assert beauty.ingredient_list([{"lang": "main", "text": "A" * 20_000}]) == "A" * 10_000
    assert beauty.ingredient_list(None) is None


def test_list_image():
    images = [{"key": "ingredients_en", "rev": 3}, {"key": "ingredients_fr", "rev": 7}]
    assert beauty.list_image(images) == ("ingredients_fr", 7)
    assert beauty.list_image([{"key": "front_fr", "rev": 1}]) is None
