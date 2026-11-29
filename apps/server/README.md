# Mizan server

The API the phone talks to. It runs on a home server, reachable only on the tailnet. Security model: [docs/SECURITY.md](../../docs/SECURITY.md).

## Run
```bash
cp apps/server/.env.example apps/server/.env      # set your Tailscale login and host folders
docker compose -f apps/server/compose.yaml up -d --build
tailscale serve --bg --https=10000 http://127.0.0.1:8795
```
The food database (`foods.sqlite`) comes from `pipeline/` ([docs/DATA.md](../../docs/DATA.md)).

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
| `GET /api/status` | tailnet login | initialized, unlocked, food DB size and date |
| `POST /api/init` | tailnet login, once | creates the encrypted vault |
| `POST /api/unlock` | passphrase | loads the key into memory |
| `POST /api/devices` | passphrase | pairs a device, returns its token once |
| `DELETE /api/devices/:id` | passphrase | revokes a device |
| `GET /api/devices`, `GET /api/me` | device token | devices / this device |
| `GET /api/products/:code` | device token | product by barcode |
| `GET /api/search?q=&limit=` | device token | full-text product search |
| `POST /api/events` | device token | stores up to 500 events, idempotent by id |
| `GET /api/events?since=&limit=` | device token | events after a sequence number |

## Develop
```bash
pnpm --filter @mizan/server test
MIZAN_FOODS_DB=~/.cache/mizan/out/foods.sqlite MIZAN_DATA_DIR=/tmp/mizan-dev pnpm --filter @mizan/server dev
```
