# HARDWARE-CHECK — VYSE P156 (antes de instalar nada)

**Objetivo:** con un **pendrive Ubuntu live** (sin instalar en el disco), validar que el all-in-one sirve para el turnero.  
**Plazo:** 30 días de devolución gratis — si algo crítico falla acá, se **devuelve** el equipo.

**No hacer todavía:** instalar Ubuntu/Debian definitivo, borrar Windows, desplegar la app Node.

**ISO preparada:** Ubuntu **26.04.1 LTS Desktop amd64** (pendrive SanDisk ya grabado).  
**TZ lab:** `America/Argentina/Cordoba`.

---

## Checklist rápido (marcar al final)

| # | Ítem | Crítico | Resultado |
|---|------|---------|-----------|
| 1 | Identidad CPU/RAM/SSD | sí | ☑ OK □ Falla |
| 2 | Red cable (DHCP + ping) | sí | ☑ OK □ Falla |
| 3 | Táctil usable | sí | ☑ OK □ Falla |
| 4a | Impresora visible (`/dev/lp0` o USB) | sí | ☑ OK □ Falla |
| 4b | Imprime ESC/POS | sí | ☑ OK □ Falla |
| 4c | Corta papel | sí | □ OK ☑ N/A (sin cuchilla) |
| 5 | Display / Chromium smoke | no | □ OK □ Falla |
| 6 | Audio interno POS | no | ☑ N/A esperado (sin parlantes) |

---

## 0. Preparar el live USB

### 0.1 Material

- Pendrive ≥ 8 GB con Ubuntu **26.04.1 LTS Desktop amd64** (ya grabado si seguiste el flujo de esta sesión).
- Cable Ethernet al router/switch del lab (obligatorio).
- Rollo de papel térmico **58 mm** cargado en la impresora integrada.
- Teclado USB externo (opcional pero útil en live).
- Celular para fotos de evidencia (etiqueta modelo/serie + pantallas).

### 0.2 Grabar (si el stick no está listo)

En otra PC Linux:

```bash
# Identificar el pendrive (OJO: no el disco del host)
lsblk -o NAME,SIZE,MODEL,TRAN,LABEL,MOUNTPOINT

# Ejemplo: ISO → /dev/sdX (reemplazar; NUNCA sda del host)
sudo umount /dev/sdX* 2>/dev/null || true
sudo dd if=~/Descargas/ubuntu-26.04.1-desktop-amd64.iso of=/dev/sdX bs=4M status=progress oflag=sync
sudo sync
```

Verificar label:

```bash
lsblk -f /dev/sdX
# Esperado: iso9660 “Ubuntu 26.04.1 LTS amd64” (+ ESP)
```

### 0.3 Boot en el P156

1. Cable de red enchufado. Impresora con papel. USB live en puerto trasero si hay.
2. Encender P156 → firmware / boot menu (**F7 / F10 / Esc / Del** — anotar cuál funciona).
3. Si no bootea: desactivar **Secure Boot** y/o poner USB primero en boot order; anotar.
4. Elegir **Try Ubuntu** (probar sin instalar). **No** “Install Ubuntu”.
5. Si pide idioma: español OK. Conectar red cable (Settings → Network si hace falta).

Anotar en bitácora (§7): fecha, quién, versión ISO, tecla de boot menu.

Tecla boot menu: ________________  
Secure Boot: □ On □ Off □ N/A

---

## 1. Identidad de máquina

En terminal del live:

```bash
hostnamectl
lscpu | head -n 40
free -h
lsblk -o NAME,SIZE,TYPE,FSTYPE,MOUNTPOINT,MODEL
```

**Esperado:** CPU Sandy Bridge / i5 2ª gen (o equivalente del P156); ~8 GB RAM; SSD ~256 GB visible.

Modelo / etiqueta chasis (foto): ________________  
CPU: ________________  
RAM: ________________  
SSD size: ________________

□ OK □ Falla — detalle: ___________

---

## 2. Red por cable

```bash
ip -br link
ip -br addr
ping -c 3 1.1.1.1 || ping -c 3 192.168.1.1
```

Anotar MAC (para reserva DHCP fija después):

```bash
ip -br link show | grep -iE 'en|eth'
# o:
cat /sys/class/net/*/address
```

**Esperado:** interfaz Ethernet `UP`, IPv4 por DHCP. **No** usar wifi en este POS.

MAC Ethernet: ________________  
IP temporal: ________________  
Gateway: ________________

□ OK □ Falla — detalle: ___________

---

## 3. Táctil

1. Settings → Displays: resolución / orientación OK.
2. Probar: tocar iconos, arrastrar ventana, scroll, teclado en pantalla si hace falta.
3. Identificar dispositivo:

```bash
xinput list 2>/dev/null || true
libinput list-devices 2>/dev/null || true
grep -A5 -i touch /proc/bus/input/devices
```

Anotar nombre del touchscreen y event node (`/dev/input/eventN`).

**Esperado:** multitouch usable; un toque = click; sin drift grave; sin “ghost clicks”.

Dispositivo: ________________  
`/dev/input/...`: ________________

□ OK □ Falla — detalle: ___________

---

## 4. Impresora térmica integrada (ESC/POS 58 mm)

**Hallazgo P156 real (2026-12-08):** no aparece en `lsusb`. Es **paralelo** (`parport` → `/dev/lp0`), modelo **ICOD T58K2.3a**.  
La app escribe bytes al path (`PRINTER_DEVICE=/dev/lp0`); da igual USB o paralelo.

**Antes de probar:** tapa cerrada, papel 58 mm cargado, LED/estado OK.

### 4.1 Ver el dispositivo

```bash
# Primero paralelo (este P156)
dmesg | grep -iE 'parport|lp0|ICOD|print'
ls -l /dev/lp0 /dev/usb/lp* 2>/dev/null

# Solo si no hay /dev/lp0:
lsusb
lsusb -t
sudo modprobe usblp
```

**Esperado en este equipo:** algo como:

```text
parport0: Printer, ICOD T58K2.3a
lp0: using parport0 (interrupt-driven)
```

Path: **`/dev/lp0`** (anotar si otro).  
Si USB: Vendor:Product `________:________` y path `/dev/usb/lpN`.

□ `/dev/lp0` (paralelo) □ `/dev/usb/lp*` □ No aparece — **candidato a devolución**

### 4.2 Permisos en live (temporal)

```bash
sudo chmod a+rw /dev/lp0
# o: sudo chmod a+rw /dev/usb/lp0
# alternativa: grupo lp + re-login
```

### 4.3 Ticket de prueba ESC/POS crudo

```bash
DEV=/dev/lp0   # P156 verificado; si USB: /dev/usb/lp0

python3 - "$DEV" <<'PY'
import sys
path = sys.argv[1]
dev = open(path, "wb", buffering=0)
dev.write(b"\x1b\x40")                 # init
dev.write(b"TEST TURNOS LBC\n")
dev.write(b"ESC/POS 58mm OK\n")
dev.write(b"\x1d\x21\x11")             # doble alto + doble ancho
dev.write(b"E-001\n")
dev.write(b"\x1d\x21\x00")             # normal
dev.write(b"\n\n\n")
dev.write(b"\x1d\x56\x00")             # full cut
dev.flush()
dev.close()
print("escrito OK ->", path)
PY
```

**Esperado:** imprime texto + `E-001` grande y **corta papel**.

□ Imprime □ Corta □ Falla impresión □ Falla corte

**Corrida 2026-12-08:** imprime por `/dev/lp0`. **Sin cuchilla** (comandos cut no-op).  
App: márgenes tear-off (`TICKET_FEED_TOP/BOTTOM`); no enviar cut. ☑ Confirmado operador.

### 4.4 Si imprime pero **no corta**

Probar cortes alternativos (uno por uno):

```bash
DEV=/dev/lp0

printf '\x1d\x56\x01' | sudo tee "$DEV" >/dev/null
printf '\x1d\x56\x42\x00' | sudo tee "$DEV" >/dev/null
printf '\x1b\x69' | sudo tee "$DEV" >/dev/null
printf '\x1b\x6d' | sudo tee "$DEV" >/dev/null
```

Anotar cuál cortó: ________________

Si **ninguno** corta → devolver o plan B (impresora de red).

### 4.5 Si no hay `/dev/lp*` ni `/dev/usb/lp*` pero `lsusb` ve algo raro

Probar claim vía libusb/pyusb (live) con Vendor:Product de `lsusb`. Si tampoco: plan B red.

### 4.6 Plan B rápido (solo si local falla y hay impresora de red a mano)

```bash
printf '\x1b\x40TEST NET\n\n\n\x1d\x56\x00' | nc -w 2 IP_IMPRESORA 9100
```

□ Network print OK □ N/A

---

## 5. Gráficos / kiosco liviano (smoke)

```bash
chromium --version || chromium-browser --version || google-chrome --version || firefox --version
glxinfo -B 2>/dev/null | head -n 20 || echo "sin glxinfo"
```

Abrir página simple a pantalla completa (F11).  
**Esperado:** usable. **No** se exige WebGL moderno (app **no** usa WebGL; iGPU HD 3000).

□ OK □ Falla grave de display — detalle: ___________

---

## 6. Audio del POS (esperado: N/A)

El P156 **no** tiene parlantes útiles para sala. La voz del llamado sale por la **Smart TV + cajita Android** (cliente de red), no por el POS.

□ Confirmado sin audio usable en POS (OK / esperado)  
□ Hay audio usable (anotar cómo): ___________

**No** es criterio de devolución.

---

## 7. Criterio de decisión (30 días)

| Resultado | Acción |
|-----------|--------|
| Red cable + táctil + impresora imprime (corte auto opcional) | **Seguir** → instalar Ubuntu 26.04.1 LTS en SSD |
| Impresora no visible / no imprime, y no hay plan B aceptado | **Devolver** equipo |
| Táctil inutilizable | **Devolver** |
| Imprime pero sin cuchilla (P156 ICOD T58K2) | **Seguir** con márgenes tear-off en ticket; cut N/A |
| Solo path local falla pero Network `:9100` OK y se compra Xprinter | Seguir con `EscPosNetwork` y columnas 48; documentar en SPEC / deploy |
| Solo falla wifi | **Ignorar** — POS va por cable |

### Evidencia para devolución (si aplica)

Fotos/videos:

1. Etiqueta modelo/serie del chasis.  
2. Pantalla `lsusb` / `dmesg` donde no aparece o falla la impresora.  
3. Video corto: intento de impresión + papel sin corte (si aplica).  
4. Bitácora §8 completa.

---

## 8. Bitácora de esta corrida

| Campo | Valor |
|-------|-------|
| Fecha | 2026-12-08 |
| Operador | Agustín Bertero |
| ISO live | Ubuntu 26.04.1 LTS Desktop amd64 |
| Tecla boot menu | (UEFI Generic Flash Disk) |
| Secure Boot | Off (si hizo falta) |
| CPU / RAM / SSD | i5-2520M / ~8 GB / Fordisk 256G |
| Modelo impresora | ICOD T58K2.3a (paralelo) |
| Vendor:Product (si USB) | N/A |
| Path dispositivo | `/dev/lp0` |
| Imprime | sí |
| Corte OK | no — N/A sin cuchilla; tear-off |
| Táctil event | ILITEK-TOUCH `/dev/input/event6` |
| MAC Ethernet | `00:0e:c4:f6:ac:f8` |
| IP temporal | `192.168.1.41/24` |
| Decisión | **seguir** |
| Notas | Board XT-IVB06 EDP; Windows imprimía; cut ESC/POS no-op |

---

## 9. Después del check (solo si “seguir”)

1. Desde el mismo live: **Install Ubuntu** → disco SSD del P156 (borra Windows).  
2. Usuario local + autologin; TZ `America/Argentina/Cordoba`; idioma ES.  
3. Reserva DHCP por MAC en el router; cable siempre; **sin wifi** en el POS.  
4. Instalar Node 22, clonar repo, `PRINTER_MODE=usb` (o network), smoke turnero.  
5. Después: systemd + Chromium kiosk → `/turnero/` (detalle en `docs/DEPLOY.md` cuando exista etapa 8).  
6. Cajita Android / sala: URL fija + autoplay — **fuera** de este check del POS.

**Orden:** check OK → install SO → app → kiosk. Nunca al revés.

**Este archivo no se implementa en software:** es procedimiento humano + evidencia.
