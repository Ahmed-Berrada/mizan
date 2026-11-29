# Security model

Mizan stores health data (meals, weight, training), so it's handled as sensitive.

## Assets
- My database: scans, meals, weights, workouts, habits.
- The server host (it runs other services too).
- Device tokens.

## Threats and controls
| Threat | Control |
|---|---|
| Internet scanning, exploitation of the API | Not published to the internet: tailnet only via `tailscale serve`; container bound to 127.0.0.1 |
| A lost or stolen phone | Revocable per-device token; the Tailscale device can be removed from the admin console; app lock (biometrics) planned |
| Another device on the tailnet | Tailnet ACLs limited to my devices + identity allowlist + device token |
| Malformed or hostile input (including product data) | Zod schemas on every request, body-size limits, parameterized SQL, output encoding |
| Bugs in the service reaching the host | Non-root container, read-only filesystem, no capabilities, CPU/memory limits, food DB mounted read-only |
| Data loss | Nightly backups of the user database, restore tested in M1 |
| Secrets leaking into this public repo | Tokens only in environment files (gitignored), hostnames kept out of the repo, secret scanning in CI |

## Out of scope
- Public internet exposure. If that ever changes, it goes behind Cloudflare Tunnel + Access with a new review.
