#!/usr/bin/env bash
# Put a snapshot of the encrypted database back, on the home server.
#   scripts/restore-snapshot.sh                 list the snapshots
#   scripts/restore-snapshot.sh <snapshot.db>   check it with the passphrase, then restore it
# The server must be stopped. The current database is kept in <data>/set-aside/, never deleted.
set -euo pipefail
COMPOSE_FILE="${MIZAN_COMPOSE_FILE:-$(dirname "$0")/../apps/server/compose.yaml}"
compose() { docker compose -f "$COMPOSE_FILE" "$@"; }

if [[ $# -gt 0 && -n "$(compose ps --quiet --status running --status restarting server)" ]]; then
  echo "The server is running. Stop it first:" >&2
  echo "  docker compose -f $COMPOSE_FILE stop server" >&2
  exit 1
fi
TTY=()
[[ -t 0 ]] || TTY=(-T)
compose run --rm --no-deps "${TTY[@]}" server node --import tsx src/restore.ts "$@"
if [[ $# -gt 0 ]]; then
  echo "Now: docker compose -f $COMPOSE_FILE up -d server, then unlock with the passphrase."
fi
