# Plan

Goal: one app that replaces MacroFactor, Hevy and Yuka for my own daily use, built carefully. Nutrition, training and sleep are the foundations of health, so the app has to be **trustworthy** (data quality, transparent scores) and **pleasant enough to use every day**.

Architecture: [ADR 0002](adr/0002-home-server-over-tailscale.md). The home server is the source of truth, reachable only over Tailscale, and the phone is a thin client that works offline.

**Definition of done for every milestone:** tests for all logic in `packages/core`, docs updated, CI green, and **one week of real use** before the next milestone starts (bugs and friction go into the log).

## M0 · Foundations ✓
- [x] Expo SDK 58 app, checks, CI
- [x] Food pipeline: full Open Food Facts dump → SQLite (4.53M products, stores, Nutri-Score, NOVA, additives, FTS5)
- [x] Additive risk table (EFSA overexposure risk)
- [x] Repo public, machine-specific notes kept out of git

## M1 · Server foundation
- [ ] pnpm monorepo: `apps/mobile`, `apps/server`, `packages/core`, `pipeline/`
- [ ] Server skeleton (TypeScript): health, product by barcode, search; food DB read-only
- [ ] User DB schema + migrations (events: scans, entries, weights, sets)
- [ ] Auth: Tailscale identity allowlist + per-device hashed tokens, pairing flow, revoke
- [ ] Hardening: Zod everywhere, limits, rate limiting; Docker non-root, read-only, no caps
- [ ] `tailscale serve` on its own HTTPS port; backups + a tested restore
- [ ] Decide on encryption at rest for the user DB
- [ ] Security tests (auth bypass, oversized and malformed input)

## M2 · Product data quality + health score v1
- [ ] Quality rules + OFF quality tags → confidence and issue list per product
- [ ] Health score (nutrition 60 / additives 25 / processing 15), with every deduction explained, partial when data is missing
- [ ] Gold set: ~50 products I buy, checked by hand, used as regression tests
- [ ] `SCORING.md` final, with sources and known limits

## M3 · Scanner on the phone
- [ ] Phone ↔ server pairing, API client, offline outbox + product cache
- [ ] Camera scan → product page: photo, score, reasons, confidence, additives with sources
- [ ] Scan history (synced), report or correct bad data

## M4 · Recommendations
- [ ] Alternatives in the same category, better score, high confidence only, ranked by score then macro similarity
- [ ] Store filter (Lidl, Aldi, Carrefour, Auchan, Leclerc, U…), extended house-brand list
- [ ] Track swaps accepted and ignored (my data, for later)

## M5 · Food log
- [ ] Log by scan, search, recent, favourites, quick-add; meals; serving sizes
- [ ] Generic foods (CIQUAL, USDA) in the food DB
- [ ] Daily macros vs targets; incomplete-day flag

## M6 · Weight + adaptive calories
- [ ] Weight log with outlier detection, robust trend
- [ ] Expenditure estimate that leaves incomplete days out; weekly check-in

## M7 · Training
- [ ] Exercise library, routines, sets/reps/weight/RIR, rest timer, PRs, plate calculator
- [ ] Progression suggestions, weekly volume per muscle

## M8 · Habits + link-up
- [ ] Habits dashboard: ultra-processed share, average basket score, protein per meal, meal timing, weekday/weekend gap
- [ ] Fit score (product vs today's remaining macros); training feeds the expenditure estimate
- [ ] Sleep (Apple Health / Health Connect) as context

## M9 · Learning from my data (after ~3 months of use)
- [ ] Learned portions and time-of-day quick-adds
- [ ] Alternative re-ranking from my accepted and ignored swaps, evaluated on held-out data
- [ ] Meal description parsing with the local LLM on the server
