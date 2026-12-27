# Mizan · ميزان

**Scan · Eat · Train.** A self-hosted nutrition and training app for iOS and Android with a built-in product scanner.

- **Scanner:** scan any barcode and get a transparent 0–100 health score (nutrition, additives, processing). Every point taken off says why, with its source. Better alternatives come from the same category, and you can filter them by store: Lidl, Aldi, Carrefour, Auchan, Leclerc, U and more.
- **Nutrition:** fast food logging from about 4.5M products plus generic foods, with macro targets that adapt to your real weight trend.
- **Training:** routines, sets/reps/RIR, PRs, progression suggestions, volume per muscle.
- **Self-hosted and private:** runs on my own home server, reachable only over my private Tailscale network. The phone stays light and works offline. No third-party account, no tracking.
- **Trustworthy data:** bad product data is detected and flagged (about 5 % of Open Food Facts entries have impossible values), and every score shows its confidence. See [docs/DATA-QUALITY.md](docs/DATA-QUALITY.md).

<p>
  <img src="docs/screenshots/product.png" width="270" alt="Product page: Nutella scores 24/100, with every deduction explained">
  <img src="docs/screenshots/journal.png" width="270" alt="Food journal: today's calories and macros by meal">
</p>

> **Status: closed at version 1, December 2026.** Everything above is built and tested: the server runs on my home server, and the Android app was tested end to end on an emulator. The iPhone build is configured but was never produced. Ideas that were not built are in [docs/PLAN.md](docs/PLAN.md).

## How it works
- `pipeline/` turns the full [Open Food Facts](https://world.openfoodfacts.org) dump into one SQLite file with full-text search ([docs/DATA.md](docs/DATA.md)).
- The server serves it, along with my history, to the phone over Tailscale ([ADR 0002](docs/adr/0002-home-server-over-tailscale.md), [SECURITY.md](docs/SECURITY.md)).
- `packages/core/` holds all the logic as pure, tested TypeScript shared by server and phone: scores, data-quality rules, recommendations, the calorie estimate and progression.
- `apps/server/` is the API; `apps/mobile/` is the Expo Router app.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and the scoring method in [docs/SCORING.md](docs/SCORING.md).

## Install
Android APK served by your own server, iPhone via an EAS build: see [docs/INSTALL.md](docs/INSTALL.md).

## Development
```bash
pnpm install
pnpm check        # lint, typecheck, tests, dead code
pnpm --filter @mizan/mobile start   # phone app (development build)

cd pipeline && uv sync --dev && uv run pytest
```

## Data and licence
Code: MIT. Food data © Open Food Facts contributors, under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/); product photos CC BY-SA. Scores are information, not medical advice.
