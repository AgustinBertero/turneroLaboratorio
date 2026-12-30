# Stick Onn de sala — setup y replicación

Probado en banco (dic 2026) con Onn 4K (Google TV, Android 14). El USB-C del Onn es **solo energía**: todo se hace por **ADB de red**.

## Stick 1 — Sala general (ya configurado)
- Nombre: `Turnos Sala` · IP banco: `192.168.1.79:5555`
- URL: `http://<IP-POS>:8787/sala/`

## Stick 2 — Extracción (replicar)
- Nombre: `Turnos Extraccion` · URL: `http://<IP-POS>:8787/sala/extraccion/`

## Procedimiento (una vez por stick, con el control en la TV)
1. **Depuración USB y Depuración de red**: Ajustes → Preferencias del dispositivo → Acerca de → tocar 7× *Compilación*; luego Opciones de desarrollador → ambas ON.
2. **Misma WiFi que el POS** (la que ve la LAN del POS). Anotar su IP.
3. **Play Store con la cuenta del lab**: si pide re-verificar otra cuenta precargada (ej. `onn...@gmail.com`), quitar esa cuenta y dejar solo la del laboratorio.
4. Instalar **Fully Kiosk Browser** desde Play Store.
5. Configuración rápida de Fully: **Start URL** = la del stick → *START USING FULLY*.
6. Ajustes de Fully (back largo → Settings):
   - *Device Management*: **Keep Screen On = ON**, **Launch on Boot = ON** (si pide *Display Over Other Apps*, dar el permiso en Ajustes de Android → Apps → Acceso especial → Mostrar sobre otras apps; el interruptor tiene que quedar en “Permitido” — en este TV a veces hay que enfocarlo con DPAD derecha + centro).
   - *Web Auto Reload*: **Auto Reload after Page Error = 10 s**, **Auto Reload on Network Reconnect = ON**.
7. Etiqueta física en la cajita (“SALA” / “EXTRACCIÓN”) para no confundirlas.

## Configuración por ADB (automática e idempotente)
Desde una PC/POS con `adb` y el stick autorizado en red:

```bash
deploy/stick-sala-setup.sh <ip:puerto> "Turnos Extraccion" "http://<IP-POS>:8787/sala/extraccion/"
deploy/stick-verify.sh       <ip:puerto> "http://<IP-POS>:8787/sala/extraccion/"
```

El script aplica: nombre del equipo, modo noche off, salvapantallas off, pantalla siempre encendida, notificaciones emergentes off, permiso overlay, desinstalación de apps de streaming/ocio (queda solo Fully de usuario) y apertura de Fully.

## Arranque tras reinicio (watchdog del servidor)
Hechos verificados en el Onn:
- El *Launch on Boot* propio de Fully **no dispara** en este Google TV.
- El permiso *Display Over Other Apps* **se resetea al reiniciar**.

Por eso el arranque lo garantiza `deploy/turnos-stick-watchdog.sh` desde el POS (timer cada 60 s, unidades `turnos-sticks-watchdog.*` instaladas por `deploy/install-pos.sh`): si la TV no está en Fully, otorga el permiso por ADB, abre Fully y toca el desbloqueo de sonido.

En el POS:
```bash
# /etc/turnos-sticks.conf  (IP fija por reserva DHCP de cada stick)
STICKS="192.168.1.79:5555 192.168.1.80:5555"
systemctl restart turnos-sticks-watchdog.timer
```

## Verificación final esperada
`stick-verify.sh` en PASS completo: ADB, nombre `Turnos…`, modo noche off, salvapantallas off, pantalla encendida, notificaciones off, solo Fully como app de usuario, Fully al frente y sala HTTP 200 desde el propio stick. Reinicio del stick → vuelve solo a la sala (watchdog).
