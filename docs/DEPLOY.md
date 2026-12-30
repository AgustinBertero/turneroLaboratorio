# DEPLOY — P156 / POS + LAN (estado real)

Todo corre en **un solo proceso Node** en el all-in-one VYSE P156. No depende de internet externo: la base SQLite local es la fuente de verdad.

## Hardware real

- **POS:** VYSE P156 (i5-2520M, 8 GB, SSD 256 GB), Ubuntu instalado, usuario `laboratorio-bioqu-mico-central`.
- **Impresora:** ICOD T58K2 integrada — **puerto paralelo** (`parport0`), device **`/dev/lp0`** (no USB). Sin cuchilla automática: el ticket lleva márgenes para rasgar de costado.
- **Red:** cable Ethernet `enp2s0`; reservar IP fija por DHCP (MAC `00:0e:c4:f6:ac:f8` en la bitácora `HARDWARE-CHECK.md`).
- **Sala:** 2 TV/stick Android por WiFi en la misma LAN (que vean la IP del POS). URLs: `/sala/secretaria/` y `/sala/extraccion/`.

## Instalación / actualización

```bash
cd ~/apps/turnos
git pull
npm install
npm run build
```

**Una vez (o si cambió `deploy/`):**

```bash
sudo bash deploy/install-pos.sh
```

Eso instala/actualiza:
- `turnos.service` (systemd, `Restart=always`, `StartLimitBurst=5/120s`), con `PRINTER_MODE=usb`, `PRINTER_DEVICE=/dev/lp0`, `GIT_COMMIT` del repo.
- regla udev `99-turnos-lp.rules` + grupo `lp`.
- `turnos-healthcheck.timer` (cada 60 s): si `/api/health` falla, reinicia `turnos` y loguea en syslog; avisa si acumula ≥ 3 reinicios.

**Actualizar solo la app:**

```bash
cd ~/apps/turnos && git pull && npm install && npm run build && sudo systemctl restart turnos
```

Verificar:

```bash
systemctl status turnos --no-pager
journalctl -u turnos -n 30 --no-pager     # debe decir printer=usb (config inicial)
curl -s http://127.0.0.1:8787/api/health  # {"ok":true,"version":"...","commit":"..."}
systemctl list-timers turnos-healthcheck.timer
```

## Admin (`/admin/`, PIN 6 dígitos)

- **Dashboard:** KPIs, por fila, por box, picos por hora (apilados), comparativa Secretaría/Extracción, histórico 7/30 días, rango Desde/Hasta, export CSV, auto-refresh 10 s.
- **Turnos:** filtro por rango Desde/Hasta, estado, fila y búsqueda; **Reimprimir** ticket por turno; export CSV; despacho de cola de extracción.
- **Filas:** CRUD completo (crear, renombrar, preferencial, orden, activar/desactivar). `X` (extracción) es interna y está protegida.
- **Boxes:** separados Secretaría / Extracción; crear, editar nombre/filas, activar/desactivar, **regenerar token** (invalida la URL vieja), URL del llamador.
- **Configuración:** leyenda, ancho 32/48, colores de marca, **mensaje/aviso para la pantalla de sala**, **config de impresora** (modo `mock`/`usb`/`network`, device o host/puerto), **Imprimir prueba** + estado de última impresión, **vista previa del ticket** y cambio de PIN.
- **Auditoría:** eventos de PIN, config de impresora, reimpresiones, rotación de tokens y backups en `GET /api/admin/auditoria`. PIN con lockout (5 fallos → 60 s).
- **Respaldos:** backup SQLite local (`data/backups`, retención 14) + botón crear ahora. Subida cifrada a nube: pendiente.

`PRINTER_MODE/PRINTER_DEVICE/...` en systemd solo son **defaults para DB nueva**; la configuración activa vive en la tabla `config` y se maneja desde el admin.

## Kiosco del turnero (P156)

El kiosco corre como **servicio de usuario** (`turnos-kiosk.service`, instalado por `install-pos.sh`): Chromium a `http://127.0.0.1:8787/turnero/` con `Restart=always`. El viejo autostart `~/.config/autostart/turnero-kiosk.desktop` se elimina al instalar para no duplicar Chromium.

**Watchdog:** el turnero envía heartbeat cada 20 s (`POST /api/turnero/heartbeat`, visible como `turneroSeenAgoMs` en `/api/health`). `turnos-kiosk-watchdog.timer` (usuario, cada 60 s) reinicia el kiosco si el heartbeat está vencido (>120 s) con el servidor arriba.

1. Autologin en GDM para el usuario del lab.
2. Sin suspensión ni apagado de pantalla:
   ```bash
   gsettings set org.gnome.settings-daemon.plugins.power sleep-inactive-ac-type 'nothing'
   gsettings set org.gnome.desktop.session idle-delay 0
   sudo systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target
   ```
4. Pantalla táctil ILITEK (`event6`) ya validada.

## Sala y llamadores (LAN)

- **Misma red que el POS** (wifi staff/interna que rutee a la IP del POS; no wifi de invitados aislada). Sin internet WAN funciona igual.
- Secretaría: `/llamador/demo-sec-1/` … `/llamador/demo-sec-4/` o URL por box desde admin.
- Extracción (área única): `/llamador/demo-ext/` — se elige Extracción 1/2/3 y se llama.
- Sala secretaría: `http://IP-POS:8787/sala/secretaria/`; sala extracción: `http://IP-POS:8787/sala/extraccion/`; todo: `/sala/`.
- Sala: chime (`/voz/chime.wav`, sin voz hablada) + reloj + aviso configurable desde admin. Requiere un toque en “Tocá para activar el sonido” tras reiniciar el navegador.
- Stick Android: app kiosk (Fully Kiosk / similar) con la URL fija, autostart, keep screen on; fuente USB a pared.

## Sticks Android de sala (Onn 4K + Fully Kiosk)

Probado en banco con Onn 4K (Google TV, Android 14). El USB-C del Onn es **solo energía**: la configuración se hace por **ADB de red**.

### Setup en el stick (una vez, con el control)
1. **Depuración USB** y **Depuración de red**: Ajustes → Preferencias del dispositivo → Acerca de → tocar 7 veces *Compilación*; luego Opciones de desarrollador → ambas ON.
2. Misma WiFi que el POS; anotar su IP.
3. Instalar **Fully Kiosk Browser** desde Play Store (cuenta del lab; si pide re-verificar otra cuenta, quitarla y dejar solo la del lab).
4. Configuración rápida de Fully: **Start URL** = `http://IP-POS:8787/sala/` (o `/sala/secretaria/` / `/sala/extraccion/` según la TV).
5. Nombre del dispositivo (para identificarlo en la red): `settings put global device_name "Turnos Sala"` por ADB, o desde el menú del TV.
6. Modo noche **desactivado** (si no, Fully/WebView oscurece la sala): `cmd uimode night no`.

### Arranque automático real (watchdog desde el POS)
El “Launch on Boot” de Fully **no dispara** en este Google TV, y el permiso *Display over other apps* se resetea al reiniciar. Por eso el arranque lo garantiza el watchdog del servidor:

- `deploy/turnos-stick-watchdog.sh` + `turnos-sticks-watchdog.timer` (cada 60 s): si la TV no está mostrando Fully, otorga el permiso por ADB (`cmd appops set`), abre Fully y toca el botón de sonido.
- Configurar en el POS: `/etc/turnos-sticks.conf` con `STICKS="IP:Puerto ..."` (ADB de red, puerto 5555 en el Onn) e IP **fija por reserva DHCP** de cada stick. Requiere `adb` en el POS (`sudo apt install android-tools`).
- Verificado en banco: reinicio del Onn → watchdog → sala visible sin tocar el control.

Runbook completo de sticks: `docs/STICK-ONN.md` (setup, scripts `deploy/stick-sala-setup.sh` + `deploy/stick-verify.sh`, watchdog).

Checklist completo de instalación en el laboratorio (IPs, orden de pasos, verificación y operación diaria): `docs/LAB-INSTALL.md`.

## Respaldos y datos

- SQLite en `data/turnos.sqlite` (WAL), backups locales en `data/backups/` cada 24 h + bajo demanda desde admin.
- Números reinician a las 00:00 (hora Córdoba) por fila/letra.
- Backup fuera del POS (Drive/nube) y outbox/sync: pendiente (spec E7).
