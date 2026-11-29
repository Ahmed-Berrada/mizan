# Plan

Goal: one app that replaces MacroFactor, Hevy and Yuka for my own use. iOS + Android, local-first, $0 running cost.

## M0 · Foundations
- [x] Expo SDK 58 + Expo Router + TypeScript strict, pnpm
- [x] Jest, ESLint, knip, `pnpm check`; CI for app and pipeline
- [x] Food pipeline: Open Food Facts dump → `foods.sqlite` (products, stores, Nutri-Score, NOVA, additives, FTS5 search)
- [x] Additive risk table from the OFF taxonomy (EFSA overexposure risk)
- [ ] Publish the pack as a GitHub Release asset (zstd) and document the download
- [ ] App icon + name on device (dev build on Android, EAS build on iOS)

## M1 · Scanner (my Yuka)
- [ ] Pack download on first launch (progress, resume, checksum), opened read-only with expo-sqlite
- [ ] Camera barcode scan (EAN-13/8, UPC) → local lookup → live OFF API fallback, cached
- [ ] Health score 0–100 with every deduction explained (`docs/SCORING.md`)
- [ ] Product page: photo, score, reasons, nutrients, additives with risk + source
- [ ] Scan history

## M2 · Recommendations
- [ ] Better alternatives in the same category, ranked by score then macro similarity
- [ ] Filter alternatives by store (Lidl, Aldi, Carrefour, Auchan, Leclerc, U, …)
- [ ] Swap list: products I actually replaced

## M3 · Food log
- [ ] Drizzle schema for user data (entries, meals, custom foods, recipes)
- [ ] Log by scan, search (FTS), recent, quick-add; serving sizes
- [ ] Generic foods (CIQUAL, USDA) bundled
- [ ] Daily macros vs targets

## M4 · Weight + adaptive calories
- [ ] Weight log, smoothed trend, chart
- [ ] Expenditure estimate from intake + trend
- [ ] Weekly check-in adjusting targets

## M5 · Workout logger
- [ ] Exercise library (free-exercise-db), routines, sets/reps/weight/RIR
- [ ] Rest timer, PRs, plate calculator

## M6 · The link-up
- [ ] Progression suggestions (double progression + RIR, e1RM)
- [ ] Weekly volume per muscle
- [ ] Fit score: how a product fits today's remaining macros
- [ ] Training load feeds the expenditure estimate

## M7 · Optional
- [ ] AI meal logging (describe / photo)
- [ ] Apple Health / Health Connect
- [ ] Export / backup
