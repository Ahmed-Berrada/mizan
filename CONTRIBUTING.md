# Conventions

## Rules
- Never write secrets into code, docs, commits or logs. `.env` is gitignored; only `.env.example` is committed.
- This repository is public. No hostnames, tailnet names, IP addresses, tokens or personal data.
- Small conventional commits (`feat:`, `fix:`, `chore:`, `docs:`). Keep CI green.
- Run `pnpm check` (lint, typecheck, tests, dead code) and, for the pipeline, `uv run pytest && uv run ruff check .` before committing.
- Dependencies managed by Expo go through `pnpm exec expo install --fix`. Never add `minimumReleaseAgeExclude` entries to bypass pnpm's release-age protection; wait for the release to age instead.
- Expo changes with every SDK release: read the documentation of the version in `apps/mobile/package.json` before using an Expo or React Native API.
- Native folders (`ios/`, `android/`) are generated: configure native behaviour in `app.json` and config plugins.

## Where things are
- `docs/ARCHITECTURE.md`, `docs/DATA.md`, `docs/DATA-QUALITY.md`, `docs/SCORING.md`, `docs/SECURITY.md`: how it works.
- `docs/RULES.md`: business rules.
- `docs/adr/NNNN-title.md`: one record per significant decision.

## Commands
- Install: `pnpm install`; pipeline: `cd pipeline && uv sync --dev`
- Development: `pnpm --filter @mizan/mobile start`; server: `pnpm --filter @mizan/server dev`
- Food pack: `cd pipeline && uv run python -m mizan_pipeline.build --parquet ~/.cache/mizan/raw/food.parquet --out ~/.cache/mizan/out/foods.sqlite`
- Additives table: `uv run python -m mizan_pipeline.additives <additives.json> ../packages/core/src/data/additives.json`
