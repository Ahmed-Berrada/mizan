# Mizan

Personal nutrition + training app with a built-in product scanner (MacroFactor + Hevy + Yuka in one), for iOS and Android. Not commercial: built for Ahmed's own use, for learning, and as a GitHub portfolio piece.

## Local notes
Machine-specific context (server, paths, network) lives in `CLAUDE.local.md`, which is gitignored. Read it first when it exists.

## Rules
- **Never write secrets** into code, docs, commits or logs. `.env` is gitignored; commit only `.env.example`.
- The repo is **public** (portfolio). Never commit hostnames, tailnet names, IPs, tokens, personal data or anything from `CLAUDE.local.md`.
- Small conventional commits (`feat:`, `fix:`, `chore:`, `docs:`), pushed straight to `main` after each milestone checklist item. Keep CI green.
- Run `pnpm check` (lint, typecheck, tests, knip) and, for the pipeline, `uv run pytest && uv run ruff check .` before committing.
- Sole author: Ahmed BERRADA. No AI attribution in commits, PRs or code.

## Architecture in one paragraph
The home server is the source of truth (ADR 0002): `apps/server` (TypeScript, Docker, 127.0.0.1, tailnet-only via `tailscale serve`) holds the read-only food DB built by `pipeline/` and my database. `apps/mobile` (Expo) is a thin client with an offline outbox and product cache. All logic (scores, data-quality rules, recommendations, calorie estimate, progression) lives in `packages/core` as pure, tested TypeScript shared by both. The monorepo split lands in M1; until then the app is at the repo root. See `docs/ARCHITECTURE.md`, `docs/SECURITY.md`, `docs/DATA-QUALITY.md`.

## Docs workflow
- `docs/PLAN.md`: milestones and checklist; tick items as they land.
- `docs/ARCHITECTURE.md`, `docs/DATA.md`, `docs/DATA-QUALITY.md`, `docs/SCORING.md`, `docs/SECURITY.md`: how it works.
- `docs/adr/NNNN-title.md`: one ADR per significant decision.
- `docs/LOG.md`: dated session log, one short entry per working session.

## Commands
- Install: `pnpm install` · pipeline: `cd pipeline && uv sync --dev`
- Dev: `pnpm start` (needs a dev build for native modules)
- All checks: `pnpm check` (`lint`, `typecheck`, `test`, `lint:dead`)
- Food pack: `cd pipeline && uv run python -m mizan_pipeline.build --parquet ~/.cache/mizan/raw/food.parquet --out ~/.cache/mizan/out/foods.sqlite`
- Additives table: `uv run python -m mizan_pipeline.additives <additives.json> ../src/core/data/additives.json`
