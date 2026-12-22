#!/usr/bin/env bash
# Watchdog del kiosco (usuario): si el turnero dejó de enviar heartbeat
# hace >120 s pero el servidor responde, Chromium está colgado -> reiniciar.
# Si el servidor no responde, no toca nada (lo levanta turnos.service /
# turnos-healthcheck). Si el turnero nunca hizo ping (recién arrancó),
# tampoco hace nada: el kiosk.service con Restart=always cubre ese caso.
set -u

URL="${TURNOS_HEALTH_URL:-http://127.0.0.1:8787/api/health}"
THRESHOLD_MS="${TURNOS_KIOSK_STALE_MS:-120000}"

body="$(curl -fsS --max-time 3 "$URL" 2>/dev/null)" || exit 0

seen="$(printf '%s' "$body" | python3 -c '
import sys, json
try:
    v = json.load(sys.stdin).get("turneroSeenAgoMs")
except Exception:
    v = None
print(v if isinstance(v, (int, float)) else "")
' 2>/dev/null || true)"

[ -z "$seen" ] && exit 0

if [ "$seen" -gt "$THRESHOLD_MS" ] 2>/dev/null; then
  logger -t turnos-kiosk-watchdog -p user.err \
    "heartbeat turnero vencido hace ${seen} ms; reiniciando kiosco"
  systemctl --user restart turnos-kiosk.service
fi
