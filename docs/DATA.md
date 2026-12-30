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

## Cosmetics

### Sources
| Source | What | Licence |
|---|---|---|
| [Open Beauty Facts](https://world.openbeautyfacts.org) (parquet export on Hugging Face) | Names, brands, ingredient lists, photos | ODbL 1.0 · contents: DbCL 1.0 · images: CC BY-SA |
| [CosIng](https://ec.europa.eu/growth/tools-databases/cosing/) annexes II to VI of Regulation (EC) 1223/2009, official CSV export | Banned, restricted, allowed colours, preservatives, UV filters | European Commission reuse policy (CC BY 4.0) |
| [edlists.org](https://edlists.org) lists I, II, III | Recognised endocrine disruptors, under EU evaluation, national evaluations | Published by six national authorities; facts reused with a link to each page |
| Glossary of common ingredient names, [Decision (EU) 2022/677](https://eur-lex.europa.eu/eli/dec_impl/2022/677/oj) | The official (INCI) names | European Commission reuse policy (CC BY 4.0) |
| Open Beauty Facts ingredient taxonomy | CAS numbers for 10,907 of those names | ODbL 1.0 |
| [SCCS opinions](https://health.ec.europa.eu/scientific-committees/scientific-committee-consumer-safety-sccs/sccs-opinions_en), [PubMed](https://pubmed.ncbi.nlm.nih.gov) | Opinions, and reviews or meta-analyses. For information only: they never change a status | Titles and links only |

### The database (`beauty.sqlite`)
Built by `pipeline/mizan_pipeline/beauty.py`, checked, then renamed into place next to `foods.sqlite`; the server picks it up without a restart and works without it. Build of 2026-12-28: 70,773 products, 27,643 with an ingredient list, 30 MB (for France: 17,887 and 7,254). So most scans find a name and no list: the app then asks for it.

About 11,900 of these products are also filed in Open Food Facts. A barcode opens the food page only if that entry has an energy value.

```bash
curl -L -o ~/.cache/mizan/raw/beauty.parquet \
  https://huggingface.co/datasets/openfoodfacts/product-database/resolve/main/beauty.parquet
cd pipeline && uv run python -m mizan_pipeline.beauty --parquet ~/.cache/mizan/raw/beauty.parquet
```

Each product has one `kind` (`shampoo`, `deodorant`, `baby-toothpaste`…), worked out by `kinds.py` from its categories, else from its name in French or English, with some Dutch and German. It stays empty when the two disagree or several kinds fit. Build of 2026-12-29: 32,127 products with a kind, 16,622 of them with an ingredient list (5,096 listed in France). A database built before that still works, without better options.

### The lists
`apps/server/src/data/` holds a dated copy (`lists.json`, `glossary.tsv`), so the app works on day one. `apps/server/src/substances.ts` reads the official files, for this copy and for the weekly refresh alike. To rebuild the copy, save the glossary page of EUR-Lex as HTML from a browser (the site does not answer scripts reliably), then:

```bash
pnpm --filter @mizan/server care-data <saved-glossary.html>
```

### Statuses
| Status | From |
|---|---|
| Banned | Annex II, without conditions |
| Endocrine disruptor | edlists.org list I |
| Under evaluation | edlists.org lists II and III |
| Limited by law | Annexes III, V, VI; annex IV with conditions; annex II lines that only ban some uses, forms or grades |
| Not listed | On none of them. Not a proof of safety |
| Not recognised | Not an official name. Never counted as fine |

A list that is missing, cut short, or with more than a third of unknown names gets no verdict; a long text that can't be split counts as one unknown name for every three words. A serious finding in such a list is still said. When the list goes on after a footnote, a pack code or a second heading, that part is read too. There is no score. Names are matched by official name first, then by CAS number.

Two names in three have no CAS number in the glossary, and edlists.org never gives the name printed on a pack. `apps/server/src/listnames.ts` holds the label names of those lines, reviewed by hand, or the reason why a line has none; a test fails when a shipped line has neither.

Known limits: the quantity in the product is never printed, so "limited" does not mean "over the limit"; the glossary dates from 2022, so a newer name can be "not recognised"; IARC classes are not shown (no open file to read them from).

## Rebuilding
```bash
curl -L -o ~/.cache/mizan/raw/food.parquet \
  https://huggingface.co/datasets/openfoodfacts/product-database/resolve/main/food.parquet
cd pipeline && uv sync --dev
uv run python -m mizan_pipeline.build --parquet ~/.cache/mizan/raw/food.parquet \
  --usda ~/.cache/mizan/raw/sr.zip --ciqual ~/.cache/mizan/raw/ciqual --out ~/.cache/mizan/out/foods.sqlite
```

## Current build (2026-12-30)
| | |
|---|---|
| Products | 4,599,952 (7,793 USDA and 3,341 CIQUAL foods included) |
| With calories | 3.49M |
| With Nutri-Score | 1.46M |
| With NOVA group | 1.11M |
| With a photo | 3.28M |
| Linked to a store | 260k (Lidl 63k, Carrefour 46k, Aldi 34k, U 29k, Auchan 22k, Leclerc 21k, …) |
| With an ingredient list | 338k (sold in France only) |
| Size | 1.38 GB SQLite |
| Build time | ~8 min on the home-lab server |

## Speech model
Parakeet TDT 0.6B v3 (NVIDIA, CC BY 4.0), as packed by [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) in int8. 25 languages, French and English included.
```bash
mkdir -p ~/.cache/mizan/speech/model && cd ~/.cache/mizan/speech
curl -L -o model.tar.bz2 https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2
echo "45894326b0394a80b928be7f80dad937e94275acd0ebbd8de356c95f4d539f9d  model.tar.bz2" | sha256sum -c
tar xjf model.tar.bz2 -C model --strip-components=1 && chmod -R a+rX model
```

## Products missing from the export
The weekly export leaves out some products that are on the site (seen with three Lactel milks). The server asks the site for a barcode it doesn't have, and keeps the answer in memory for a day.
