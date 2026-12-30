import sqlite3
from pathlib import Path

import duckdb
import pytest

from mizan_pipeline import build as b


def make_parquet(path: Path, rows: int = 30) -> Path:
    """A tiny dump with the columns build.py reads."""
    nutriments = ", ".join(
        f"{{'name': '{off}', '100g': {value}::FLOAT}}"
        for off, value in (("energy-kcal", 539), ("proteins", 6.3), ("sugars", 56.3))
    )
    duckdb.connect().execute(
        f"""
        COPY (
          SELECT
            lpad((3000000000000 + i)::VARCHAR, 13, '0') AS code,
            [{{'lang': 'main', 'text': 'Spread ' || i}}] AS product_name,
            'Brand' AS brands, '400 g' AS quantity, '15 g' AS serving_size,
            '15' AS serving_quantity, [{nutriments}] AS nutriments,
            'e' AS nutriscore_grade, 26 AS nutriscore_score, 4 AS nova_group,
            ['en:e322'] AS additives_tags,
            [{{'lang': 'fr', 'text': 'Sucre, <b>huile</b>, _noisettes_ 13 %'}}]
              AS ingredients_text, 'en:spreads' AS compared_to_category,
            ['en:spreads'] AS categories_tags, ['carrefour'] AS stores_tags,
            ['brand'] AS brands_tags,
            [CASE WHEN i = 1 THEN 'en:spain' ELSE 'en:france' END] AS countries_tags,
            CAST([] AS VARCHAR[]) AS data_quality_errors_tags,
            [{{'key': 'front_fr', 'rev': 12}}] AS images,
            10 AS unique_scans_n, false AS obsolete
          FROM range({rows}) t(i)
        ) TO '{path}' (FORMAT parquet)
        """
    )
    return path


def count(path: Path) -> int:
    db = sqlite3.connect(path)
    try:
        return db.execute("SELECT count(*) FROM products").fetchone()[0]
    finally:
        db.close()


def run(monkeypatch, *args: object) -> None:
    monkeypatch.setattr("sys.argv", ["build", *map(str, args)])
    b.main()


def test_builds_and_publishes(tmp_path, monkeypatch):
    out = tmp_path / "out" / "foods.sqlite"
    run(monkeypatch, "--parquet", make_parquet(tmp_path / "f.parquet"), "--out", out)
    assert count(out) == 30
    assert [p.name for p in out.parent.iterdir()] == ["foods.sqlite"]


def test_keeps_the_ingredients_of_what_is_sold_in_france(tmp_path, monkeypatch):
    out = tmp_path / "foods.sqlite"
    run(monkeypatch, "--parquet", make_parquet(tmp_path / "f.parquet"), "--out", out)
    db = sqlite3.connect(out)
    rows = db.execute("SELECT ingredients, count(*) FROM products GROUP BY 1 ORDER BY 1").fetchall()
    db.close()
    assert rows == [(None, 1), ("Sucre, huile, noisettes 13 %", 29)]


def test_a_failed_build_leaves_the_current_pack_untouched(tmp_path, monkeypatch):
    out = tmp_path / "foods.sqlite"
    run(monkeypatch, "--parquet", make_parquet(tmp_path / "f.parquet"), "--out", out)
    before = out.read_bytes()

    def fail(_path):
        raise RuntimeError("disk full")

    monkeypatch.setattr(b, "add_consensus", fail)
    with pytest.raises(RuntimeError):
        run(monkeypatch, "--parquet", make_parquet(tmp_path / "g.parquet", 40), "--out", out)
    assert out.read_bytes() == before


def test_refuses_a_pack_that_lost_most_products(tmp_path, monkeypatch):
    out = tmp_path / "foods.sqlite"
    run(monkeypatch, "--parquet", make_parquet(tmp_path / "f.parquet"), "--out", out)
    small = make_parquet(tmp_path / "small.parquet", 5)
    with pytest.raises(SystemExit, match="5 products"):
        run(monkeypatch, "--parquet", small, "--out", out)
    assert count(out) == 30
    run(monkeypatch, "--parquet", small, "--out", out, "--allow-smaller")
    assert count(out) == 5


def test_check_pack_refuses_unusable_files(tmp_path):
    bad = tmp_path / "bad.sqlite"
    bad.write_bytes(b"not a database" * 500)
    with pytest.raises(b.BadPackError):
        b.check_pack(bad)
    empty = tmp_path / "empty.sqlite"
    sqlite3.connect(empty).close()
    with pytest.raises(b.BadPackError):
        b.check_pack(empty)
