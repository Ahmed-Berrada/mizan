# Plan

Goal: one app that replaces MacroFactor, Hevy and Yuka for my own daily use, built carefully. Nutrition, training and sleep are the foundations of health, so the app has to be **trustworthy** (data quality, transparent scores) and **pleasant enough to use every day**.

Architecture: [ADR 0002](adr/0002-home-server-over-tailscale.md). The home server is the source of truth, reachable only over Tailscale, and the phone is a thin client that works offline.

**Definition of done for every milestone:** tests for all logic in `packages/core`, docs updated, CI green, and **one week of real use** before the next milestone starts (bugs and friction go into the log).

## M0 · Foundations ✓
- [x] Expo SDK 58 app, checks, CI
- [x] Food pipeline: full Open Food Facts dump → SQLite (4.53M products, stores, Nutri-Score, NOVA, additives, FTS5)
- [x] Additive risk table (EFSA overexposure risk)
- [x] Machine-specific notes kept out of git
- [x] Repo public, secret scanning and push protection on

## M1 · Server foundation
- [x] pnpm monorepo: `apps/mobile`, `apps/server`, `packages/core`, `pipeline/`
- [x] Server skeleton (TypeScript, Hono): status, product by barcode, search; food DB read-only
- [x] User DB schema + migrations (devices, idempotent events: scan, weight so far)
- [x] Auth: Tailscale identity allowlist + per-device hashed tokens, pairing flow, revoke
- [x] Hardening: Zod everywhere, limits, rate limiting; Docker non-root, read-only, no caps
- [x] Encrypted snapshots every 6 h, restore tested
- [x] Deploy: container up, `tailscale serve` on its own HTTPS port, snapshots in the nightly backup
- [ ] Ahmed: create the vault with his passphrase, pair a device
- [x] Encryption at rest: SQLCipher, key from passphrase via Argon2id, locked after each restart (same model as the Hikaya hub)
- [x] Security tests (auth bypass, revoked tokens, lockout, oversized and malformed input, FTS injection, encrypted file)

## M2 · Product data quality + health score v1
- [x] Quality rules + OFF quality tags → confidence and issue list per product; category outliers (median/MAD)
- [x] Health score (nutrition 60 / additives 25 / processing 15), with every deduction explained, partial when data is missing, capped for grades D/E
- [x] Gold set v1: 25 common French products checked by hand, regression tests
- [ ] Gold set v2: extend with products I actually buy
- [x] `SCORING.md` final, with sources and known limits

## M3 · Scanner on the phone
- [x] Search ranking: junk entries sink; most queries 15–65 ms
- [x] Phone ↔ server pairing (creates the vault on first use), API client, offline outbox + product cache, unlock screen
- [x] Camera scan → product page: photo, score, reasons, confidence, data problems, additives with sources
- [x] Scan history (synced)
- [x] Report bad data from the product page (`correction` events)
- [x] Apply my label corrections over the pack on the server
- [x] Cross-entry consistency check (duplicates of the same product)

## M4 · Recommendations
- [x] Alternatives in the same category, better score, no low-confidence/unbranded/rare-outlier products, ranked by score, similarity, popularity
- [x] Store filter (Lidl, Aldi, Carrefour, Auchan, Leclerc, U…)
- [ ] Extend the house-brand list with brands I buy
- [ ] Track swaps accepted and ignored (my data, for later)

## M5 · Food log
- [x] Food-log events (entries with nutrient snapshots, edits, deletes, targets, day status, corrections)
- [x] Log by scan, search, recent foods, quick add; meals; serving sizes; edit and delete
- [x] Favourites and recipes (cooked weight, servings, per-serving logging)
- [x] Generic foods: USDA SR Legacy (7,793, public domain)
- [x] CIQUAL 2025 (3,341 French generic foods, via the official Zenodo mirror)
- [x] Daily macros vs targets; incomplete-day detection with a manual override

## M6 · Weight + adaptive calories
- [x] Weight log with Hampel outlier detection, smoothed trend, chart
- [x] Expenditure estimate (energy balance, blended with a Mifflin-St Jeor starting guess) that leaves incomplete days out; weekly check-in with ±300 kcal/week and 1,200 kcal guardrails

## M7 · Training
- [x] Exercise library (876, free-exercise-db), routines, sets/reps/weight/RIR, warm-ups, rest timer, PRs, plate calculator
- [x] Progression suggestions (double progression with RIR, e1RM), weekly hard sets per muscle

## M8 · Habits + link-up
- [x] Habits: ultra-processed share, average score eaten, protein per meal, late eating, weekday/weekend logging gap (each with its data coverage)
- [x] Fit score (product vs today's remaining calories and protein)
- [x] Training and expenditure: the estimate is energy balance (intake vs weight trend), so training is already in it; adding a separate training term would count it twice
- [x] Apple Health (iOS) and Health Connect (Android): import weight, steps, active energy and sleep (idempotent), optional write-back of weigh-ins and meals; sleep and steps on Progress

## M9 · Learning from my data (after ~3 months of use)
- [x] Learned portions (median of what I log) and usual foods per meal (recency-weighted)
- [x] Swap tracking (`alternative_opened` events)
- [ ] Alternative re-ranking from my swaps, evaluated on held-out data: needs a few months of my data first
- [ ] Meal description parsing with the local LLM on the server (CPU-only model at ~8 tokens/s: worth it only if quick add proves too slow)

## M10 · Installable and safe
- [x] Biometric app lock (Face ID / fingerprint, re-locks after 1 min in background)
- [x] Android: no cloud backup of app data, unneeded permissions blocked
- [x] Release APK built on the home server, signed with a key kept outside the repo (v2 signature, not debuggable, only the permissions it needs)
- [x] End-to-end test of the APK on an Android 16 emulator: pairing over Tailscale HTTPS, product page, journal, weigh-in, Health Connect permissions, sync to the server
- [x] APK download page on the server, tailnet only (`/download`)
- [x] iPhone: installable web app served by the home server, offline shell, private barcode reader (ADR 0003)
- [ ] iOS build via EAS (needs Ahmed's Apple developer account; config and steps in docs/INSTALL.md)
- [x] Security review of the whole app; all medium findings fixed (docs/SECURITY.md)

## M11 · Bulk, movement and body care
Slices, rules and progress live in one place: [the spec](superpowers/specs/2026-12-28-bulk-body-care.md).
- [x] Slice 1: bulk goal, new look and name, Today, first four animated exercises
- [x] Slices 2 and 9: 65 animated movements covering about 250 exercises, body map on every exercise
- [x] Slice 3: live session, superset, drop set, upper/lower programme
- [x] Slices 4, 5 and 8: cosmetics, my products, watch on the official lists
- [x] Slice 6: Apple Watch through an iPhone Shortcut (to be tried on a real iPhone)
- [x] Slice 7: progress and weekly check-in
- [x] Slice 10: copy a food, a meal or a day
- [x] Slice 11: French and English

## M12 · First feedback
Slices and progress: [the spec](superpowers/specs/2026-12-29-first-feedback.md).
