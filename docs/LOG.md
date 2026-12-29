# Log

## 2026-11-29
- Named the app Mizan (ميزان: scale, balance). iOS + Android, personal and non-commercial.
- M0: Expo SDK 58 scaffold, checks and CI; food pipeline from the full Open Food Facts dump (4.82M products, 1.25M in France) with store detection via store tags and house brands; additive risk table (727 additives, EFSA overexposure risk).
- Full pack built: 4,527,038 products, 1.18 GB SQLite (389 MB zstd -12), 8 min. Coverage: 3.43M with calories, 1.36M Nutri-Score, 1.11M NOVA, 3.24M photos, 260k linked to a store (Lidl 63k, Carrefour 46k, Aldi 34k, U 29k, Auchan 22k, Leclerc 21k…).
- Next: publish the pack, then M1 (scanner + health score).
- Decision: the home server becomes the source of truth, tailnet-only (ADR 0002); the phone becomes a thin offline-capable client. Measured bad product data (4 % energy mismatch, 2.2 % macros over 100 g…) → DATA-QUALITY.md. Plan rewritten (M1 server → M9 learning from my data), with a one-week real-use gate per milestone.

## 2026-11-30
- M1: monorepo; server (Hono) with SQLCipher vault (Argon2id key, locked after restart, doubling lockout), device pairing with hashed tokens, Tailscale identity allowlist, food lookup + FTS search over 4.53M products (lookup 0.07 ms, search 70–500 ms), idempotent event sync, Zod validation, body/rate limits, encrypted snapshots with a tested restore. 22 server tests + 7 core tests.
- Deployed as a hardened container, tailnet-only HTTPS, snapshots in the nightly backup.
- Seen: search ranking favours junk entries (no brand), to fix in M3.
- M2–M4: quality checks (incl. category outliers from median/MAD stats), explained health score with D/E caps, gold set of 25 real products, alternatives with store filter, better search ranking; phone app (pairing, unlock, scanner, product page, alternatives, search, history, offline sync). Built without the one-week real-use gates, which still apply once Ahmed has the app on his phone.
- M5–M9 built: food journal (USDA generic foods, quick add, edits, incomplete days), weight trend with Hampel filter + adaptive expenditure + weekly check-in, training (876-exercise library, routines, double progression, plates, rest timer, PRs, weekly volume), habits + Fit score, learned portions, usual foods per meal, swap tracking, data-problem reports. 91 core tests, 23 server tests, 6 phone tests, 11 pipeline tests.
- Not done: sleep (native module), applying my corrections server-side, re-ranking from swaps (needs months of data), LLM meal parsing, CIQUAL (site refused downloads), cross-entry consistency check.
- Data: CIQUAL 2025 (Zenodo mirror), duplicate-consensus check over 359k products, label corrections applied server-side. Health: Apple Health + Health Connect import/export. Safety: independent security review, all medium findings fixed; biometric lock.
- Android 1.0.0 APK built and signed locally, tested end to end on an emulator (setup → vault → search → product → log → weigh-in → Health Connect → sync), published at :10000/download. Release builds refuse cleartext HTTP (seen in the test).
- Next: Ahmed installs it on his phone; iOS needs his Apple developer account (docs/INSTALL.md).
- Repo made public (25 commits, all authored by Ahmed BERRADA, history checked for hostnames and secrets first); secret scanning and push protection on. README screenshots, Dependabot.
- Android 1.0.1: arm64 only, 43 MB instead of 134 MB, same signing key; replaces 1.0.0 on the download page.

## 2026-12-03
- Dependabot PRs applied by hand where they make sense (Actions), closed otherwise (Expo-pinned packages, TypeScript 7 and ESLint 10 fail with Expo SDK 58); config now ignores those. A pnpm release-age bypass added by `expo install` was refused.
- Recipes (cooked weight, servings) and favourites.
- Sync robustness: the server accepts valid events and reports rejected ids; the phone sets rejected events aside, with a one-by-one fallback for older servers.
- Android 1.0.2 published (43 MB). Vault still not created: waiting for Ahmed to pair his phone.

## 2026-12-28
- Full audit (business rules, architecture, 80 end-to-end checks on the real food database): 27 defects or gaps. All priority ones fixed.
- Numbers: expenditure no longer biased at the start (true 2,600 kcal: 2,385 → 2,600 after 22 daily weigh-ins), one rule for complete days, alcohol energy, missing additives no longer read as none, progression by equipment and planned sets, ±300 kcal really per week.
- Safety: the server never recreates or overwrites a vault whose files are missing, checked restore command, daily and weekly snapshots, resend after a restore, unpairing never drops unsent entries silently.
- Screens: scan history, targets, sets that can be fixed or deleted, workout resumed with its routine, decimal commas, confirmations, visible errors.
- iPhone: installable web app served by the home server (ADR 0003), tested offline with the Chromium and WebKit engines. Not tested yet on a real iPhone.
- Plan for the bulk accepted (spec 2026-12-28, ADR 0004 to 0006). The app is now called Milon.
- Slice 1: lean bulk as a share of body weight with a target weight and an end date (old goals still read); Today on a breathing anatomical body, calories and protein left; black and ice blue, dark by default; Settings on their own screen; bench press, incline press, row and squat animated from an open anatomical model, still images with reduced motion.
- Slices 2 and 9: Milon, a neutral anatomical mannequin, performs 65 movements that cover about 250 library exercises; an exercise without its own movement says it shows the closest one. Body map front and back on every exercise, thumbnails in the picker, kept for offline use. Tests check that knees and elbows only bend the human way.
- Slice 3: live session with previous values, one-tap sets, rest timer that survives a reload, superset, drop set, upper/lower programme, and a question at the end about keeping the changes.
- Slice 10: same as yesterday, copy a meal or a day, undo. Copies are written all together or not at all.
- Slice 6: an iPhone Shortcut sends sleep, steps and resting heart rate with its own revocable token. Not tried yet on a real iPhone.
- Slice 7: weight against the goal band, waist, photos kept in the vault, strength, sleep, weekly check-in.
- Slices 4, 5 and 8: cosmetic sheet with the reason, limit, source and date of each ingredient that matters; my products, with a list pasted or read from a photo on the server; weekly read of the official lists, alerts for my products only. An independent review found missed disruptors, missed bans and lists cut short; all fixed, and checked over 27,643 products. In doubt the app says unknown, never safe.

## 2026-12-29
- Slice 11: the app follows the phone, French or English, the server too. All 878 exercises named in French, search by everyday words (abdos, pecs, cuisses), with or without accents.
- Checks: 474 unit tests, 25 pipeline tests, 69 figure tests, 12 end-to-end suites on the merged app. Not tested yet: a real iPhone, in particular the Shortcut and the camera.
- First feedback, slice 8: a score out of 100 for cosmetics from official statuses only (ADR 0007), with its reasons, and better products of the same kind.
- Slices 1 and 10: the session shows its time, volume, sets and the muscles worked; framed sets with a square tick, RPE, any row ticked or corrected, a whole exercise at once, rest and notes under the title. Screens, panels and ticks move in, never with reduced motion.
- Slice 2: exercise page with records, a curve per measure and period, instructions in French and English for 247 exercises, a standing note.
- Slices 4 and 5: week strip, streak with one forgiven day, scan and dictation inside each meal. Everything dictated is confirmed before it is added.
- Slice 9: a second Shortcut sends the watch's heart rate and energy at the end of a workout; the server gives them to the session of that time. Not tried on a real watch.
- An independent review of these slices found ten defects (corrections and notes that could be lost, "a 125 g steak" read as 100 g, partial watch data taken as whole): all fixed.
- An independent review of slice 8 found ten defects (missing commas that hid a banned name, misspelt names, half names accused, scores on lists of two names, options without the same protection): all checked and fixed, 27,643 lists rescored.
- Slices 6 and 7: Milon has a skin, a face and eyes, breathes and blinks; he turns under the finger, a touched muscle shows its week. Standing, he takes the build closest to height, weight and waist, and Progress compares any two weigh-ins. An independent review found six defects (a mistyped weigh-in changing him, touches off after a build change, a later waist rewriting the past, no way in for VoiceOver): five fixed, one left (the outlines of all builds load together, about 200 KB).
- Slice 3: movements checked against written technique, not by a coach; ten added, 75 in all, every one drawn again with the new Milon. 371 figure tests.
- First real iPhone test: dictation heard nothing, a milk's barcode was unknown. Dictation now records on the phone and is read on the server (ADR 0008); a barcode missing from the food pack is asked to Open Food Facts.

## 2026-12-30
- Second feedback: dictation works on the iPhone. Empty labels no longer read as 0 kcal: worked out from the macros, else estimated from similar products (marked ≈), else unknown; the journal offers the real values for foods already logged at 0 (DATA-QUALITY.md). Search puts reference foods first, then products sold in the country of the language.
- Adding food rebuilt around one screen per meal: touch a food and it is in, its amount is set in a tray at the bottom (steps, portions, typed), everything saves by itself, "Done" goes back. One "Add" per meal on the day, with the scanner and the microphone beside it. Dictation: shorter review list with the same amount control, 14 more everyday foods, one request per food instead of up to four.
