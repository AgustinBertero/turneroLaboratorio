#!/usr/bin/env bash
# Watchdog de sticks de sala: si la TV no esta mostrando Fully (sala),
# le da el permiso de overlay (el Onn lo resetea al reiniciar), abre Fully
# y toca el boton de sonido de la pagina. Config: STICKS="ip:puerto ..."
# en el entorno o en /etc/turnos-sticks.conf. Sin sticks, no hace nada.
set -u

ADB_BIN="${ADB:-adb}"
CONF="${STICKS_CONF:-/etc/turnos-sticks.conf}"
[ -f "$CONF" ] && . "$CONF"
[ -z "${STICKS:-}" ] && exit 0

for target in $STICKS; do
  "$ADB_BIN" connect "$target" >/dev/null 2>&1 || true
  state="$("$ADB_BIN" -s "$target" get-state 2>/dev/null || true)"
  [ "$state" = "device" ] || continue
  top="$("$ADB_BIN" -s "$target" shell dumpsys activity activities 2>/dev/null \
    | grep -m1 topResumedActivity || true)"
  case "$top" in
    *de.ozerov.fully*)
      # Ya esta en Fully: reasegurar permiso y tocar el desbloqueo de
      # sonido por si la pagina termino de cargar despues del arranque
      "$ADB_BIN" -s "$target" shell cmd appops set de.ozerov.fully \
        SYSTEM_ALERT_WINDOW allow >/dev/null 2>&1 || true
      "$ADB_BIN" -s "$target" shell input tap 960 540 >/dev/null 2>&1 || true
      continue
      ;;
  esac
  logger -t turnos-stick-watchdog "lanzando Fully en $target (top: $top)" 2>/dev/null || true
  "$ADB_BIN" -s "$target" shell cmd appops set de.ozerov.fully \
    SYSTEM_ALERT_WINDOW allow >/dev/null 2>&1 || true
  "$ADB_BIN" -s "$target" shell am start -n de.ozerov.fully/.MainActivity >/dev/null 2>&1 || true
  sleep 5
  # Gesto para desbloquear el AudioContext (boton "Tocá para activar el sonido")
  "$ADB_BIN" -s "$target" shell input tap 960 540 >/dev/null 2>&1 || true
done
