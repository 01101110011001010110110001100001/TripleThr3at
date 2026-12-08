#!/usr/bin/env bash
# Restore the StickSmart database from a backup made by ./scripts/backup-db.sh.
#
#   ./scripts/restore-db.sh backups/sticksmart-20261208-150000.sql
#   ./scripts/restore-db.sh <file> --yes      (skip the confirmation)
#
# This REPLACES the current database with the backup: anything saved after the
# backup was taken is lost. It's how you roll back. Works with Docker (when the
# `db` container is running) or your own MySQL (connection from .env).
set -euo pipefail
cd "$(dirname "$0")/.."

DB_NAME="hockey_training_assistant"
FILE="${1:-}"
YES="${2:-}"

if [ -z "$FILE" ] || [ ! -f "$FILE" ]; then
  echo "Usage: ./scripts/restore-db.sh <backup.sql> [--yes]" >&2
  [ -n "$FILE" ] && echo "✗ No such file: $FILE" >&2
  ls -1t backups/*.sql 2>/dev/null | head -5 | sed 's/^/  available: /' >&2 || true
  exit 1
fi
if ! tail -n 1 "$FILE" | grep -q "Dump completed" || ! grep -q "CREATE DATABASE.*\`$DB_NAME\`" "$FILE"; then
  echo "✗ $FILE isn't a complete StickSmart backup from ./scripts/backup-db.sh." >&2
  exit 1
fi

if [ "$YES" != "--yes" ]; then
  echo "This replaces the current StickSmart database with $FILE."
  echo "Anything saved since that backup will be lost."
  read -r -p "Type 'restore' to continue: " answer
  [ "$answer" = "restore" ] || { echo "Cancelled. Nothing changed."; exit 1; }
fi

docker_db_running() {
  command -v docker >/dev/null 2>&1 &&
    docker compose ps --status running --services 2>/dev/null | grep -qx db
}

if docker_db_running; then
  echo "• Restoring into the Docker database…"
  run_mysql() {
    docker compose exec -T db sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql -uroot "$@"' sh "$@"
  }
else
  if ! command -v mysql >/dev/null 2>&1 || [ ! -f .env ]; then
    echo "✗ The Docker database isn't running, and there's no local MySQL set up (mysql + .env)." >&2
    echo "  Start the app first (docker compose up), then run this again." >&2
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
  export MYSQL_PWD="$(env_get DB_PASSWORD "")"
  M_ARGS=(-h "$(env_get DB_HOST localhost)" -P "$(env_get DB_PORT 3306)" -u "$(env_get DB_USER root)")
  echo "• Restoring into the local MySQL database…"
  run_mysql() { mysql "${M_ARGS[@]}" "$@"; }
fi

run_mysql < "$FILE"

counts="$(run_mysql -N "$DB_NAME" -e \
  "SELECT (SELECT COUNT(*) FROM drills), (SELECT COUNT(*) FROM workouts), (SELECT COUNT(*) FROM training_sessions)")"
read -r drills workouts sessions <<< "$counts"
echo "✓ Restored: $drills drills, $workouts workouts, $sessions training sessions."
