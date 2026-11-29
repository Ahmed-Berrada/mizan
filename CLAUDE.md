# Mizan

Personal nutrition + training app with a built-in product scanner (MacroFactor + Hevy + Yuka in one), for iOS and Android. Not commercial: built for Ahmed's own use, for learning, and as a GitHub portfolio piece.

## Machine context (read first)
This project lives on Ahmed's home-lab server (HP ProBook 450 G7, Ubuntu 24.04).
- **Machine state:** `~/setup/MACHINE.md`. **Any change outside this repo** must be appended to `~/setup/CHANGELOG.md` as `- YYYY-MM-DD HH:MM <what changed>: <why> (undo: <how>)`.
- Toolchain: Node LTS via fnm + pnpm, Python via uv, gh. Use `pnpm` and `uv`.
- No Mac: iOS builds go through EAS cloud builds; day-to-day dev uses a dev build or Expo Go.
- Large data (Open Food Facts dump, built packs) lives in `~/.cache/mizan/` (raw dump in `raw/`, built packs in `out/`), never in git and never elsewhere in `~/Projects` (nightly backups).

## Rules
- **Never write secrets** into code, docs, commits or logs. `.env` is gitignored; commit only `.env.example`.
- Remote is a **private** GitHub repo for now. It is meant to become public (portfolio), but only when Ahmed says so.
- Small conventional commits (`feat:`, `fix:`, `chore:`, `docs:`), pushed straight to `main` after each milestone checklist item. Keep CI green.
- Run `pnpm check` (lint, typecheck, tests, knip) and, for the pipeline, `uv run pytest && uv run ruff check .` before committing.
- Sole author: Ahmed BERRADA. No AI attribution in commits, PRs or code.

## Architecture in one paragraph
Local-first: all user data in on-device SQLite, no backend. Food data comes from an offline pack (`foods.sqlite`, built by `pipeline/` from the Open Food Facts dump, downloaded by the app once) with the live OFF API as a fallback for missing barcodes. All logic (scores, recommendations, calorie estimate, progression) lives in `src/core/` as pure, tested TypeScript; screens in `src/app/` (Expo Router) only render. See `docs/ARCHITECTURE.md` and `docs/SCORING.md`.

## Docs workflow
- `docs/PLAN.md`: milestones and checklist; tick items as they land.
- `docs/ARCHITECTURE.md`, `docs/DATA.md`, `docs/SCORING.md`: how it works.
- `docs/adr/NNNN-title.md`: one ADR per significant decision.
- `docs/LOG.md`: dated session log, one short entry per working session.

## Commands
- Install: `pnpm install` · pipeline: `cd pipeline && uv sync --dev`
- Dev: `pnpm start` (needs a dev build for native modules)
- All checks: `pnpm check` (`lint`, `typecheck`, `test`, `lint:dead`)
- Food pack: `cd pipeline && uv run python -m mizan_pipeline.build --parquet ~/.cache/mizan/raw/food.parquet --out ~/.cache/mizan/out/foods.sqlite`
- Additives table: `uv run python -m mizan_pipeline.additives <additives.json> ../src/core/data/additives.json`
