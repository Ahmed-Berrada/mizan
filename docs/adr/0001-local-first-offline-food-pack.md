# 0001. Local-first with an offline food pack

- Date: 2026-11-29
- Status: superseded by [0002](0002-home-server-over-tailscale.md)

## Context
Mizan is personal and non-commercial, so there is no budget for a server. Scanning in a supermarket must be instant even with poor signal. I want every product: generic foods and everything sold at Lidl, Aldi, Carrefour, Auchan, Leclerc, U and the rest, worldwide.

## Decision
- All user data stays on the phone (SQLite). No backend, no account.
- The whole Open Food Facts database (every product with a name, all countries) is turned into one read-only SQLite file by `pipeline/`, published as a GitHub Release asset, and downloaded by the app once.
- The live OFF API is only a fallback for barcodes missing from the pack; results are cached locally.

## Consequences
- Scans and searches work offline and cost nothing to run.
- The pack is large (one-time download over Wi-Fi), and rebuilding it is a manual pipeline run.
- The pack is a derived Open Food Facts database, so it stays under ODbL with attribution (see `docs/DATA.md`).
- Sync between devices is out of scope; export/backup covers it later.
