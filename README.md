<img src="design/logo.svg" width="88" align="left" alt="Milon logo: a back in V made of rising bars">

# Milon

**Scan · Eat · Train.** A self-hosted nutrition and training app for iPhone and Android with a built-in product scanner.

*Milon is the name of the app; the repo and its packages keep their first name, Mizan.*

- **Scanner:** scan any barcode and get a transparent 0–100 health score (nutrition, additives, processing). Every point taken off says why, with its source. Better alternatives come from the same category, and you can filter them by store: Lidl, Aldi, Carrefour, Auchan, Leclerc, U and more.
- **Nutrition:** fast food logging from about 4.5M products plus generic foods, with macro targets that adapt to your real weight trend. A lean bulk is set as a share of body weight, with a target weight and an end date.
- **Training:** an anatomical man shows the movement and which muscles work most (75 animated movements for about 240 exercises); live sessions with supersets and drop sets, routines, sets, reps and RPE, PRs, progression suggestions, volume per muscle.
- **Cosmetics:** scan a shampoo and see which ingredients are banned, limited or recognised as endocrine disruptors, with the official source and date. My own products are checked again every week.
- **Body:** weight against the goal, waist, photos, sleep and steps from the Apple Watch.
- **French and English:** follows the phone.
- **Self-hosted and private:** runs on my own home server, reachable only over my private Tailscale network. The phone stays light and works offline. No third-party account, no tracking.
- **Trustworthy data:** bad product data is detected and flagged (about 5 % of Open Food Facts entries have impossible values), and every score shows its confidence. See [docs/DATA-QUALITY.md](docs/DATA-QUALITY.md).

<p>
  <img src="docs/screenshots/today.png" width="260" alt="Today: calories and macros left, tied by thin lines to Milon, whose worked muscles are lit">
  <img src="docs/screenshots/exercise.png" width="260" alt="Bench press: the man lowers the bar, chest in the brightest blue">
  <img src="docs/screenshots/product.png" width="260" alt="Product page: a health score with every deduction explained">
</p>

> **Status: in use and growing, December 2026.** The server and the iPhone web app run on a home server. The business rules are in [docs/RULES.md](docs/RULES.md).

## How it works
- `pipeline/` turns the full [Open Food Facts](https://world.openfoodfacts.org) dump into one SQLite file with full-text search ([docs/DATA.md](docs/DATA.md)).
- The server serves it, along with my history, to the phone over Tailscale ([ADR 0002](docs/adr/0002-home-server-over-tailscale.md), [SECURITY.md](docs/SECURITY.md)).
- `packages/core/` holds all the logic as pure, tested TypeScript shared by server and phone: scores, data-quality rules, recommendations, the calorie estimate and progression.
- `apps/server/` is the API; `apps/mobile/` is the Expo Router app.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and the scoring method in [docs/SCORING.md](docs/SCORING.md).

## Install
iPhone web app and Android APK, both served by your own server: see [docs/INSTALL.md](docs/INSTALL.md).

## Development
```bash
pnpm install
pnpm check        # lint, typecheck, tests, dead code
pnpm e2e          # browser journeys: add, dictate, train, unlock, notifications
pnpm --filter @mizan/mobile start   # phone app (development build)

cd pipeline && uv sync --dev && uv run pytest
```

`pnpm e2e` exports the web app, then starts its own servers on free ports with an empty vault and a few made-up foods: no food pack, speech reader or microphone is needed. It isn't part of `pnpm check`. Once per machine, get the browser with `pnpm exec playwright install chromium`.

Conventions are in [CONTRIBUTING.md](CONTRIBUTING.md).

## Data and licence
Code: © 2026 Ahmed Berrada. All rights reserved. Food data © Open Food Facts contributors, under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/); product photos CC BY-SA. Anatomical figures: adapted from Z-Anatomy (CC BY-SA 4.0) and BodyParts3D, © The Database Center for Life Science (CC BY-SA 2.1 Japan), shared under CC BY-SA 4.0 ([details](apps/mobile/assets/figures/LICENSE.md)). Scores are information, not medical advice.
