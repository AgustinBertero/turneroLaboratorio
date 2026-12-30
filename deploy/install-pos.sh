#!/usr/bin/env bash
# Instala/actualiza servicio + udev + healthcheck en el P156. Correr desde el repo:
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

GIT_COMMIT="$(git -C "$APP_DIR" rev-parse --short HEAD 2>/dev/null || echo local)"
UNIT=/etc/systemd/system/turnos.service
sed "s|laboratorio-bioqu-mico-central|${APP_USER}|g; s|/home/laboratorio-bioqu-mico-central/apps/turnos|${APP_DIR}|g; s|__GIT_COMMIT__|${GIT_COMMIT}|g" \
  "$REPO_ROOT/deploy/turnos.service" >"$UNIT"

# Healthcheck (timer cada 60 s)
install -m 0755 "$REPO_ROOT/deploy/turnos-healthcheck.sh" /usr/local/bin/turnos-healthcheck.sh
install -m 0644 "$REPO_ROOT/deploy/turnos-healthcheck.service" /etc/systemd/system/turnos-healthcheck.service
install -m 0644 "$REPO_ROOT/deploy/turnos-healthcheck.timer" /etc/systemd/system/turnos-healthcheck.timer

# Watchdog de sticks (ADB): script + timer; config en /etc/turnos-sticks.conf
install -m 0755 "$REPO_ROOT/deploy/turnos-stick-watchdog.sh" /usr/local/bin/turnos-stick-watchdog.sh
install -m 0644 "$REPO_ROOT/deploy/turnos-sticks-watchdog.service" /etc/systemd/system/turnos-sticks-watchdog.service
install -m 0644 "$REPO_ROOT/deploy/turnos-sticks-watchdog.timer" /etc/systemd/system/turnos-sticks-watchdog.timer
if [[ ! -f /etc/turnos-sticks.conf ]]; then
  install -m 0644 "$REPO_ROOT/deploy/turnos-sticks.conf.example" /etc/turnos-sticks.conf
  echo "AVISO: editar /etc/turnos-sticks.conf con las IP:puerto de los sticks" >&2
fi
command -v adb >/dev/null || echo "AVISO: falta adb en el POS (sudo apt install android-tools)" >&2

systemctl daemon-reload
systemctl enable turnos.service
systemctl restart turnos.service
systemctl enable --now turnos-healthcheck.timer
systemctl enable --now turnos-sticks-watchdog.timer

# Kiosco Chromium (servicio de usuario) + watchdog por heartbeat
BROWSER="$(command -v chromium-browser || command -v chromium || true)"
if [[ -n "$BROWSER" ]]; then
  USER_UNITS="/home/${APP_USER}/.config/systemd/user"
  install -d -o "$APP_USER" -g "$APP_USER" "$USER_UNITS"
  sed "s|__BROWSER__|${BROWSER}|g" \
    "$REPO_ROOT/deploy/turnos-kiosk.service" >"$USER_UNITS/turnos-kiosk.service"
  sed "s|__APP_DIR__|${APP_DIR}|g" \
    "$REPO_ROOT/deploy/turnos-kiosk-watchdog.service" >"$USER_UNITS/turnos-kiosk-watchdog.service"
  install -o "$APP_USER" -g "$APP_USER" -m 0644 \
    "$REPO_ROOT/deploy/turnos-kiosk-watchdog.timer" "$USER_UNITS/turnos-kiosk-watchdog.timer"
  chown -R "$APP_USER":"$APP_USER" "/home/${APP_USER}/.config/systemd"
  # El autostart viejo duplicaría Chromium: manda el servicio de usuario
  rm -f "/home/${APP_USER}/.config/autostart/turnero-kiosk.desktop"
  loginctl enable-linger "$APP_USER" || true
  runuser -u "$APP_USER" -- env XDG_RUNTIME_DIR="/run/user/$(id -u "$APP_USER")" \
    systemctl --user daemon-reload || true
  runuser -u "$APP_USER" -- env XDG_RUNTIME_DIR="/run/user/$(id -u "$APP_USER")" \
    systemctl --user enable --now turnos-kiosk.service turnos-kiosk-watchdog.timer || true
else
  echo "AVISO: no se encontro Chromium; kiosco no instalado (instalar chromium-browser)" >&2
fi

systemctl --no-pager --full status turnos.service || true
systemctl --no-pager list-timers turnos-healthcheck.timer || true

echo
echo "OK. Log: journalctl -u turnos -f"
echo "Healthcheck: systemctl status turnos-healthcheck.timer"
echo "Kiosco:      systemctl --user status turnos-kiosk.service (como usuario del lab)"
echo "Sticks sala: systemctl list-timers turnos-sticks-watchdog.timer"
