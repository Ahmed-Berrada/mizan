# Food data

## Sources
| Source | What | Licence |
|---|---|---|
| [Open Food Facts](https://world.openfoodfacts.org) product database (parquet export on Hugging Face) | ~4.8M packaged products worldwide: names, brands, nutrients, Nutri-Score, NOVA, additives, categories, stores, photos | Database: ODbL 1.0 · contents: DbCL 1.0 · images: CC BY-SA |
| Open Food Facts additives taxonomy | E-number names, classes, EFSA overexposure risk | ODbL 1.0 |
| [CIQUAL 2025](https://zenodo.org/records/17550133) (ANSES, `pipeline/mizan_pipeline/ciqual.py`) | 3,341 French generic foods; codes `9901` + alim code; 'traces' → 0, '< x' → x/2 | CC BY 4.0 |
| [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (`pipeline/mizan_pipeline/exercises.py`) | 876 exercises, plus 2 of our own: equipment, primary and secondary muscles. Its photos are not used: their rights are unclear | Unlicense (public domain) |
| USDA FoodData Central SR Legacy (`pipeline/mizan_pipeline/usda.py`) | 7,793 generic foods (English names), codes `9900` + FDC id (GS1 coupon prefix, never a real barcode); carbohydrates converted to the EU convention (fibre excluded), salt from sodium | Public domain |

Mizan's food pack is a derived Open Food Facts database, so it is shared under ODbL with attribution, and product photos load from images.openfoodfacts.org with credit.

## The pack (`foods.sqlite`)
Built by `pipeline/` from the dump. One row per product with a name (obsolete products dropped).

- `products`: barcode, name (fr → main → en), brand, quantity, serving, nutrients per 100 g (kcal, protein, carbs, sugars, fat, saturated fat, fibre, salt, fruit/veg/legume estimate), Nutri-Score grade + points, NOVA group, additives, comparison category (used for alternatives), last categories, stores, countries, front photo, popularity (scans).
- `products_fts`: FTS5 index on name + brand, accent-insensitive, with prefix search.
- `meta`: schema version, build date, source, licence.

### Stores
Open Food Facts store tags are free text ("Carrefour", "carrefour.fr", "Magasins U"…), and most products have none. `pipeline/mizan_pipeline/normalize.py` maps them to canonical stores and also detects **house brands** (Milbona → Lidl, Marque Repère → Leclerc, Pouce → Auchan…). Extend `STORES` there to add a store or brand.

## Rebuilding
```bash
curl -L -o ~/.cache/mizan/raw/food.parquet \
  https://huggingface.co/datasets/openfoodfacts/product-database/resolve/main/food.parquet
cd pipeline && uv sync --dev
uv run python -m mizan_pipeline.build --parquet ~/.cache/mizan/raw/food.parquet --out ~/.cache/mizan/out/foods.sqlite
```

## Current build (2026-11-29)
| | |
|---|---|
| Products | 4,527,038 |
| With calories | 3.43M |
| With Nutri-Score | 1.36M |
| With NOVA group | 1.11M |
| With a photo | 3.24M |
| Linked to a store | 260k (Lidl 63k, Carrefour 46k, Aldi 34k, U 29k, Auchan 22k, Leclerc 21k, …) |
| Size | 1.18 GB SQLite · 389 MB compressed (zstd -12) |
| Build time | ~8 min on the home-lab server |
