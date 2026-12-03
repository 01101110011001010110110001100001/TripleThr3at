#!/usr/bin/env bash
# Run StickSmart locally with the database: API on :8000, app on :8080.
#
#   ./scripts/start-local.sh          (Ctrl-C stops both)
#
# First time only: ./scripts/setup-db.sh
# If the API or MySQL is down, the app still works — it shows
# "Database unavailable" and saves progress in the browser instead.
set -euo pipefail
cd "$(dirname "$0")/.."

PY="${PYTHON:-python3}"
API_PORT=8000
APP_PORT=8080 # must stay 8080: the API only accepts requests from this port

if ! "$PY" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)' 2>/dev/null; then
  echo "✗ Python 3.9 or newer is required ($PY)." >&2
  exit 1
fi

if command -v lsof >/dev/null 2>&1; then
  for port in $API_PORT $APP_PORT; do
    # Only a server listening there: a browser's leftover connection to the port doesn't count.
    if lsof -ti "TCP:$port" -sTCP:LISTEN >/dev/null 2>&1; then
      echo "✗ Port $port is already in use. Stop whatever is running there (lsof -i :$port) and try again." >&2
      exit 1
    fi
  done
fi

if [ ! -f .env ]; then
  echo "✗ No .env yet. Run ./scripts/setup-db.sh first." >&2
  exit 1
fi
if grep -q '^DB_PASSWORD=YOUR_PASSWORD_HERE' .env; then
  echo "✗ .env still has DB_PASSWORD=YOUR_PASSWORD_HERE. Set your MySQL password (or leave it empty: DB_PASSWORD=)." >&2
  exit 1
fi

if [ ! -x backend/.venv/bin/python ]; then
  echo "• Creating backend/.venv…"
  "$PY" -m venv backend/.venv
fi
echo "• Checking Python packages…"
backend/.venv/bin/python -m pip install -q --disable-pip-version-check -r backend/requirements.txt

pids=()
cleanup() {
  trap - INT TERM EXIT
  for pid in "${pids[@]:-}"; do kill "$pid" 2>/dev/null || true; done
  echo
  echo "Stopped."
}
trap cleanup INT TERM EXIT

echo "• Starting API on http://127.0.0.1:$API_PORT …"
backend/.venv/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port "$API_PORT" --log-level warning &
pids+=($!)

echo "• Starting app on http://localhost:$APP_PORT …"
"$PY" scripts/serve_frontend.py "$APP_PORT" &
pids+=($!)

health=""
for _ in $(seq 1 20); do
  health="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$API_PORT/health" || true)"
  [ "$health" = "200" ] && break
  sleep 0.5
done

echo
if [ "$health" = "200" ]; then
  echo "✓ API and database OK."
else
  echo "⚠ The API is not healthy (HTTP ${health:-no answer}). The app still works, but nothing is saved to MySQL."
  echo "  Check MySQL is running and run ./scripts/setup-db.sh."
fi
tracking="$(curl -s "http://127.0.0.1:$API_PORT/tracking/status" || true)"
case "$tracking" in
  *'"available":true'*) echo "✓ Camera tracking ready." ;;
  *) echo "• Camera tracking off (timer-only mode). To turn it on, see backend/README.md → Camera Tracking." ;;
esac
echo "✓ Open http://localhost:$APP_PORT   (Ctrl-C to stop)"
if command -v open >/dev/null 2>&1; then open "http://localhost:$APP_PORT" || true; fi

wait
