#!/usr/bin/env bash
# One-time (and safe-to-rerun) MySQL setup for local StickSmart.
#
#   ./scripts/setup-db.sh
#
# Reads connection settings from .env in the repo root (copy
# backend/.env.example to .env first). It NEVER drops an existing database:
#   - creates hockey_training_assistant from TT3database/TT3database.sql only
#     if that database does not exist yet,
#   - seeds the 4 drills (skips drills that already exist),
#   - adds the backend's session tables (CREATE TABLE IF NOT EXISTS).
set -euo pipefail
cd "$(dirname "$0")/.."

DB_NAME_EXPECTED="hockey_training_assistant"

if ! command -v mysql >/dev/null 2>&1; then
  echo "✗ The 'mysql' command was not found. Install MySQL 8 (Mac: brew install mysql && brew services start mysql)." >&2
  exit 1
fi

if [ ! -f .env ]; then
  sed 's/^DB_PASSWORD=YOUR_PASSWORD_HERE$/DB_PASSWORD=/' backend/.env.example > .env
  echo "• Created .env from backend/.env.example (empty MySQL password)."
fi

# Read KEY=VALUE lines from .env without executing them.
env_get() {
  local key="$1" default="$2" line val=""
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in "$key="*) val="${line#*=}" ;; esac
  done < .env
  val="${val%$'\r'}"
  printf '%s' "${val:-$default}"
}

DB_HOST="$(env_get DB_HOST localhost)"
DB_PORT="$(env_get DB_PORT 3306)"
DB_USER="$(env_get DB_USER root)"
DB_NAME="$(env_get DB_NAME "$DB_NAME_EXPECTED")"
if [ "$(env_get DB_PASSWORD "")" = "YOUR_PASSWORD_HERE" ]; then
  echo "✗ .env still has DB_PASSWORD=YOUR_PASSWORD_HERE. Set your MySQL password (or leave it empty: DB_PASSWORD=)." >&2
  exit 1
fi
export MYSQL_PWD="$(env_get DB_PASSWORD "")"

if [ "$DB_NAME" != "$DB_NAME_EXPECTED" ]; then
  echo "✗ DB_NAME in .env must be $DB_NAME_EXPECTED (the schema script creates that name)." >&2
  exit 1
fi

M=(mysql -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER")

if ! "${M[@]}" -e "SELECT 1" >/dev/null 2>&1; then
  echo "✗ Could not connect to MySQL at $DB_HOST:$DB_PORT as $DB_USER." >&2
  echo "  Is MySQL running (Mac: brew services start mysql)? Is DB_PASSWORD in .env right?" >&2
  echo "  (Edit .env, then run this again.)" >&2
  exit 1
fi

exists="$("${M[@]}" -N -e "SELECT COUNT(*) FROM information_schema.schemata WHERE schema_name='$DB_NAME'")"
if [ "$exists" = "0" ]; then
  echo "• Creating database $DB_NAME…"
  "${M[@]}" < TT3database/TT3database.sql >/dev/null
else
  echo "• Database $DB_NAME already exists — keeping its data."
fi

echo "• Seeding drill catalog (existing drills are skipped)…"
"${M[@]}" "$DB_NAME" < TT3database/drill_catalog.sql >/dev/null

echo "• Adding backend session tables…"
"${M[@]}" < backend/session_migration.sql >/dev/null

drills="$("${M[@]}" -N "$DB_NAME" -e "SELECT COUNT(*) FROM drills")"
if [ "$drills" = "4" ]; then
  echo "✓ Database ready (4 drills)."
else
  echo "✗ Expected 4 drills, found $drills." >&2
  exit 1
fi
