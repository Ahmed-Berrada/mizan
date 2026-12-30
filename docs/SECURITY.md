# Security model

Mizan stores health data (meals, weight, training), so it's handled as sensitive.

## Assets
- My database: scans, meals, weights, workouts, habits, sleep, progress photos.
- The server host.
- Device tokens.

## Threats and controls
| Threat | Control |
|---|---|
| Internet scanning, exploitation of the API | Not published to the internet: tailnet only via `tailscale serve`; container bound to 127.0.0.1 |
| A lost or stolen phone | Revocable per-device token; the Tailscale device can be removed from the admin console; optional app lock (biometrics) |
| Another device on the tailnet | Tailnet ACLs limited to my devices + identity allowlist + device token |
| Malformed or hostile input (including product data) | Zod schemas on every request, body-size limits, parameterized SQL, output encoding |
| Bugs in the service reaching the host | Non-root container, read-only filesystem, no capabilities, CPU/memory limits, food DB mounted read-only |
| Hostile downloads (lists, opinions, studies) | Fixed https addresses in the code (`outbound.ts`), no redirects, 60 s and 8 MB limits counted after decompression, bounded readers, sanity checks: a file that looks wrong is refused whole and the last good copy stays |
| A push address that points the server at my network | Only the hosts of Apple, Google, Mozilla and Microsoft, over https on the usual port, no redirects (`outbound.ts`) |
| Hostile photos and ingredient lists | JPEG only, size and pixel limits, Tesseract run without a shell, killed after 25 s, one photo at a time, ten a minute; texts capped at 10,000 characters and shown as text only |
| Data loss | Encrypted snapshots (below), copied off the server every night by a job outside this repo; restore covered by automated tests, including after a crash |
| Secrets leaking into this public repo | Tokens only in environment files (gitignored), hostnames kept out of the repo, GitHub secret scanning and push protection on the repo (no scan in `ci.yml`) |

## How the layers are implemented
- **Identity:** `tailscale serve` adds `Tailscale-User-Login` to requests from tailnet users. The server only accepts logins listed in `MIZAN_ALLOWED_LOGINS`. A process already running on the server could fake the header by talking to 127.0.0.1 directly, which is why the device token is required as well.
- **Vault:** the user database is SQLCipher-encrypted with a 256-bit key derived from my passphrase (Argon2id, 64 MiB, 3 passes). The passphrase is never stored; after a restart the server is locked (data routes answer 423) until it is unlocked again. Wrong passphrases lock it out for 1 s, 2 s, 4 s… up to an hour.
- **Devices:** pairing and revoking need the passphrase; tokens (`mzn_…`, 256 random bits) are shown once and stored as SHA-256.
- **Health token:** the iPhone Shortcut has its own token (`mzh_…`, 256 random bits), shown once and stored as SHA-256. It is kept in another table than the phones' tokens, so `POST /api/health-import` is the only route that accepts it, and that route accepts no other token; a test tries every route of the server. It reads nothing back: the answer only sums up what was just sent. One token at a time, made and revoked in Settings → Apple Watch; it also stops when the phone that made it is unpaired, and after a restore. Limits: 10 sends a minute, 128 KB each, same identity check as the rest. While the vault is locked it answers 423 and stores nothing.
  - Anyone who can open the Shortcut can read this token. At worst it adds false sleep, steps, heart or weight values.
- **Progress photos:** stored in the encrypted database and nowhere else. The phone redraws the picture before sending it, so the place, time and camera model are gone; the server checks that the bytes are a whole JPEG, whatever their name, and removes any metadata left. 3 MB at most, `Cache-Control: no-store`, never stored by the service worker, never overwritten.
  - **Deleting** erases the picture from the database (overwritten, not just unlinked) and from every snapshot on the server. If that fails half-way, the next snapshot finishes it. A damaged snapshot doesn't stop the others: it is named in the server log, the app says so, and each new snapshot tries again.
  - It can't reach copies made elsewhere: the nightly copy off the server (until it rotates) and `set-aside/` after a restore. Both are encrypted. Erasing rewrites each snapshot that held the photo, which blocks the server for a few seconds once there are many.
- **Snapshots:** while unlocked, the server writes an encrypted snapshot (`VACUUM INTO`) every 6 h and on shutdown, unless nothing changed. Kept: the newest 3, one per day for 14 days, one per week for 8 weeks (days and weeks without a snapshot don't count). Each one is a full copy, photos included: a year of monthly photos (about 0.35 MB each) adds about 4 MB to the database and 80 to 90 MB to the snapshots folder.
- **Restore:** stop the server, then `scripts/restore-snapshot.sh <snapshot>`. It refuses to run while the server is up, checks the snapshot with the passphrase, moves the current `mizan.db`, `-wal` and `-shm` to `set-aside/` (never deleted), and puts the snapshot in place. A snapshot is useless without the `vault.json` it was made with (it holds the salt): back up both.
  - Copying a snapshot over `mizan.db` by hand also works: an old `-wal` left next to it would corrupt it, so the server tests the log on a copy at unlock and moves it aside when it doesn't belong to the database.
  - Every phone is unpaired by a restore, so one revoked since the snapshot can't come back: pair again, nothing on the phone is erased.
  - A restore gives the database a new id. Phones see it at the next sync and send everything they hold again, so what was recorded after the snapshot comes back from them. What no phone still holds is lost.
- **Missing or broken files:** a missing or empty `mizan.db`, or data without `vault.json`, answers `vault_damaged`; nothing is created or deleted. Unreadable or read-only files answer `storage_error`. Only a key that doesn't decrypt the database counts as a wrong passphrase. (A destroyed first page looks the same as a wrong key: if a phrase you are sure of is refused, restore a snapshot.)
- **Outbound traffic:** none by default in the code; the container turns on the weekly watch (`MIZAN_WATCH=on`). The watch contacts four hosts: `api.tech.ec.europa.eu`, `edlists.org`, `health.ec.europa.eu`, `eutils.ncbi.nlm.nih.gov`, with a generic client name. The questions are built from the public lists and are the same whatever I own; matching with my products happens on the server, for a paired phone. `MIZAN_WATCH=off` stops all of it. With `MIZAN_LOOKUP=on` (also set by the container), a valid barcode I open that the food pack doesn't have is asked to `world.openfoodfacts.org`: the barcode and nothing else, 20 a minute at most, the answer rebuilt field by field. Product photos are loaded by the phone from `images.openfoodfacts.org` and `images.openbeautyfacts.org`, which therefore see the barcodes I look at.
- **Watch files:** `<data>/watch/state.json` holds only public data, so it is not encrypted. My products and the alerts I read are events in the vault.
- **Notifications** ([ADR 0009](adr/0009-questions-by-web-push.md)): with `MIZAN_PUSH=on` (set by the container), Milon's questions go to the push service of each phone that asked for them. The message is encrypted for that phone and holds the question's name and the day. `<data>/push/state.json` (mode 600) is not encrypted, because questions leave while the vault is locked: times, time zone, push addresses, the last day each question was settled, and this server's private push key. Whoever reads it could send a false question to my phone, nothing more. An address answered 404 or 410 is deleted, and so are those of unpaired phones once the vault is open. `MIZAN_PUSH_CONTACT` (`mailto:` or `https:`) is the contact shown to the push services; the default is a placeholder.
- **Photo of a list:** made smaller on the phone (which drops the place and date), sent to my server, piped into Tesseract. The server never writes it to disk nor sends it on. Tesseract runs as the same unprivileged user, in the read-only container.
- **Dictated meal:** raw 16-bit samples, one minute at most, 20 a minute, from a paired phone only. A second container reads them, with no data, no settings and no way out to the internet ([ADR 0008](adr/0008-dictation-read-on-my-server.md)). The sound is never written to disk; the text comes back to the phone and is saved only as the foods I confirm.
- Tests: `apps/server/test/`.

## Review 2026-11-30
An independent review of server, app and git history found no critical issues. Fixed afterwards:
- Unlock attempts and vault creation are serialised (parallel guesses can't bypass the lockout; two concurrent inits can't corrupt the vault), and the lockout survives restarts (`lockout.json`).
- The server refuses to start without `MIZAN_ALLOWED_LOGINS` (explicit `MIZAN_DEV_NO_IDENTITY=1` for local development).
- The app only talks to `https://` servers (http only for localhost), opens only `https://` source links from product data, keeps the token and the lock flag in the keychain with `WHEN_UNLOCKED_THIS_DEVICE_ONLY`, wipes its local data on unpairing (after a last sync, and not if events would be lost without confirmation), and covers the screen in the app switcher when the lock is on.
- The container runs with `init: true`.

Accepted: the local phone database isn't encrypted (protected by the OS sandbox, no cloud backup, optional biometric lock); the rate limiter is keyed per user (single user).

## Distribution
- Android APK served only on the tailnet at `/download` (same identity check as the API), only files named `mizan-x.y.z.apk`, with its SHA-256 shown. Signed with a key kept in `~/.config/mizan` (backed up, never in git).

## Out of scope
- Public internet exposure. If that ever changes, it goes behind Cloudflare Tunnel + Access with a new review.
