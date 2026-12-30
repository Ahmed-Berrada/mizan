# Mizan server

The API the phone talks to. It runs on a home server, reachable only on the tailnet. Security model: [docs/SECURITY.md](../../docs/SECURITY.md).

## Run
```bash
cp apps/server/.env.example apps/server/.env      # set your Tailscale login and host folders
docker compose -f apps/server/compose.yaml up -d --build
tailscale serve --bg --https=10000 http://127.0.0.1:8795
```
The food database (`foods.sqlite`) comes from `pipeline/`, the speech model is downloaded once ([docs/DATA.md](../../docs/DATA.md)). The model's folder is `~/.cache/mizan/speech/model`, or `MIZAN_SPEECH_HOST_DIR`.

## First use
`H=https://<machine>.<tailnet>.ts.net:10000`

```bash
curl -X POST $H/api/init    -H 'content-type: application/json' -d '{"passphrase":"<12+ characters>"}'
curl -X POST $H/api/devices -H 'content-type: application/json' -d '{"passphrase":"…","name":"iphone"}'
#   → {"device":{…},"token":"mzn_…"}   shown once, only its hash is stored
curl $H/api/me -H 'authorization: Bearer mzn_…'
```

After a restart the vault is locked (data routes answer `423`) until you run:
```bash
curl -X POST $H/api/unlock -H 'content-type: application/json' -d '{"passphrase":"…"}'
```
If the passphrase is lost, the data can't be recovered.

## API
| Route | Needs | Does |
|---|---|---|
| `GET /healthz` | nothing (container healthcheck) | `ok` |
| `GET /api/status` | tailnet login | initialized, unlocked, damaged, server version, food DB size and date |
| `POST /api/init` | tailnet login, once | creates the encrypted vault |
| `POST /api/unlock` | passphrase | loads the key into memory |
| `POST /api/devices` | passphrase | pairs a device, returns its token once |
| `DELETE /api/devices/:id` | passphrase | revokes a device |
| `GET /api/devices`, `GET /api/me` | device token | devices / this device |
| `GET /api/products/:code` | device token | product by barcode (EAN, UPC-A, UPC-E, GTIN-14) |
| `GET /api/search?q=&limit=` | device token | full-text product search |
| `POST /api/speech` | device token | text of a dictated meal (16-bit samples, 16 kHz, one minute, 20 a minute) |
| `GET /api/care/products/:code` | device token | cosmetic by barcode, with its sheet |
| `GET /api/care/search?q=&limit=` | device token | cosmetics by name |
| `POST /api/care/check` | device token | sheet of an ingredient list |
| `POST /api/care/photo` | device token | text of a photographed list (JPEG, 4 MB, 10 a minute) |
| `GET /api/care/watch` | device token | alerts for my products, readings, state of the sources |
| `GET /api/push` | device token | notifications: public key, times, this phone's address |
| `PUT`, `DELETE /api/push/address` | device token | sends the questions to this phone, or stops |
| `PUT /api/push/questions/:question` | device token | on or off and time (`breakfast`, `lunch`, `dinner`, `training`) |
| `POST /api/push/answer` | device token | the question of the day has an answer |
| `POST /api/events` | device token | stores up to 500 events, idempotent by id |
| `GET /api/events?since=&limit=` | device token | events after a sequence number |

`/api/me` and `/api/events` also return `dbId` (changes when a snapshot is restored: phones then resend everything) and `version` (changes with the server or `packages/core`: phones retry rejected events).

Unlock, pairing and init answer `401 wrong_passphrase` only when the key is wrong. `500 vault_damaged` means a file is missing or corrupt (restore a snapshot, or put `vault.json` back); `503 storage_error` means a file can't be read or written (permissions, full disk). Neither counts as a failed attempt.

## Restore a snapshot
```bash
docker compose -f apps/server/compose.yaml stop server
scripts/restore-snapshot.sh                    # list
scripts/restore-snapshot.sh mizan-<time>.db    # asks for the passphrase, checks, then restores
docker compose -f apps/server/compose.yaml up -d server
```
The replaced database goes to `set-aside/` in the data folder and is never deleted automatically.

## Develop
```bash
pnpm --filter @mizan/server test
MIZAN_FOODS_DB=~/.cache/mizan/out/foods.sqlite MIZAN_DATA_DIR=/tmp/mizan-dev pnpm --filter @mizan/server dev
```
