# HARDWARE-CHECK — VYSE P156 (antes de instalar nada)

**Objetivo:** con un **pendrive Ubuntu live** (sin instalar en el disco), validar que el all-in-one sirve para el turnero.  
**Plazo:** 30 días de devolución gratis — si algo crítico falla acá, se **devuelve** el equipo.

**No hacer todavía:** instalar Ubuntu/Debian definitivo, borrar Windows, desplegar la app Node.

---

## 0. Preparar el live USB

1. Descargar Ubuntu LTS desktop ISO (propuesta: 24.04) en otra PC.
2. Grabar pendrive con balenaEtcher / `dd` / Startup Disk Creator.
3. En el P156: entrar al firmware/boot menu (suele ser F7 / F10 / Esc / Del — anotar cuál funciona).
4. Boot desde USB → “Try Ubuntu” (probar sin instalar).
5. Conectar **cable de red** al router (no wifi para esta máquina).

Anotar en la bitácora al pie: fecha, quién, versión ISO.

---

## 1. Identidad de máquina

En una terminal del live:

```bash
hostnamectl
lscpu | head -n 40
free -h
lsblk
```

**Esperado:** CPU Sandy Bridge / i5 2ª gen; ~8 GB RAM; SSD ~256 GB visible.

□ OK □ Falla — detalle: ___________

---

## 2. Red por cable

```bash
ip -br link
ip -br addr
# si hay DHCP:
ping -c 3 1.1.1.1 || ping -c 3 192.168.1.1
```

**Esperado:** interfaz Ethernet `UP`, IPv4 por DHCP. Anotar MAC para reserva DHCP fija después.

MAC Ethernet: ________________  
IP temporal: ________________

□ OK □ Falla — detalle: ___________

---

## 3. Táctil

1. Abrir Settings → Displays / Wacom / probar el escritorio: tocar, arrastrar ventana, teclado en pantalla si hace falta.
2. Identificar dispositivo:

```bash
xinput list
# o en Wayland:
libinput list-devices
cat /proc/bus/input/devices | less
```

Anotar nombre del touchscreen y event node (`/dev/input/eventN`).

**Esperado:** multitouch usable; un toque = click; sin drift grave.

Dispositivo: ________________  
`/dev/input/...`: ________________

□ OK □ Falla — detalle: ___________

---

## 4. Impresora térmica integrada (USB, ESC/POS 58 mm)

### 4.1 Ver el dispositivo

```bash
lsusb
lsusb -t
ls -l /dev/usb/lp* /dev/usb/lp0 2>/dev/null
dmesg | tail -n 80
```

Anotar línea `lsusb` de la impresora:

`Bus … ID Vendor:Product …` → **________:________**

Si aparece `/dev/usb/lp0` (o `lp1`): anotar path exacto.

Path: ________________

□ Dispositivo visto □ No aparece — **candidato a devolución** si no hay forma USB/libusb.

### 4.2 Permisos en live (temporal)

```bash
sudo chmod a+rw /dev/usb/lp0   # ajustar path
# o: sudo usermod -aG lp $USER  y re-login (en live a veces basta chmod)
```

### 4.3 Ticket de prueba ESC/POS crudo

Guardar y ejecutar (ajusta `DEV`):

```bash
DEV=/dev/usb/lp0

python3 - <<'PY'
import sys
dev = open(sys.argv[1], "wb", buffering=0)
# Init
dev.write(b"\x1b\x40")
# Texto
dev.write(b"TEST TURNOS LBC\n")
dev.write(b"ESC/POS 58mm OK\n")
# GS ! 0x11 — doble alto + doble ancho
dev.write(b"\x1d\x21\x11")
dev.write(b"E-001\n")
dev.write(b"\x1d\x21\x00")  # normal
dev.write(b"\n\n\n")
# Corte parcial/full (probar ambos si uno no corta)
dev.write(b"\x1d\x56\x00")  # full cut
dev.flush()
dev.close()
print("escrito OK")
PY
"$DEV"
```

**Esperado:** imprime texto + `E-001` grande y **corta papel**.

□ Imprime □ Corta □ Falla impresión □ Falla corte

Si `/dev/usb/lp0` no existe pero `lsusb` sí ve la impresora: probar con herramienta libusb / `pyusb` bulk out al endpoint OUT (anotar endpoint). Si tampoco: **plan B** = impresora Ethernet ESC/POS :9100 (`EscPosNetwork`); documentar y seguir solo si el negocio acepta hardware extra.

### 4.4 Plan B rápido (solo si USB falla y hay impresora de red a mano)

```bash
printf '\x1b\x40TEST NET\n\n\n\x1d\x56\x00' | nc -w 2 IP_IMPRESORA 9100
```

□ Network print OK □ N/A

---

## 5. Gráficos / kiosco liviano (smoke)

```bash
# Chromium del live si está; si no, Firefox
chromium --version || google-chrome --version || firefox --version
glxinfo -B 2>/dev/null | head -n 20 || echo "sin glxinfo"
```

Abrir una página simple a pantalla completa. **Esperado:** usable; no se exige WebGL moderno (la app **no** usará WebGL).

□ OK □ Falla grave de display — detalle: ___________

---

## 6. Criterio de decisión (30 días)

| Resultado | Acción |
|-----------|--------|
| Red cable + táctil + impresora USB imprime y corta | **Seguir** → instalar Ubuntu/Debian, etapa 1 software |
| Impresora no visible / no imprime / no corta, y no hay plan B aceptado | **Devolver** equipo |
| Táctil inutilizable | **Devolver** |
| Solo falla corte pero imprime | Evaluar comandos de corte alternativos; si ninguno corta → devolver o plan B |
| Solo USB falla pero Network :9100 OK y se compra Xprinter | Seguir con `EscPosNetwork` y columnas 48; documentar en SPEC/DEPLOY |

---

## 7. Bitácora de esta corrida

| Campo | Valor |
|-------|-------|
| Fecha | |
| Operador | |
| ISO live | |
| Vendor:Product impresora | |
| Path `/dev/usb/lp*` | |
| Corte OK | sí / no |
| Táctil event | |
| MAC Ethernet | |
| Decisión | seguir / devolver / seguir con plan B |

---

## 8. Después del check (solo si “seguir”)

1. Instalar Ubuntu 24.04 LTS o Debian estable **en el SSD** (reemplaza Windows).
2. Reserva DHCP por MAC; cable siempre.
3. Usuario autologin + más tarde kiosco (etapa 8 / `DEPLOY.md`).
4. Recién ahí: código de producto etapa 1.

**Este archivo no se implementa en software:** es procedimiento humano + evidencia.
