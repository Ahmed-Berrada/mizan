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
  - Food: `foods.ts` (the food pack), `lookup.ts` (a barcode it doesn't have, asked to Open Food Facts), `speech.ts` and `speech-main.ts` (dictated meals, read in their own container).
  - Cosmetics: `care.ts` (routes), `beauty.ts` (product database), `careoptions.ts` (better products, scores kept in memory), `substances.ts` (readers of the official lists), `watch.ts` (weekly refresh and alerts), `outbound.ts` (the only way out to the internet), `ocr.ts` (photo of a list). The rules are in `packages/core/src/cosmetics.ts`.
  - Notifications: `push.ts` (what is asked, when, to which phones; routes under `/api/push`). Shown by `apps/mobile/scripts/push-worker.js`, answered on `/ask`.
- **apps/mobile/**: Expo Router screens, camera, offline outbox and cache.

## Sync
The phone writes events (scan, food entry, weight, set…) with client-generated IDs to its outbox, then pushes them when the server is reachable. The server applies them idempotently and is the source of truth. Edits and deletes are events too, so both sides keep the full history as long as one of them still has it: the server's snapshots can be up to 6 h old, and events not yet sent exist only on the phone.

- **Restored server:** every sync answer carries the database id (`dbId`). When it changes, the phone marks all its events as unsent, pushes them again and pulls everything.
- **Refused events:** a batch over the 256 KB limit is halved until it passes. An event refused on its own stays on the phone, is counted as `rejected`, and is retried when the server `version` changes.
- **Unpairing:** the phone syncs one last time and refuses to erase events the server doesn't have, unless forced. A revoked phone can be paired again without erasing anything.
- **Food pack:** `pipeline/` builds and checks the new file aside, then renames it; the server swaps it in within seconds, without a restart.

## Health data from the watch
A web app can't read Apple Health, so an iPhone Shortcut posts the last 7 days to `POST /api/health-import` ([ADR 0006](adr/0006-health-data-by-iphone-shortcut.md)). The Shortcut only lists raw samples; `packages/core/src/health-import.ts` makes days out of them:
- **Format:** JSON with `sleep`, `steps`, `heart` and optionally `weight`, each a text (or list) with one `start;end;value;source` per line. Plain text works too, with the kind first on each line. Dates in ISO 8601, or as the iPhone writes them in English or French; those without a time zone use the one of the phone that made the token. Decimal commas, units and French sleep stages are understood. What isn't is sent back in `ignored` and shown in the app.
- **Sleep:** overlapping samples are merged. When the watch gives stages, only they count; "in bed" and "awake" never do. A night belongs to the day of waking, naps are left out.
- **Steps:** the phone and the watch count the same walk, so for each hour the device that counted the most is kept (for daily totals, the highest one).
- **Same data twice:** a day is written only when it differs from what is stored. Its event id comes from its content and from the event it replaces, so a corrected value replaces the old one, even going back to an earlier value. A list that wasn't sent changes nothing. The oldest day of a list may be cut by "the last 7 days", so it can't lower a stored value.
- The phone gets the resulting `health_day` and `weight` events with its normal sync.

## Weekly check-in
`weeklyReview` in `packages/core/src/weight.ts` holds the ["Bulk" rules](RULES.md#bulk): it returns what is missing, when the next check-in is, or a proposal. Only a tap writes the `targets` and `goal` events. The band on the chart runs from half to 1.5 × the goal's rate, and starts again from the real weight every 4 weeks at most, so a slow month is never to be caught up.

## Progress photos
The phone shrinks a photo to 1440 px and draws it again, saves the `body_photo` event, then sends the picture to `PUT /api/photos/:id`. In that order, a lost answer never leaves a picture that no list shows. The picture lives only in the vault; the event holds its id and date. The `body_photo_delete` event erases it, so deleting works offline too.

## Weekly watch
The server checks every hour what is due. Each source is read once a week, and tried again a day later when it failed. A list goes through its reader and its sanity checks, is compared with the last copy, and the differences are kept. A line that disappears only counts as removed when the next reading, a day later, agrees; a list that loses more than 2% of its lines is refused. The first reading is a silent starting point. `GET /api/care/watch` crosses the differences with the products on my shelf, so only what concerns me becomes an alert; `watch_read` events hide the ones I read.

## Key decisions
- [0001 Local-first with an offline food pack](adr/0001-local-first-offline-food-pack.md) (superseded)
- [0002 Home server over Tailscale, thin phone client](adr/0002-home-server-over-tailscale.md)
- [0004 Cosmetics rated from official lists](adr/0004-cosmetics-rated-from-official-lists.md)
- [0006 Health data sent by an iPhone Shortcut](adr/0006-health-data-by-iphone-shortcut.md)
- [0009 Questions sent by Web Push](adr/0009-questions-by-web-push.md)

See also [SECURITY.md](SECURITY.md), [DATA-QUALITY.md](DATA-QUALITY.md), [DATA.md](DATA.md), [SCORING.md](SCORING.md).
