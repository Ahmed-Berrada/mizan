# Architecture

```
Open Food Facts dump (parquet, ~7.7 GB)
        │  pipeline/ (Python, DuckDB)
        ▼
foods.sqlite  ── GitHub Release asset (zstd) ──►  phone: downloaded once, opened read-only
                                                     │
            live OFF API (missing barcodes) ────────►├─ src/data/   lookups, cache, user DB (Drizzle)
                                                     ├─ src/core/   pure TS: scores, recommendations,
                                                     │              calorie estimate, progression
                                                     └─ src/app/    Expo Router screens (render only)
```

## Components
- **pipeline/**: builds the food pack. `normalize.py` holds pure cleaning helpers (names, stores, house brands, additives, images) with tests; `build.py` streams the dump through DuckDB into SQLite and builds an FTS5 index; `additives.py` extracts the additive risk table into `src/core/data/additives.json`.
- **src/core/**: everything worth testing. No React, no I/O.
- **src/data/**: food pack access, Open Food Facts client, user database.
- **src/app/**: screens.

## Key decisions
- [0001 Local-first with an offline food pack](adr/0001-local-first-offline-food-pack.md)

## Data stores on the phone
| Database | Content | Writable |
|---|---|---|
| `foods.sqlite` | ~4.5M products from Open Food Facts | no (replaced on pack update) |
| `mizan.sqlite` | my logs, weights, workouts, scan history, cached API products | yes |
