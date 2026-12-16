#!/usr/bin/env bash
# Healthcheck simple del POS: si /api/health no responde, reinicia turnos
# y deja registro en syslog. Lo corre turnos-healthcheck.timer cada minuto.
set -u

URL="${TURNOS_HEALTH_URL:-http://127.0.0.1:8787/api/health}"

if curl -fsS --max-time 3 "$URL" >/dev/null 2>&1; then
  # Aviso si viene reiniciando demasiado (NRestarts de systemd)
  restarts="$(systemctl show -p NRestarts --value turnos.service 2>/dev/null || echo 0)"
  if [ "${restarts:-0}" -ge 3 ] 2>/dev/null; then
    logger -t turnos-healthcheck -p user.warning \
      "turnos.service acumula ${restarts} reinicios; revisar journalctl -u turnos"
  fi
  exit 0
fi

logger -t turnos-healthcheck -p user.err \
  "healthcheck fallo ($URL); reiniciando turnos.service"
systemctl restart turnos.service
