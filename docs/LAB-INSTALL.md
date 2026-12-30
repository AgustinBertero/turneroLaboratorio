# LAB-INSTALL — Instalación en el laboratorio (checklist final)

Objetivo: llegar, enchufar, cargar **solo las IPs** y que todo funcione.
Sistema: POS VYSE P156 (fuente de verdad, offline-first) + llamadores LAN + 2 TV con sticks Onn (Fully Kiosk).

## Variables a completar en sitio

| Pieza | IP banco (referencia) | En el lab |
|-------|----------------------|-----------|
| POS (all-in-one) | DHCP del router, MAC `00:0e:c4:f6:ac:f8` | IP fija por reserva DHCP → `IP-POS` |
| Stick SALA (Onn) | `192.168.1.79:5555`, nombre `Turnos Sala` | IP fija por reserva DHCP (leer MAC en el stick) → `IP-SALA` |
| Stick EXTRACCIÓN (Onn) | `192.168.1.80:5555`, MAC `88:42:d0:f1:bd:d4`, nombre `Turnos Extraccion` | IP fija por reserva DHCP → `IP-EXT` |

URLs finales de los sticks (Start URL de Fully):
- SALA: `http://IP-POS:8787/sala/`
- EXTRACCIÓN: `http://IP-POS:8787/sala/extraccion/`

## Fase 1 — POS (all-in-one)

```bash
cd ~/apps/turnos
git pull
npm install
npm run build
sudo bash deploy/install-pos.sh
```

Eso deja: servicio `turnos` (systemd, arranca solo), impresora `/dev/lp0` (grupo `lp` + udev), healthcheck del servidor (60 s), kiosco Chromium como servicio de usuario + watchdog por heartbeat, y watchdog de sticks por ADB (timer 60 s).

- Si hay un `npm start` manual abierto en otra terminal: `Ctrl+C` (el servicio usa el puerto 8787).
- Si `ufw` está activo: `sudo ufw allow 8787/tcp`.
- Reserva DHCP del POS por su MAC y anotar `IP-POS`.
- Sin suspensión ni apagado de pantalla (ya configurado en banco):
  ```bash
  gsettings set org.gnome.settings-daemon.plugins.power sleep-inactive-ac-type 'nothing'
  gsettings set org.gnome.desktop.session idle-delay 0
  sudo systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target
  ```

## Fase 2 — Sticks (solo cambia la IP del POS en la URL)

Los sticks ya vienen configurados de banco; solo hay que repuntar la Start URL si `IP-POS` difiere de la de banco (`192.168.1.43`):

1. Fully abierto → back largo (menú) → **Settings → Web Content Settings → Start URL** → borrar y escribir la URL final del stick (`/sala/` o `/sala/extraccion/`) → aceptar.
2. Verificar que la sala carga y tocar **“Tocá para activar el sonido”** una vez.
3. Etiqueta física en cada cajita: **SALA** / **EXTRACCIÓN**.

Si un stick llegara de fábrica: ver `docs/STICK-ONN.md` (depuración de red, Play cuenta del lab, Fully, nombre, limpieza — todo con `deploy/stick-sala-setup.sh` + `deploy/stick-verify.sh`).

## Fase 3 — Watchdog de sticks en el POS

```bash
sudo nano /etc/turnos-sticks.conf
# STICKS="IP-SALA:5555 IP-EXT:5555"
sudo systemctl restart turnos-sticks-watchdog.timer
systemctl list-timers | grep turnos
```

Requiere `adb` en el POS: si falta, `sudo apt install android-tools`.

## Fase 4 — Verificación en sitio (checklist)

```bash
curl -s http://127.0.0.1:8787/api/health
# {"ok":true,...} y tras 30 s de kiosco: "turneroSeenAgoMs": <número chico>
systemctl status turnos turnos-healthcheck.timer turnos-sticks-watchdog.timer --no-pager
systemctl --user status turnos-kiosk.service --no-pager
```

- [ ] Turnero: al encender abre solo en pantalla completa; emitir un ticket **imprime** (rasgar de costado; la pantalla avisa).
- [ ] Admin (`http://IP-POS:8787/admin/`, PIN demo `123456`): **cambiar el PIN** en Configuración → Seguridad; en Impresora tocar **Imprimir prueba** y confirmar estado OK.
- [ ] Llamadores por celular en la WiFi del lab (debe ver la LAN del POS, no la WiFi de invitados aislada): secretaría `http://IP-POS:8787/llamador/demo-sec-1/`, extracción `http://IP-POS:8787/llamador/demo-ext/`.
- [ ] TV SALA: muestra llamados de secretaría (y todo); TV EXTRACCIÓN: solo extracción. Probar flujo completo: sacar turno → llamar en secretaría → apellido → enviar a extracción → llamar el box → la TV de extracción lo anuncia (chime + número).
- [ ] **Reinicios**: reiniciar POS (vuelve solo: servicio + kiosco) y reiniciar cada stick (vuelve solo a su sala en ≤60 s vía watchdog).
- [ ] Cambiar la contraseña de Linux del POS (hoy `laboratorio`, débil para red del lab).

## Operación diaria
- Días de lab: dejar el POS **prendido** (turnero siempre visible, sin suspensión). Reinicio ~40–60 s solo si se cuelga algo.
- Fin de semana/feriado: `sudo poweroff` ordenado (nunca desenchufar).
- Actualizar: `cd ~/apps/turnos && git pull && npm install && npm run build && sudo systemctl restart turnos` fuera de horario pico. El watchdog de sticks no necesita reinicio (lee `/etc/turnos-sticks.conf` en cada pasada vía EnvironmentFile... si cambiás IPs, `systemctl restart turnos-sticks-watchdog.timer`).
- Backups: locales diarios en `data/backups/` + botón en Admin. **Pendiente**: copia cifrada fuera del POS (Drive/nube) — ver `docs/PLAN.md` etapa 7.

## Troubleshooting rápido
| Síntoma | Causa probable | Fix |
|---------|----------------|-----|
| Sala queda en “Loading…” | Firewall del POS cerrado | `sudo ufw allow 8787/tcp` |
| Sala se ve negra | Modo noche del stick ON | `cmd uimode night no` (ya aplicado por setup) |
| Stick no responde / no hace ping | Otra WiFi (invitados/VLAN) o dormido | Misma WiFi que el POS; despertarlo con el control |
| No imprime | Modo/device en Admin mal o sin grupo `lp` | Configuración → Impresora (`usb` + `/dev/lp0`) → Imprimir prueba |
| Kiosco no abre tras reiniciar el POS | Servicio de usuario | `systemctl --user status turnos-kiosk.service`; loguear sesión y reintentar |
| Diálogo de permisos Fully tras reiniciar el stick | Reset de appop del Onn al reiniciar | Normal: el watchdog lo resuelve solo |
| IP del stick cambió | Sin reserva DHCP | Reservar por MAC y actualizar `/etc/turnos-sticks.conf` |
