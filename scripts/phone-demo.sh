#!/usr/bin/env bash
# Run StickSmart on a phone, camera and voice included:
#
#   ./scripts/phone-demo.sh          start, and print the https:// link
#   ./scripts/phone-demo.sh stop     close the link (the app keeps running)
#
# Phones only allow the camera and microphone on https:// pages, so this opens
# a free Cloudflare quick tunnel to the app running here in Docker. The link is
# new each time. Anyone with it can open the app while the tunnel runs, so stop
# it after the demo. Open the link on any phone, on any network.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ "${1:-}" = "stop" ]; then
  docker compose --profile phone stop tunnel >/dev/null 2>&1 || true
  docker compose --profile phone rm -f tunnel >/dev/null 2>&1 || true
  echo "✓ Tunnel closed. The app still runs at http://localhost:8080."
  exit 0
fi

if ! docker info >/dev/null 2>&1; then
  echo "✗ Docker isn't running. Start Docker Desktop and try again." >&2
  exit 1
fi

echo "• Starting the app and the tunnel (the first run downloads the tunnel, ~30 s)…"
docker compose --profile phone up -d --build >/dev/null

url=""
for _ in $(seq 1 60); do
  url="$(docker compose --profile phone logs tunnel 2>/dev/null | grep -Eo 'https://[a-z0-9-]+\.trycloudflare\.com' | tail -1 || true)"
  [ -n "$url" ] && break
  sleep 1
done
if [ -z "$url" ]; then
  echo "✗ The tunnel didn't give a link. Check: docker compose --profile phone logs tunnel" >&2
  exit 1
fi

# Wait until the link actually reaches the app and its API
for _ in $(seq 1 30); do
  [ "$(curl -s -o /dev/null -w '%{http_code}' "$url/api/health" || true)" = "200" ] && break
  sleep 2
done

echo
echo "✓ Open this on your phone:  $url"
if command -v qrencode >/dev/null 2>&1; then qrencode -t ansiutf8 "$url"; fi
echo
echo "  Camera tracking: stand the phone 2–3 m away, allow the camera, turn on"
echo "  Camera tracking. Stop the link afterwards: ./scripts/phone-demo.sh stop"
