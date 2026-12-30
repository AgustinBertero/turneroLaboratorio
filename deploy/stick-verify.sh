#!/usr/bin/env bash
# Verifica la config de un stick de sala. Uso:
#   deploy/stick-verify.sh <ip:puerto-adb> <url-sala>
# Exit 0 si todo pasa. No destructivo (solo abre Fully si no esta al frente
# y habilita el permiso overlay, igual que el watchdog).
set -u

TARGET="${1:?Uso: $0 <ip:puerto> <url-sala>}"
SALA_URL="${2:?Falta URL de sala}"
ADB="${ADB:-adb}"
FAIL=0
ok()   { echo "  PASS  $1"; }
bad()  { echo "  FAIL  $1"; FAIL=1; }

"$ADB" connect "$TARGET" >/dev/null 2>&1 || true
echo "== Stick $TARGET =="
[ "$("$ADB" -s "$TARGET" get-state 2>/dev/null)" = "device" ] \
  && ok "ADB conectado" || { bad "ADB conectado"; echo "RESULTADO: FAIL"; exit 1; }

sh() { "$ADB" -s "$TARGET" shell "$@" 2>/dev/null; }

NAME="$(sh settings get global device_name)"
case "$NAME" in *Turnos*) ok "nombre del equipo: $NAME" ;; *) bad "device_name=$NAME" ;; esac

[ "$(sh cmd uimode night)" = "Night mode: no" ] && ok "modo noche off" || bad "modo noche"
[ "$(sh settings get secure screensaver_enabled)" = "0" ] && ok "salvapantallas off" || bad "salvapantallas"
[ "$(sh settings get global stay_on_while_plugged_in)" = "15" ] && ok "pantalla siempre encendida (sistema)" || bad "stay_on_while_plugged_in"
HU="$(sh settings get secure heads_up_notifications_enabled)"
[ "$HU" = "0" ] && ok "notificaciones emergentes off" || bad "heads_up=$HU"

USERAPPS="$(sh pm list packages -3 | sed 's/package://')"
[ "$USERAPPS" = "package:de.ozerov.fully" ] || [ "$USERAPPS" = "de.ozerov.fully" ] \
  && ok "apps de usuario: solo Fully" || bad "apps de usuario: $USERAPPS"

sh cmd appops set de.ozerov.fully SYSTEM_ALERT_WINDOW allow >/dev/null 2>&1 || true
TOP="$(sh dumpsys activity activities | grep -m1 topResumedActivity || true)"
case "$TOP" in
  *de.ozerov.fully*) ok "Fully al frente" ;;
  *)
    sh am start -n de.ozerov.fully/.MainActivity >/dev/null 2>&1 || true
    sleep 6
    sh input tap 960 540 >/dev/null 2>&1 || true
    TOP="$(sh dumpsys activity activities | grep -m1 topResumedActivity || true)"
    case "$TOP" in *de.ozerov.fully*) ok "Fully abierto por verificador" ;; *) bad "Fully no esta al frente: $TOP" ;; esac
    ;;
esac

# La sala responde desde el stick (HTTP real por la red)
HOSTPORT="$(printf '%s' "$SALA_URL" | sed -E 's#^https?://([^/]+).*#\1#')"
HOST="${HOSTPORT%:*}"; PORT="${HOSTPORT##*:}"
[ "$PORT" = "$HOSTPORT" ] && PORT=80
RESP="$(sh "printf 'GET /api/sala/estado HTTP/1.0\r\nHost: x\r\n\r\n' | toybox nc -w 4 $HOST $PORT" | head -1 || true)"
case "$RESP" in *"200"*) ok "sala responde HTTP 200 ($SALA_URL)" ;; *) bad "sala HTTP: '$RESP'" ;; esac

if [ "$FAIL" = "0" ]; then echo "RESULTADO: PASS"; else echo "RESULTADO: FAIL"; fi
exit "$FAIL"
