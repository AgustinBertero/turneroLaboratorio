# SPEC — Sistema de gestión de turnos (laboratorio bioquímico)

**Estado:** aprobada v2 (2026-12-02). Gate siguiente: `HARDWARE-CHECK` en P156 real; después etapa 1.  
**Supersede:** spec v1 (mini PC N100 + 2 salidas HDMI + impresora Ethernet 80 mm).

**Cliente / marca UI:** Laboratorio Bioquímico Central (LBC), Santiago del Estero.  
**Producto:** turnero + llamador + pantalla de sala + panel admin + sync/backup.  
**Versión de alcance:** v1.

---

## 1. Principio rector

El **all-in-one VYSE P156 en recepción** es la **única fuente de verdad**. Todo turno, llamado, estado y configuración nace y se resuelve ahí.

La nube es **réplica de solo lectura** (más receptor de backups). Nunca origina turnos ni llamados.

Sin internet no es modo degradado: es el modo normal. Si se corta el enlace un martes a la mañana con la sala llena, el laboratorio no se entera.

Desde el primer commit de producto:

- Un solo proceso Node en el all-in-one.
- SQLite local en **WAL**.
- Frontends buildeados y servidos como estáticos (cero CDN; fuentes locales).
- Impresión ESC/POS detrás de interfaz (`EscPosUsb` | `EscPosNetwork`).
- Audio de sala en el **cliente Android de la TV** (el POS no tiene parlantes).
- Pantalla de sala = **cliente de red**, no segunda ventana local.
- Outbox local que empuja a la nube cuando hay enlace.

---

## 2. Hardware (comprado — limitaciones exactas)

### 2.1 Terminal — VYSE All-in-One POS, modelo P156

| Hecho | Implicación |
|-------|-------------|
| Intel Core i5 2ª gen (Sandy Bridge, 2011), iGPU HD Graphics 3000 | Sin aceleración gráfica moderna → UI liviana (ver §8) |
| 8 GB RAM, no expandible; SSD 256 GB | Un proceso Node; sin stacks pesados |
| Pantalla 15,6" capacitiva multitouch 1920×1080 | Turnero a pantalla completa |
| Viene con Windows 11 (bypass, sin TPM 2.0) | **No se queda Windows.** Ubuntu LTS o Debian estable. Windows Update a las 10 hs no puede tumbar el turnero |
| Impresora térmica **integrada 58 mm**, USB interno, ESC/POS | Driver lógico propio; ancho default **32 columnas** |
| **Sin parlantes** | La voz **no** sale del all-in-one |
| Cable de red al router; IP fija por reserva DHCP | **No wifi** en esta máquina |

### 2.2 Pantalla de sala — Smart TV 43" + cajita Android TV

| Hecho | Implicación |
|-------|-------------|
| TV lejos del tótem (>15 m); **no se puede pasar cable** | **No** hay segunda salida de video local |
| Cajita Android → HDMI a la TV; wifi a la LAN | Cliente kiosco que abre la URL del all-in-one |
| Voz por parlantes de la TV | Reproduce el **cliente** sala (Web Audio), no el servidor |

### 2.3 Llamadores

- Celulares, notebooks y PCs ya existentes en la LAN; solo navegador.
- Secretaría: PCs. Boxes de extracción: **celulares** (mobile first).
- v2: botoneras ESP32 — no implementar; endpoint HTTP listo y testeado.

### 2.4 Etapa 0 obligatoria

Antes de instalar SO definitivo ni código de producto: validar hardware con live USB. Procedimiento en `docs/HARDWARE-CHECK.md`. El equipo tiene **30 días de devolución**: ese check decide si se devuelve o se sigue.

---

## 3. Objetivos de v1

1. Paciente saca turno en el all-in-one y recibe ticket 58 mm.
2. Box llama siguiente / rellama / atendido / ausente / deriva (mobile first).
3. Sala (Android) muestra y anuncia por voz; reconecta y re-sincroniza sola.
4. Admin configura filas, boxes, marca, leyenda, prioridad, ancho impresión 32/48, stats.
5. Outbox + backup nocturno cifrado; nube solo lee.

---

## 4. Fuera de alcance (v1)

No construir: publicidad/noticias en sala, WhatsApp, multi-sede operativa, app nativa, QR/DNI, turnos online, botonera física ESP32.

Modelo de datos: no cerrar puerta a `sede_id` ni slots de publicidad futuros (nullable / sin UI).

---

## 5. Stack (fijo salvo objeción aprobada)

| Capa | Tecnología |
|------|------------|
| Runtime | Node 22 + TypeScript — **un solo proceso** |
| HTTP | Fastify |
| Tiempo real LAN | `ws` |
| Persistencia | `better-sqlite3` en **modo WAL** |
| UI | Vite + React + TS — **4 entrypoints** (turnero, llamador, sala, admin) |
| Impresión | ESC/POS a mano; interfaz `EscPosPrinter` + `EscPosUsb` + `EscPosNetwork` |
| Tests | Vitest + Playwright |
| Prod | Sin Docker, sin orquestador, sin broker |

Auth admin: **PIN 6 dígitos** (hasheado).  
Timezone default: `America/Argentina/Cordoba`.  
Nube: paquete opcional en monorepo; lab no depende de que esté deployada.

---

## 6. Arquitectura

```
[All-in-one P156 localhost]
  Turnero (Chromium kiosk) ──HTTP──┐
  Impresora USB 58 mm ◄── EscPosUsb ┤
                                    ├── Fastify+ws + SQLite WAL
[Celulares/PCs LAN] Llamador ──HTTP/WS──┤
[Android TV box] Sala ──HTTP/WS/audio───┤
[Admin LAN/WAN] ──HTTP──────────────────┘
                         │
                         └── outbox → nube (cuando hay enlace)

EscPosNetwork (TCP :9100) = plan B si USB integrado falla en Linux
  (ej. Xprinter 80 mm Ethernet; columnas 48).
```

### 6.1 Quién imprime

**Solo el turnero** (proceso servidor en el all-in-one) imprime. Llamador/sala/admin no tocan la impresora.

### 6.2 Día operativo

Fecha local; timezone configurable (default Córdoba). Reset de contadores a las **00:00** local. Clock inyectable en tests.

---

## 7. Dominio

### 7.1 Filas (configurables)

Semilla (no hardcodeada en lógica):

| Letra | Nombre | Preferencial |
|-------|--------|--------------|
| E | Extracción | no |
| R | Entrega de resultados | no |
| P | Atención preferencial | sí |
| C | Consultas y presupuestos | no |

CRUD sin tocar código: agregar, renombrar, desactivar.

### 7.2 Numeración

`{LETRA}-{NNN}` → `E-001`. Contador por fila y por día. Reset 00:00. **No saltear** números. Asignación atómica (transacción SQLite).

### 7.3 Boxes

Ilimitados; nombre libre; N:M con filas; token opaco en URL/header.

### 7.4 Estados

```
esperando → llamado → atendido | ausente
          → derivado (mismo numero_publico; pasa a fila destino)
```

Volver a llamar: reemite anuncio; no cambia número.

### 7.5 Prioridad (configurable, testeada)

Default `preferencial_primero`: si hay esperando en fila `preferencial=true` atendida por el box, sale el más antiguo de esas; si no, FIFO del resto. Extensible a `fifo_puro`.

### 7.6 Concurrencia

Dos “llamar siguiente” no entregan el mismo turno. `BEGIN IMMEDIATE` (o equivalente) al reclamar. Test obligatorio aunque el driver sea síncrono.

---

## 8. Restricción UI por iGPU (HD 3000)

En **turnero** y **pantalla de sala**:

- NADA de animaciones pesadas, blur, sombras compuestas, transiciones de layout, WebGL.
- Colores planos, bordes 1px, tipografía grande.
- Turnero: botones enormes, alto contraste, un toque = un ticket; sin menús anidados ni gestos.

Brand LBC default: verde `#008838`, gris `#989898`, blanco, negro (`docs/BRAND.md`). Configurable en admin.

---

## 9. Impresión ESC/POS

### 9.1 58 mm = 32 columnas

- Fuente A ESC/POS en 58 mm: **32 caracteres/línea** (no 48).
- Número con **doble alto + doble ancho** (`GS ! n`) → **16** caracteres útiles en esa línea.
- Ticket: número grande, nombre de fila, fecha/hora, cuántos adelante, leyenda configurable (**máx 120** chars, wrap a ancho de columnas).

### 9.2 Interfaz dual (día uno)

```ts
interface EscPosPrinter {
  print(bytes: Uint8Array): Promise<void>;
}
// EscPosUsb  — /dev/usb/lp0 o libusb (integrada)
// EscPosNetwork — TCP host:9100 (plan B)
```

Ancho de columnas **configurable: 32 | 48** (admin). Snapshots de test para ambos.

Timeout/falla: turno **igual se emite**, `impreso=false`, aviso discreto en turnero.

---

## 10. Las cinco piezas

### 10.1 Turnero (`/turnero`) — localhost en el all-in-one

- Toca trámite → emite → imprime → muestra número **3 s**.
- Ajustes con PIN.
- Único cliente que dispara impresión (vía API local del mismo host).

### 10.2 Llamador (`/llamador/:boxToken`) — **mobile first**

Caso principal: personal en box de extracción con **celular en la mano**.

- Conteos; llamar siguiente; rellamar; atendido; ausente; derivar (conserva número); resumen del día.
- Token en URL; mismo token en header para botonera.

### 10.3 Pantalla de sala (`/sala`) — cajita Android

- Llamado actual grande + box; últimos 3; logo/colores.
- Voz: fragmentos en disco servidos por el all-in-one; concatenación Web Audio; **sin TTS nube**; **sin `speechSynthesis`**.
- **Service Worker** cachea audios para no re-descargarlos (wifi inestable).

#### Trampa A — Autoplay de audio (resolver en diseño + deploy)

Los navegadores bloquean audio sin gesto. En TV colgada nadie toca.

**Solución documentada (v1):**

1. Usar navegador/kiosco Android configurable que permita **autoplay de media con sonido** (política del WebView/app kiosco), **y**
2. Pantalla de “Tozá para iniciar anuncios” **solo si** el runtime bloquea autoplay — un gesto único al arranque del turno de la mañana; tras eso la sesión mantiene el unlock de audio.
3. DEPLOY.md lista la app kiosco concreta y el flag de autoplay.

No depender de gesto por cada llamado.

#### Trampa B — Reconexión y estado fresco

WS se corta; la cajita reinicia; wifi parpadea.

**Obligatorio:**

- Reconexión con backoff.
- Al (re)conectar: pedir **snapshot** del estado actual de sala (`GET` o mensaje WS `sala.sync`) y **reemplazar** UI — nunca quedarse con turno viejo.
- Test automatizado de reconexión + resync.

### 10.4 Panel (`/admin`)

Filas, boxes, logo, colores, leyenda, política prioridad, **ancho impresión 32/48**, stats (atendidos por fila/box, espera media, atención media, picos/hora). PIN 6 dígitos. LAN siempre; WAN solo con túnel/enlace.

### 10.5 Sync y backup

- Outbox idempotente (`id` = idempotency key).
- Nube nunca origina.
- Backup **nocturno** SQLite cifrado fuera del lab.
- Semana sin nube = lab no se entera.

---

## 11. Modelo de datos (SQLite WAL)

Tablas orientativas: `filas`, `boxes`, `box_filas`, `contadores_dia`, `turnos`, `llamados`, `config` (incluye `printer_columns` 32|48, `printer_backend` usb|network, host/path), `outbox`.  
`sede_id` nullable. Sin lógica de publicidad.

---

## 12. API (borrador)

- `POST /api/turnos` `{ filaId }` → 201 + `impreso` bool (falla de print ≠ 5xx del turno)
- `GET /api/filas`
- `GET /api/boxes/by-token/:token`
- `POST /api/boxes/:boxId/llamar-siguiente` — **botonera v2**; `Authorization: Bearer` / `X-Box-Token`
- `POST .../volver-a-llamar` | `atendido` | `ausente` | `derivar`
- `GET .../resumen-dia`
- `GET /api/sala/estado` + WS `/ws` (`turno.llamado`, `sala.snapshot`, …)
- Admin CRUD + stats

---

## 13. Audio

`buildAudioSequence("E-024", box)` → lista ordenada de paths. Test: fragmentos correctos y **en orden**.  
SW precache de `/media/voz/*`.

---

## 14. Tests gate (primero / TDD)

| # | Comportamiento |
|---|----------------|
| 1 | Numeración resetea 00:00; no saltea |
| 2 | Dos llamadas concurrentes ≠ mismo turno |
| 3 | Preferencial gana aunque llegó después |
| 4 | Derivar conserva número original |
| 5 | ESC/POS ticket **32** cols = snapshot (número doble alto/ancho) |
| 6 | Mismo ticket **48** cols = snapshot (config de ancho) |
| 7 | Impresora caída → turno emitido, `impreso=false` |
| 8 | Outbox reenviado no duplica en nube |
| 9 | Sala reconecta y **re-sincroniza** estado |
| 10 | Audio `E-024, box 2` fragmentos correctos y orden |
| 11 | `POST .../llamar-siguiente` con token = mismo efecto que llamador |

**Declarar no unit-testeable al 100%:** corte físico de papel, táctil real, autoplay en TV concreta → `HARDWARE-CHECK` + smoke en lab + flags en DEPLOY.

---

## 15. Orden de construcción

| # | Entrega |
|---|---------|
| 0 | `HARDWARE-CHECK.md` + validación live USB — **sin código de producto** |
| 1 | Núcleo: datos, numeración, prioridad, derivación — tests, sin UI |
| 2 | Impresión + layout 32/48 + snapshots + backends USB/Network |
| 3 | Turnero |
| 4 | Llamador mobile first |
| 5 | Sala + voz + autoplay + reconexión/resync |
| 6 | Panel + estadísticas |
| 7 | Outbox, sync, backup nocturno |
| 8 | Kiosco + `DEPLOY.md` |

Cada etapa = rama (worktree) ≠ `main`. TDD.

---

## 16. Despliegue (contrato → `docs/DEPLOY.md` en etapa 8)

- Ubuntu LTS o Debian en el P156; IP fija DHCP reservation; sin wifi en el POS.
- systemd Node `Restart=always` + healthcheck.
- Chromium kiosk → `http://127.0.0.1:<port>/turnero`; autologin; watchdog; sin salida a escritorio; sin suspensión ni apagado de pantalla.
- Cajita Android: kiosco, URL fija del all-in-one, autostart con la TV, **autoplay audio on**.
- Update remoto solo con internet.

---

## 17. Seguridad (v1)

LAN confiable; tokens de box largos; PIN admin hasheado; nube HTTPS + auth dispositivo.  
v1 no guarda DNI/nombre de paciente.

---

## 18. Decisiones cerradas (mantener)

1. Nube opcional en monorepo.
2. Admin PIN 6 dígitos.
3. Un front Vite, 4 entrypoints.
4. ESC/POS a mano + snapshots.
5. TZ `America/Argentina/Cordoba`.
6. Brand default LBC (`#008838`, `#989898`, blanco, negro).

## 19. Decisiones v2 hardware (cerradas 2026-12-02)

1. **SO del P156:** Ubuntu 24.04 LTS.
2. **Backend print default:** USB integrado (`EscPosUsb`); Network `:9100` solo si el check falla o como fallback configurado.
3. **App kiosco Android sala:** se elige tras prueba real (debe permitir autoplay); queda anotada en HARDWARE-CHECK bitácora / DEPLOY.

---

## 20. Criterios de aceptación v1

- [ ] Sin WAN: turnero+print USB (o network fallback), llamador, sala+voz, admin LAN OK
- [ ] Fallo impresora no bloquea emisión
- [ ] Preferencial, no duplicados, derivar OK
- [ ] Tickets 32 y 48 cols correctos
- [ ] Sala resync tras corte; autoplay resuelto según §10.3
- [ ] Outbox idempotente; endpoint botonera testeado
- [ ] HARDWARE-CHECK ejecutado y documentado resultado
- [ ] DEPLOY deja P156 + cajita autónomos al encender

---

**SPEC v2 aprobada.** Siguiente: ejecutar `docs/HARDWARE-CHECK.md` en el P156 (live USB). Sin más código de producto hasta bitácora con decisión “seguir”.
