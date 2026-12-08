#!/usr/bin/env bash
# Instala servicio + udev en el P156. Correr desde el repo:
#   sudo bash deploy/install-pos.sh
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP_USER="${TURNOS_USER:-laboratorio-bioqu-mico-central}"
APP_DIR="${TURNOS_DIR:-/home/${APP_USER}/apps/turnos}"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Correr con sudo" >&2
  exit 1
fi

if [[ ! -f "$APP_DIR/dist/server/index.js" ]]; then
  echo "Falta build en $APP_DIR (npm run build)" >&2
  exit 1
fi

id "$APP_USER" >/dev/null
usermod -aG lp "$APP_USER"

install -m 0644 "$REPO_ROOT/deploy/99-turnos-lp.rules" /etc/udev/rules.d/99-turnos-lp.rules
udevadm control --reload-rules
udevadm trigger -c add -s usb 2>/dev/null || true
# parport/lp:
if [[ -e /dev/lp0 ]]; then
  chgrp lp /dev/lp0
  chmod 0660 /dev/lp0
fi

UNIT=/etc/systemd/system/turnos.service
sed "s|laboratorio-bioqu-mico-central|${APP_USER}|g; s|/home/laboratorio-bioqu-mico-central/apps/turnos|${APP_DIR}|g" \
  "$REPO_ROOT/deploy/turnos.service" >"$UNIT"

systemctl daemon-reload
systemctl enable turnos.service
systemctl restart turnos.service
systemctl --no-pager --full status turnos.service || true

echo
echo "OK. Log: journalctl -u turnos -f"
echo "Esperado en log: printer=usb"
