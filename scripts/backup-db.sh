#!/usr/bin/env bash
# Back up the StickSmart database to a single .sql file.
#
#   ./scripts/backup-db.sh                 -> backups/sticksmart-YYYYMMDD-HHMMSS.sql
#   ./scripts/backup-db.sh my-backup.sql   -> that file
#
# Works with either setup:
#   - Docker (`docker compose up`): used when the `db` container is running.
#   - Your own MySQL (`./scripts/setup-db.sh`): reads the connection from .env.
#
# The file holds the whole hockey_training_assistant database (schema + data)
# and starts with DROP DATABASE, so restoring it puts the database back exactly
# as it was. Restore with ./scripts/restore-db.sh. backups/ is git-ignored:
# backups contain users' data and must never be committed.
set -euo pipefail
cd "$(dirname "$0")/.."

DB_NAME="hockey_training_assistant"
OUT="${1:-backups/sticksmart-$(date +%Y%m%d-%H%M%S).sql}"
DUMP_FLAGS=(--single-transaction --routines --triggers --add-drop-database --databases "$DB_NAME")

mkdir -p "$(dirname "$OUT")"
TMP="$OUT.partial"
trap 'rm -f "$TMP"' EXIT

docker_db_running() {
  command -v docker >/dev/null 2>&1 &&
    docker compose ps --status running --services 2>/dev/null | grep -qx db
}

if docker_db_running; then
  echo "• Backing up the Docker database…"
  # The root password comes from the container's own environment (docker-compose.yml).
  docker compose exec -T db sh -c \
    'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysqldump -uroot "$@"' sh "${DUMP_FLAGS[@]}" > "$TMP"
else
  if ! command -v mysqldump >/dev/null 2>&1; then
    echo "✗ The Docker database isn't running and 'mysqldump' isn't installed." >&2
    echo "  Start the app first (docker compose up), or install MySQL 8." >&2
    exit 1
  fi
  if [ ! -f .env ]; then
    echo "✗ The Docker database isn't running and there's no .env for a local MySQL." >&2
    echo "  Start the app first (docker compose up), or run ./scripts/setup-db.sh." >&2
    exit 1
  fi
  env_get() { # read KEY=VALUE from .env without executing it
    local key="$1" default="$2" line val=""
    while IFS= read -r line || [ -n "$line" ]; do
      case "$line" in "$key="*) val="${line#*=}" ;; esac
    done < .env
    val="${val%$'\r'}"
    printf '%s' "${val:-$default}"
  }
  echo "• Backing up the local MySQL database…"
  MYSQL_PWD="$(env_get DB_PASSWORD "")" mysqldump \
    -h "$(env_get DB_HOST localhost)" -P "$(env_get DB_PORT 3306)" -u "$(env_get DB_USER root)" \
    "${DUMP_FLAGS[@]}" > "$TMP"
fi

# mysqldump ends a complete dump with this line; anything else is a cut-off file.
if ! tail -n 1 "$TMP" | grep -q "Dump completed"; then
  echo "✗ The backup is incomplete, so it was not saved." >&2
  exit 1
fi
mv "$TMP" "$OUT"
trap - EXIT
echo "✓ Saved $OUT ($(du -h "$OUT" | cut -f1 | tr -d ' '))."
echo "  Restore it with: ./scripts/restore-db.sh $OUT"
