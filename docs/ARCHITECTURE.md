# Architecture

```
Open Food Facts dump ──► pipeline/ (Python, DuckDB) ──► foods.sqlite (read-only)
Open Beauty Facts dump ──► pipeline/ ─────────────────► beauty.sqlite (read-only, optional)
                                                             │
                     home server (Docker, 127.0.0.1)         ▼
                     ┌────────────────────────────────────────────┐
                     │ apps/server (TypeScript)                   │
                     │   food lookup/search · quality · scores     │
                     │   recommendations · my DB (events, stats)   │
                     └───────────────▲────────────────────────────┘
                                     │ HTTPS, tailnet only (tailscale serve)
                     ┌───────────────┴────────────────────────────┐
                     │ apps/mobile (Expo)                          │
                     │   camera scan · UI · small SQLite:          │
                     │   offline outbox + product cache            │
                     └────────────────────────────────────────────┘
        packages/core: pure TS shared by both (scores, quality, algorithms)
```

## Components
- **pipeline/**: builds the food database from the Open Food Facts dump. `normalize.py` holds tested cleaning helpers (names, stores, house brands, additives, images); `build.py` streams the dump through DuckDB into SQLite with FTS5; `additives.py` produces the additive risk table.
- **packages/core/**: everything worth testing, with no I/O: health score, data-quality rules, recommendations ranking, expenditure estimate, progression.
- **apps/server/**: API, auth, my database, food database access. Runs as a hardened container.
  - Cosmetics: `care.ts` (routes), `beauty.ts` (product database), `substances.ts` (readers of the official lists), `watch.ts` (weekly refresh and alerts), `outbound.ts` (the only way out to the internet), `ocr.ts` (photo of a list). The rules are in `packages/core/src/cosmetics.ts`.
- **apps/mobile/**: Expo Router screens, camera, offline outbox and cache.

## Sync
The phone writes events (scan, food entry, weight, set…) with client-generated IDs to its outbox, then pushes them when the server is reachable. The server applies them idempotently and is the source of truth. Edits and deletes are events too, so both sides keep the full history as long as one of them still has it: the server's snapshots can be up to 6 h old, and events not yet sent exist only on the phone.

- **Restored server:** every sync answer carries the database id (`dbId`). When it changes, the phone marks all its events as unsent, pushes them again and pulls everything.
- **Refused events:** a batch over the 256 KB limit is halved until it passes. An event refused on its own stays on the phone, is counted as `rejected`, and is retried when the server `version` changes.
- **Unpairing:** the phone syncs one last time and refuses to erase events the server doesn't have, unless forced. A revoked phone can be paired again without erasing anything.
- **Food pack:** `pipeline/` builds and checks the new file aside, then renames it; the server swaps it in within seconds, without a restart.

## Weekly watch
The server checks every hour what is due. Each source is read once a week, and tried again a day later when it failed. A list goes through its reader and its sanity checks, is compared with the last copy, and the differences are kept. The first reading is a silent starting point. `GET /api/care/watch` crosses the differences with the products on my shelf, so only what concerns me becomes an alert; `watch_read` events hide the ones I read.

## Key decisions
- [0001 Local-first with an offline food pack](adr/0001-local-first-offline-food-pack.md) (superseded)
- [0002 Home server over Tailscale, thin phone client](adr/0002-home-server-over-tailscale.md)
- [0004 Cosmetics rated from official lists](adr/0004-cosmetics-rated-from-official-lists.md)

See also [SECURITY.md](SECURITY.md), [DATA-QUALITY.md](DATA-QUALITY.md), [DATA.md](DATA.md), [SCORING.md](SCORING.md).
