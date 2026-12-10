#!/usr/bin/env bash
# Run StickSmart on a phone, camera and voice included. Phones only allow the
# camera and microphone on trusted https:// pages, so this gives the app one.
#
#   ./scripts/phone-demo.sh        an https://….trycloudflare.com link (any
#                                  network); if Cloudflare won't give one, it
#                                  falls back to the Wi-Fi link below
#   ./scripts/phone-demo.sh wifi   an https:// link on this Wi-Fi only, no
#                                  outside service (phone needs a one-time setup)
#   ./scripts/phone-demo.sh stop   close both links (the app keeps running)
#
# The Cloudflare link works for anyone who has it while it runs, and frames pass
# through Cloudflare; the Wi-Fi link never leaves your network. Stop after the demo.
set -euo pipefail
cd "$(dirname "$0")/.."

MODE="${1:-auto}"
CERTS=docker/certs

stop_all() {
  docker compose --profile phone --profile wifi rm -sf tunnel web-https >/dev/null 2>&1 || true
}

if [ "$MODE" = "stop" ]; then
  stop_all
  echo "✓ Phone links closed. The app still runs at http://localhost:8080."
  exit 0
fi

if ! docker info >/dev/null 2>&1; then
  echo "✗ Docker isn't running. Start Docker Desktop and try again." >&2
  exit 1
fi

echo "• Starting the app…"
docker compose up -d --build >/dev/null 2>&1

# ---- Cloudflare link ---------------------------------------------------------
try_tunnel() {
  # Cloudflare's free quick tunnels are sometimes refused ("429", too many
  # requests): try a few times, waiting a little longer each time.
  local attempt logs url=""
  for attempt in 1 2 3; do
    echo "• Asking Cloudflare for a link (try $attempt of 3)…"
    docker compose --profile phone rm -sf tunnel >/dev/null 2>&1 || true
    docker compose --profile phone up -d tunnel >/dev/null 2>&1
    for _ in $(seq 1 30); do
      logs="$(docker compose --profile phone logs tunnel 2>/dev/null || true)"
      url="$(printf '%s' "$logs" | grep -Eo 'https://[a-z0-9-]+\.trycloudflare\.com' | tail -1 || true)"
      if [ -n "$url" ]; then
        # Wait until the link reaches the app and its API
        for _ in $(seq 1 30); do
          if [ "$(curl -s -o /dev/null -w '%{http_code}' "$url/api/health" || true)" = "200" ]; then
            TUNNEL_URL="$url"
            return 0
          fi
          sleep 2
        done
        break
      fi
      printf '%s' "$logs" | grep -q "provisioning failed" && break
      sleep 1
    done
    [ "$attempt" -lt 3 ] && sleep $((attempt * 10))
  done
  docker compose --profile phone rm -sf tunnel >/dev/null 2>&1 || true
  return 1
}

# ---- Wi-Fi link --------------------------------------------------------------
lan_ips() {
  local ip
  for ifc in en0 en1 en2 bridge100; do
    ip="$(ipconfig getifaddr "$ifc" 2>/dev/null || true)"
    [ -n "$ip" ] && echo "$ip"
  done
  command -v hostname >/dev/null && hostname -I 2>/dev/null | tr ' ' '\n' | grep -E '^[0-9.]+$' || true
}

make_certs() {
  # A certificate authority made once per computer (the phone trusts it once),
  # and a server certificate remade each run for this computer's current IPs.
  mkdir -p "$CERTS"
  if [ ! -f "$CERTS/sticksmart-ca.key" ]; then
    openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -sha256 \
      -keyout "$CERTS/sticksmart-ca.key" -out "$CERTS/sticksmart-ca.crt" \
      -subj "/CN=StickSmart demo (this computer only)" \
      -addext "basicConstraints=critical,CA:TRUE" \
      -addext "keyUsage=critical,keyCertSign,cRLSign" 2>/dev/null
  fi
  local san="DNS:localhost,IP:127.0.0.1" ip
  for ip in $IPS; do san="$san,IP:$ip"; done
  local host; host="$(scutil --get LocalHostName 2>/dev/null || hostname -s)"
  san="$san,DNS:$host.local"
  openssl req -newkey rsa:2048 -nodes -sha256 -subj "/CN=StickSmart demo" \
    -keyout "$CERTS/server-key.pem" -out "$CERTS/server.csr" 2>/dev/null
  printf 'subjectAltName=%s\nextendedKeyUsage=serverAuth\nbasicConstraints=CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\n' "$san" > "$CERTS/server.ext"
  # 397 days: the longest a phone accepts
  openssl x509 -req -in "$CERTS/server.csr" -CA "$CERTS/sticksmart-ca.crt" -CAkey "$CERTS/sticksmart-ca.key" \
    -CAcreateserial -days 397 -sha256 -extfile "$CERTS/server.ext" -out "$CERTS/server.pem" 2>/dev/null
  rm -f "$CERTS/server.csr" "$CERTS/server.ext"
}

start_wifi() {
  IPS="$(lan_ips | sort -u | tr '\n' ' ')"
  if [ -z "${IPS// /}" ]; then
    echo "✗ This computer isn't on a network (Wi-Fi or hotspot)." >&2
    exit 1
  fi
  make_certs
  docker compose --profile wifi rm -sf web-https >/dev/null 2>&1 || true
  docker compose --profile wifi up -d web-https >/dev/null 2>&1
  local ip; ip="$(echo "$IPS" | awk '{print $1}')"
  for _ in $(seq 1 20); do
    [ "$(curl -sk -o /dev/null -w '%{http_code}' "https://127.0.0.1:8443/api/health" || true)" = "200" ] && break
    sleep 1
  done
  echo
  echo "✓ Open this on your phone (same Wi-Fi or hotspot as this computer):"
  echo
  echo "     https://$ip:8443"
  echo
  echo "  First time on a phone, trust this computer once:"
  echo "   1. On the phone open  http://$ip:8081  and allow the download."
  echo "   2. iPhone: Settings → Profile Downloaded → Install."
  echo "      Then Settings → General → About → Certificate Trust Settings →"
  echo "      turn on \"StickSmart demo\"."
  echo "      Android: Settings → Security → Install a certificate → CA certificate."
  echo "  Without it the phone warns the page isn't private, and may block the camera."
  echo
  echo "  Close it afterwards: ./scripts/phone-demo.sh stop"
}

case "$MODE" in
  wifi)
    start_wifi
    ;;
  auto)
    TUNNEL_URL=""
    if try_tunnel; then
      echo
      echo "✓ Open this on your phone (any network):  $TUNNEL_URL"
      command -v qrencode >/dev/null 2>&1 && qrencode -t ansiutf8 "$TUNNEL_URL"
      echo
      echo "  Close it afterwards: ./scripts/phone-demo.sh stop"
    else
      echo "• Cloudflare wouldn't give a link right now (its free links are"
      echo "  rate-limited). Using the Wi-Fi link instead."
      start_wifi
    fi
    ;;
  *)
    echo "Usage: ./scripts/phone-demo.sh [wifi|stop]" >&2
    exit 1
    ;;
esac
