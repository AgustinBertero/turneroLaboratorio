#!/usr/bin/env bash
# Configura un Onn 4K (Google TV) como pantalla dedicada de SALA.
# Uso: deploy/stick-sala-setup.sh <ip:puerto-adb> <nombre> <url-sala>
#   deploy/stick-sala-setup.sh 192.168.1.79:5555 "Turnos Sala" "http://192.168.1.43:8787/sala/"
#   deploy/stick-sala-setup.sh 192.168.1.80:5555 "Turnos Extraccion" "http://IP-POS:8787/sala/extraccion/"
# Idempotente: se puede correr de nuevo sobre un stick ya configurado.
# Requiere en el stick: depuración de red ON + autorización ADB aceptada.
set -u

TARGET="${1:?Uso: $0 <ip:puerto> <nombre> <url-sala>}"
NAME="${2:?Falta nombre (ej. Turnos Sala)}"
SALA_URL="${3:?Falta URL de sala}"
ADB="${ADB:-adb}"

"$ADB" connect "$TARGET" >/dev/null 2>&1 || true
[ "$("$ADB" -s "$TARGET" get-state 2>/dev/null)" = "device" ] || {
  echo "ERROR: sin conexion ADB a $TARGET" >&2
  exit 1
}
run() { "$ADB" -s "$TARGET" shell "$@" >/dev/null 2>&1 || true; }

# --- Sistema: identidad, pantalla siempre encendida, sin notificaciones ---
run settings put global device_name "\"$NAME\""
run cmd uimode night no
run settings put secure ui_night_mode 1
run settings put secure screensaver_enabled 0
run settings put system screensaver_enabled 0
run settings put global stay_on_while_plugged_in 15
run settings put secure heads_up_notifications_enabled 0
run settings put global heads_up_notifications_enabled 0
run cmd appops set de.ozerov.fully SYSTEM_ALERT_WINDOW allow

# --- Limpieza: apps de streaming/ocio fuera (queda solo Fully) ---
for p in com.wbd.stream com.spotify.tv.android com.tubitv \
         ar.com.flow.androidtv com.google.android.youtube.tvunplugged \
         com.disney.disneyplus com.cbs.ca com.instagram.airwave \
         com.hulu.livingroomplus com.amazon.amazonvideo.livingroom; do
  run pm uninstall --user 0 "$p"
done
for p in com.netflix.ninja com.netflix.tokenmanager \
         com.google.android.youtube.tv com.google.android.youtube.tvmusic; do
  run pm disable-user --user 0 "$p"
done

if "$ADB" -s "$TARGET" shell pm list packages de.ozerov.fully 2>/dev/null | grep -q fully; then
  run am start -n de.ozerov.fully/.MainActivity
  sleep 5
  run input tap 960 540
  echo "OK: $NAME configurado. Verificar con deploy/stick-verify.sh $TARGET $SALA_URL"
else
  cat <<EOF
FALTA Fully Kiosk en el stick. Pasos manuales (una vez por stick):
1. Play Store (cuenta del lab) -> instalar Fully Kiosk Browser
2. Abrirlo -> Start URL: $SALA_URL -> START USING FULLY
3. Ajustes (back largo) -> Device Management:
   - Keep Screen On: ON
   - Launch on Boot: ON (si pide Display Over Other Apps, darlo en
     Ajustes del sistema > Apps > Acceso especial > Mostrar sobre otras apps)
4. Web Auto Reload: "Auto Reload after Page Error" = 10,
   "Auto Reload on Network Reconnect" = ON
5. Volver a correr este script + stick-verify.sh
EOF
fi
