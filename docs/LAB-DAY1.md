# Día 1 en el laboratorio — checklist P156

Llevar este papel/celular. Objetivo: enchufar, red, turnero, ticket, llamadores y sala en la LAN del lab.

**Usuario Ubuntu:** `laboratorio-bioqu-mico-central`  
**Pass:** `laboratorio` (cambiar cuando puedas)  
**App:** `~/apps/turnos` · **Servicio:** `turnos` · **Puerto:** `8787`  
**Impresora:** ICOD T58K2 → `/dev/lp0`

---

## A. Antes de salir de casa (5 min)

- [ ] Confirmar que en casa anda: turnero, imprime, llamador, sala.
- [ ] `cd ~/apps/turnos && git pull && npm run build && sudo systemctl restart turnos`
- [ ] Anotar MAC Ethernet del POS (para reserva DHCP en el router del lab):
  ```bash
  ip link show | grep -A1 'state UP'
  # o: cat /sys/class/net/en*/address
  ```
  MAC: ________________
- [ ] Llevar: P156, cable de red, cable corriente, papel térmico, este checklist.
- [ ] Sticks TV / TVs pueden ir otro día; hoy priorizar POS + 1 celular en wifi lab.

---

## B. Enchufar en el lab (orden)

1. [ ] Cable **Ethernet** al switch/router del lab (**no wifi** en el POS).
2. [ ] Corriente → encender P156.
3. [ ] Esperar boot (~40 s) hasta Chromium kiosk = turnero.
4. [ ] Si no abre turnero solo: login Ubuntu → abrir  
    `http://127.0.0.1:8787/turnero/`

---

## C. Red — lo más importante

```bash
hostname -I
ip -br a
ping -c 2 192.168.1.1   # o gateway del lab; ajustar
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:8787/api/health
```

- [ ] Tiene IP de la LAN del lab: `________________` (anotar)
- [ ] Health responde `200` / `{"ok":true}`
- [ ] Pedir al lab **reserva DHCP** de esa IP (o IP fija) con la MAC de arriba  
  Nombre sugerido: `turnos-lbc` / `pos-recepcion`

Si no hay IP: cable, puerto del switch, LED de red. Sin LAN no hay llamador ni sala.

---

## D. Servicio e impresora

```bash
systemctl status turnos --no-pager
journalctl -u turnos -n 40 --no-pager
# debe verse printer=usb (no mock)
ls -l /dev/lp0
```

- [ ] `turnos` = **active (running)**
- [ ] Log: `printer=usb`
- [ ] `/dev/lp0` existe

Si dice `mock`:

```bash
cd ~/apps/turnos
grep -E 'PRINTER' .env
# debe: PRINTER_MODE=usb
#       PRINTER_DEVICE=/dev/lp0
sudo systemctl restart turnos
```

**Prueba ticket:** en turnero tocar un trámite (ej. A) → debe salir papel. Rasgar a mano (sin corte).

---

## E. Prueba desde un celular (wifi del lab)

Misma red que el POS (no 4G). Reemplazar `IP`:

| Pantalla | URL |
|----------|-----|
| Turnero (solo local) | `http://127.0.0.1:8787/turnero/` |
| Secretaría 1 | `http://IP:8787/llamador/demo-sec-1/` |
| Extracción (elige box) | `http://IP:8787/llamador/demo-ext/` |
| Sala sec | `http://IP:8787/sala/secretaria/` |
| Sala ext | `http://IP:8787/sala/extraccion/` |
| Admin | `http://IP:8787/admin/` PIN demo `123456` |

Flujo mínimo:

1. [ ] Turnero: sacar A → ticket.
2. [ ] Celu sec: Llamar siguiente → ver número.
3. [ ] Apellido + Enviar a extracción.
4. [ ] Celu ext (`demo-ext`): elegir Extracción N → Llamar → sala muestra ese box.
5. [ ] En sala (notebook/TV): “Tocá para activar el sonido” → al llamar se oye **ding**.

Android: ⋮ → **Agregar a pantalla principal** (no “Instalar app”).

---

## F. Energía / kiosk (si algo se apaga solo)

```bash
gsettings get org.gnome.desktop.session idle-delay
# ideal 0
# si no:
gsettings set org.gnome.desktop.session idle-delay 0
gsettings set org.gnome.settings-daemon.plugins.power sleep-inactive-ac-type 'nothing'
```

- [ ] Pantalla no se suspende en horario laboral.
- [ ] Al reiniciar vuelve el kiosk al turnero.

---

## G. Seguridad rápida (mismo día o al día siguiente)

- [ ] Cambiar PIN admin (dejar de usar `123456`).
- [ ] Anotar IP fija + MAC en un papel en recepción.
- [ ] No hace falta internet para operar; internet solo para `git pull` / updates.

---

## H. Si algo falla

| Síntoma | Acción |
|---------|--------|
| Sin turnero al boot | `systemctl status turnos` · abrir Chromium a localhost |
| No imprime | `.env` usb + `/dev/lp0` · `restart turnos` · papel |
| Celu no conecta | Misma wifi · IP · apagar datos móviles |
| Sala sin sonido | Tocar “activar sonido” · volumen TV |
| Código viejo | `cd ~/apps/turnos && git pull && npm run build && sudo systemctl restart turnos` |

Soporte Bertium: llevar foto de `hostname -I` + salida de `systemctl status turnos`.

---

## URLs para pegar en el lab (completar IP)

```
IP = _______________

Turnero local:     http://127.0.0.1:8787/turnero/
Sec 1:             http://IP:8787/llamador/demo-sec-1/
Ext área:          http://IP:8787/llamador/demo-ext/
Sala secretaría:   http://IP:8787/sala/secretaria/
Sala extracción:   http://IP:8787/sala/extraccion/
Admin:             http://IP:8787/admin/
```
