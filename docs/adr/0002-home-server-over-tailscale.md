# 0002. Home server over Tailscale, thin phone client

- Date: 2026-11-29
- Status: accepted (supersedes [0001](0001-local-first-offline-food-pack.md))

## Context
0001 put a 1.2 GB food pack and all user data on the phone. I want the phone light, every scan and meal kept as long-term history, and room for heavier work (data-quality checks, personal statistics, models trained on my data) that doesn't belong on a phone. I already run an always-on home server.

## Decision
- **The server is the source of truth.** A TypeScript service (`apps/server`) runs in Docker on the home server. It holds the food database (read-only, built by `pipeline/`) and my database (logs, scans, weights, workouts).
- **It's reachable only on my tailnet.** The container listens on 127.0.0.1, and `tailscale serve` provides HTTPS on the tailnet. Nothing is published to the public internet and no router port is opened.
- **Defense in depth** (details in [SECURITY.md](../SECURITY.md)):
  1. Network: Tailscale (WireGuard), tailnet ACLs limited to my devices, host firewall unchanged.
  2. Identity: the Tailscale identity header must match an allowlist **and** each device sends a revocable bearer token (stored hashed).
  3. App: Zod validation on every input, body-size limits, rate limiting, parameterized SQL only, food DB opened read-only.
  4. Container: non-root, read-only filesystem, no capabilities, resource limits.
  5. Data: nightly backups; encryption at rest decided in M1.
- **The phone is thin but works offline.** A small on-device SQLite keeps an outbox of events (scans, food entries, weights, sets) plus a cache of recently seen products, so scanning and logging work with no signal and sync when the tailnet is reachable.
- **Logic is shared.** Scores, quality checks and algorithms live in `packages/core` and run on both the server and the phone (so cached products can be scored offline).

## Consequences
- The phone app is a few MB, not 1.2 GB. Food data updates happen on the server only.
- The phone needs the Tailscale app connected to reach the server; offline mode covers gaps.
- I now operate a service: monitoring, backups and updates become part of the project.
- Public exposure (for example Cloudflare Tunnel + Access) stays out of scope unless I decide to share the app.
