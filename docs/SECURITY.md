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

## How the layers are implemented
- **Identity:** `tailscale serve` adds `Tailscale-User-Login` to requests from tailnet users. The server only accepts logins listed in `MIZAN_ALLOWED_LOGINS`. A process already running on the server could fake the header by talking to 127.0.0.1 directly, which is why the device token is required as well.
- **Vault:** the user database is SQLCipher-encrypted with a 256-bit key derived from my passphrase (Argon2id, 64 MiB, 3 passes). The passphrase is never stored; after a restart the server is locked (data routes answer 423) until it is unlocked again. Wrong passphrases lock it out for 1 s, 2 s, 4 s… up to an hour.
- **Devices:** pairing and revoking need the passphrase; tokens (`mzn_…`, 256 random bits) are shown once and stored as SHA-256.
- **Backups:** an encrypted snapshot (`VACUUM INTO`) every 6 h and on shutdown, newest 3 kept. Restore = copy a snapshot to `mizan.db` next to `vault.json` and unlock. Covered by tests.
- Tests: `apps/server/test/`.

## Review 2026-11-30
An independent review of server, app and git history found no critical issues. Fixed afterwards:
- Unlock attempts and vault creation are serialised (parallel guesses can't bypass the lockout; two concurrent inits can't corrupt the vault), and the lockout survives restarts (`lockout.json`).
- The server refuses to start without `MIZAN_ALLOWED_LOGINS` (explicit `MIZAN_DEV_NO_IDENTITY=1` for local development).
- The app only talks to `https://` servers (http only for localhost), opens only `https://` source links from product data, keeps the token and the lock flag in the keychain with `WHEN_UNLOCKED_THIS_DEVICE_ONLY`, wipes its local data on unpairing, and hides content in the app switcher when the lock is on.
- The container runs with `init: true`.

Accepted: the local phone database isn't encrypted (protected by the OS sandbox, no cloud backup, optional biometric lock); the rate limiter is keyed per user (single user).

## Distribution
- Android APK served only on the tailnet at `/download` (same identity check as the API), only files named `mizan-x.y.z.apk`, with its SHA-256 shown. Signed with a key kept in `~/.config/mizan` (backed up, never in git).

## Out of scope
- Public internet exposure. If that ever changes, it goes behind Cloudflare Tunnel + Access with a new review.
