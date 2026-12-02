# SPEC — Sistema de gestión de turnos (laboratorio bioquímico)

**Estado:** aprobada (2026-12-01). Decisiones §19 cerradas. Implementación por etapas E0–E8.

**Cliente:** Laboratorio de análisis bioquímicos, Santiago del Estero, Argentina.  
**Producto:** turnero + llamador + pantalla de sala + panel admin + sync/backup.  
**Versión de alcance:** v1.

---

## 1. Principio rector

La mini PC del laboratorio es la **única fuente de verdad**. Todo turno, llamado, estado y configuración nace y se resuelve ahí.

La nube es **réplica de solo lectura** (más receptor de backups). Nunca origina turnos ni llamados.

Sin internet no es modo degradado: es el modo normal. Si el cable de red hacia afuera se corta un martes a la mañana con la sala llena, el laboratorio no se entera.

Diseño obligatorio desde el primer commit:

- Un solo proceso Node en la mini PC.
- Base SQLite local (archivo).
- Frontends buildeados y servidos como estáticos (cero CDN).
- Impresión ESC/POS por TCP 9100 en la LAN.
- Audio de sala con fragmentos pregrabados en disco.
- Outbox local que empuja a la nube cuando hay enlace; si no hay, acumula.

---

## 2. Hardware (ya comprado)

| Pieza | Rol |
|-------|-----|
| Mini PC Intel N100, 16 GB RAM, SSD 512 GB, Linux, 2 salidas de video | Servidor + kioscos |
| Panel táctil capacitivo 15" (salida video 1) | Turnero (tótem recepción) |
| Smart TV 43" por HDMI ~15 m (salida video 2) | Pantalla de sala (monitor tonto) |
| Xprinter XP-V320N 80 mm, Ethernet | Tickets ESC/POS TCP :9100 |
| Celulares / notebooks / PCs de la LAN | Llamadores (navegador) |

**Fuera de v1 (solo dejar endpoint):** botoneras ESP32 por box.

---

## 3. Objetivos de v1

1. Paciente saca turno en tótem táctil y recibe ticket impreso.
2. Box llama siguiente / rellama / marca atendido o ausente / deriva.
3. Sala muestra y anuncia por voz el llamado actual + historial corto.
4. Admin configura filas, boxes, marca, leyenda, prioridad y ve estadísticas.
5. Eventos y backup salen a la nube cuando hay internet, sin bloquear operación local.

---

## 4. Fuera de alcance (v1)

No construir:

- Publicidad en pantalla de sala / franja de noticias.
- Aviso por WhatsApp.
- Multi-sede operativa.
- App móvil nativa.
- Lector QR / DNI.
- Turnos sacados online (la nube no origina).

**Modelo de datos:** no cerrar la puerta a `sede_id` ni a slots de publicidad futuros (columnas/`NULL` opcionales o tablas vacías listas), pero sin UI ni lógica de esas features.

---

## 5. Stack (fijo salvo objeción aprobada)

| Capa | Tecnología |
|------|------------|
| Runtime | Node 22 + TypeScript |
| HTTP | Fastify |
| Tiempo real LAN | `ws` (WebSocket) |
| Persistencia | `better-sqlite3` (archivo único) |
| UI | Vite + React + TypeScript (4 apps o 1 monorepo de front con rutas) |
| Impresión | ESC/POS a mano o `node-thermal-printer`, socket TCP :9100 |
| Tests | Vitest (unit/integration) + Playwright (e2e UI) |
| Proceso prod | Un solo proceso Node; **sin Docker en producción**, sin orquestador, sin broker de mensajes |

Frontends: build estático servido por el mismo Fastify. Assets (fuentes, logo, audios) en disco local.

---

## 6. Arquitectura

```
[Táctil kiosk] ──HTTP──┐
[Llamador LAN] ──HTTP/WS──┤
[Pantalla sala] ──HTTP/WS──┤── Fastify+ws (proceso único) ── better-sqlite3
[Panel admin]  ──HTTP─────┘         │
                                    ├── impresora TCP :9100
                                    └── outbox → nube (cuando hay enlace)
```

### 6.1 Proceso único

- Puerto HTTP configurable (default `8787`).
- Sirve API REST + WebSocket + estáticos (`/turnero`, `/llamador`, `/sala`, `/admin`).
- Jobs en-proceso: reset diario de numeración, flush de outbox, backup diario.

### 6.2 Offline-first

| Recurso | Origen de verdad |
|---------|------------------|
| Turnos, llamados, estados | SQLite local |
| Config (filas, boxes, PIN, marca) | SQLite local |
| Logo / colores / audios | Disco local |
| Nube | Copia eventual vía outbox + backup cifrado |

Si la impresora falla: el turno **igual se emite** y queda `impreso = false`.  
Si la nube falla: outbox crece; operación local intacta.

### 6.3 Reloj y día operativo

- Día de negocio = fecha local del sistema (`America/Argentina/Cordoba` o timezone configurable; default Argentina).
- Reset de contadores de numeración a las **00:00** hora local.
- Tests deben fijar reloj (fake timers / clock inyectable).

---

## 7. Dominio

### 7.1 Filas (configurables)

Semilla inicial sugerida (no hardcodeada en lógica de negocio):

| Letra | Nombre | Preferencial |
|-------|--------|--------------|
| E | Extracción | no |
| R | Entrega de resultados | no |
| P | Atención preferencial | sí |
| C | Consultas y presupuestos | no |

El laboratorio puede agregar, renombrar, desactivar o eliminar (soft-delete o `activa=false`) sin tocar código.

Campos mínimos:

- `id`, `letra` (única, 1–2 chars), `nombre`, `preferencial` (bool), `activa`, `orden`, `creada_en`
- Opcional futuro: `sede_id` nullable

### 7.2 Numeración

- Formato: `{LETRA}-{NNN}` con padding a 3 dígitos: `E-001`, `E-002`, `R-001`.
- Contador **por fila y por día**.
- Reset diario a las 00:00.
- **No saltear números** dentro del mismo día/fila (incluso si impresión falla o turno queda ausente).
- Asignación atómica en SQLite (transacción + fila de contador del día).

### 7.3 Boxes

- Cantidad ilimitada.
- Nombre libre (`Box 1`, `Secretaría`, …).
- Cada box atiende un subconjunto de filas (relación N:M) o todas.
- Token opaco por box para URL de llamador y header de botonera.
- Opcional futuro: `sede_id` nullable.

### 7.4 Estados de un turno

```
emitido → llamado → atendido
                 → ausente
                 → derivado (queda registro; paciente sigue con mismo número en otra fila / nuevo estado en destino)
```

Notas:

- **Derivar:** conserva el **número original** del paciente (mismo `numero_publico` / misma letra-número). Se registra evento de derivación y el turno pasa a la fila destino en estado esperando (o equivalente), sin emitir número nuevo.
- **Volver a llamar:** no cambia estado ni número; reemite anuncio (WS + voz).

### 7.5 Política de prioridad (configurable, testeada)

Al “llamar siguiente” para un box:

1. Considerar solo turnos en espera de filas que el box atiende.
2. Si la política activa es `preferencial_primero` (default):
   - Si existe al menos un turno en fila con `preferencial=true`, elegir el más antiguo de esas filas preferenciales.
   - Si no, FIFO entre el resto de filas atendidas por el box.
3. Otras políticas futuras (solo dejar enum/extensible): `fifo_puro`.

La política se guarda en configuración global y se evalúa en servidor (nunca solo en UI).

### 7.6 Concurrencia

Dos boxes que llaman “siguiente” a la vez **no** pueden obtener el mismo turno.

Mecanismo: transacción SQLite síncrona (`BEGIN IMMEDIATE`) que selecciona y marca el turno en un solo paso. Test obligatorio aunque el driver sea single-threaded (simular solapamiento a nivel de API/capa de servicio con workers o llamadas concurrentes al mismo process).

---

## 8. Las cinco piezas

### 8.1 Turnero (tótem táctil)

Ruta UI: `/turnero`

- Botones grandes por fila activa; legibles ~1 m; pensado para adultos mayores.
- Al tocar: crea turno, intenta imprimir, muestra el número **3 s** en pantalla.
- Ticket: número, nombre de fila, fecha, hora, cantidad de personas adelante, leyenda configurable.
- Menú ajustes protegido por PIN (impresora IP, volumen UI si aplica, salir a ajuste de red no — eso es SO).
- Si impresora timeout/error: turno emitido igual; aviso discreto “No se pudo imprimir; anotá el número”.

### 8.2 Llamador (navegador LAN)

Ruta UI: `/llamador/:boxToken` (token en URL; sin login complejo).

- Contadores por fila (esperando).
- Acciones: llamar siguiente, volver a llamar, atendido, ausente, derivar a otra fila.
- Resumen del día: atendidos, ausentes, derivados.
- Layout usable en celular vertical.

Auth: poseer el token del box = permiso de operar ese box. Token en header también para API de botonera.

### 8.3 Pantalla de sala

Ruta UI: `/sala`

- Turno llamado actual en grande + box destino.
- Últimos 3 llamados más chicos.
- Logo y colores del laboratorio (config).
- **Voz:** fragmentos WAV/OGG en disco (`/media/voz/…`): letras, dígitos, “box”, números de box. Concatenación y reproducción con **Web Audio API**. Sin TTS nube, sin `speechSynthesis` del navegador como dependencia. Mismo sonido siempre; funciona sin internet. Audio sale por HDMI de la salida 2.
- Reconexión automática al WebSocket tras corte (test Playwright o unit del cliente WS).

### 8.4 Panel web (admin)

Ruta UI: `/admin` (proteger con PIN o password local; detalle en implementación tras aprobación — default: PIN de 4–6 dígitos almacenado hasheado).

- CRUD filas, boxes (y filas que atienden), logo, colores, leyenda ticket, política prioridad, textos.
- Estadísticas: atendidos por fila y por box; tiempo promedio espera; tiempo promedio atención; picos por hora.
- Acceso LAN siempre; desde internet solo si hay port-forward/túnel (no es responsabilidad del app abrir el mundo; documentar en DEPLOY).

### 8.5 Sincronización y backup

**Outbox**

- Cada evento de dominio relevante se inserta en `outbox` con `id` idempotente (UUID o hash estable del evento).
- Worker periódicamente POST a la nube.
- Reenviar el mismo evento **no duplica** en destino (idempotency-key = `id` del evento).
- La nube solo acepta y almacena/lee; **nunca** escribe turnos de vuelta al laboratorio en v1.

**Backup**

- Diario: copiar archivo SQLite (o `.backup` API de SQLite), cifrar (AES-256-GCM o equivalente), subir a la nube.
- Si nube caída una semana: outbox + backups locales acumulan; operación OK.

**Alcance nube v1 (mínimo):** endpoint(s) receptores documentados; puede ser un servicio mínimo aparte o stub + contrato. **Propuesta:** en v1 el laboratorio incluye cliente outbox + interfaz `CloudClient`; el deploy de la nube puede ser un Fastify mínimo en VPS Bertium. Confirmar en aprobación si la nube se implementa en este mismo repo (`apps/cloud`) o repo separado. Default propuesto: **mismo monorepo, paquete `cloud` opcional**, no bloquea operación local.

---

## 9. Modelo de datos (SQLite)

Tablas v1 (nombres orientativos):

### `filas`
`id`, `letra`, `nombre`, `preferencial`, `activa`, `orden`, `sede_id` NULL, timestamps

### `boxes`
`id`, `nombre`, `token`, `activo`, `sede_id` NULL, timestamps

### `box_filas`
`box_id`, `fila_id` (PK compuesta)

### `contadores_dia`
`fecha` (TEXT ISO date), `fila_id`, `ultimo` (INT) — PK (`fecha`,`fila_id`)

### `turnos`
`id`, `fila_id`, `numero` (INT), `numero_publico` (TEXT, ej. E-024),  
`estado` (`esperando`|`llamado`|`atendido`|`ausente`),  
`box_id` NULL, `impreso` BOOL, `derivado_desde_turno_id` NULL,  
`emitido_en`, `llamado_en` NULL, `cerrado_en` NULL,  
`sede_id` NULL

Índices: `(fecha_dia, fila_id, estado, emitido_en)`, único parcial razonable por día+fila+numero.

### `llamados`
`id`, `turno_id`, `box_id`, `secuencia` (rellamados), `creado_en`  
(para historial de sala y “volver a llamar”)

### `config`
clave/valor o fila única: `pin_admin_hash`, `leyenda_ticket`, `politica_prioridad`, `colores_json`, `logo_path`, `impresora_host`, `impresora_port`, `timezone`, …

### `outbox`
`id` (idempotency key), `tipo`, `payload_json`, `creado_en`, `enviado_en` NULL, `intentos`, `ultimo_error` NULL

### `estadisticas` / vistas

Preferencia: **calcular desde `turnos`/`llamados`** en queries; no tabla redundante salvo que medición lo pida.

### Extensibilidad (sin UI)

- `sede_id` nullable en filas/boxes/turnos.
- Tabla `sala_slots` vacía o comentada en migración futura para publicidad — **no implementar lógica**.

---

## 10. API HTTP (borrador)

Base: `/api`

### Turnos / turnero
- `POST /api/turnos` `{ filaId }` → crea turno, encola impresión async/sync con timeout, responde turno + `impreso`.
- `GET /api/filas` → filas activas + conteo esperando (turnero/llamador).

### Llamador / box
- `GET /api/boxes/by-token/:token`
- `GET /api/boxes/:boxId/estado` — conteos + turno actual si hay
- `POST /api/boxes/:boxId/llamar-siguiente` — **también botonera v2**  
  Auth: `Authorization: Bearer <boxToken>` o header `X-Box-Token`  
  Efecto idéntico al botón “llamar siguiente”.
- `POST /api/boxes/:boxId/volver-a-llamar`
- `POST /api/boxes/:boxId/atendido`
- `POST /api/boxes/:boxId/ausente`
- `POST /api/boxes/:boxId/derivar` `{ filaIdDestino }`
- `GET /api/boxes/:boxId/resumen-dia`

### Sala
- `GET /api/sala/estado` — actual + últimos 3
- WebSocket `/ws` — eventos: `llamado`, `estado`, `config` (subconjunto)

### Admin
- CRUD filas, boxes, config, upload logo
- `GET /api/admin/estadisticas?desde=&hasta=`

### Sync (interno / cloud)
- Cliente local consume outbox; no expuesto de forma abierta sin auth.

Errores: JSON `{ error: { code, message } }`. Timeouts de impresora no fallan el `POST /api/turnos` con 5xx por impresión: 201 con `impreso:false`.

---

## 11. Impresión ESC/POS

- Conexión: TCP `impresora_host:9100`.
- Timeout corto configurable (ej. 2–3 s).
- Payload determinista para un ticket dado → **snapshot de test**.
- Contenido: encabezado/lab, fila, número grande, fecha/hora, “N adelante”, leyenda, corte.

Si falla socket: log + `turnos.impreso = 0` + evento outbox opcional `ticket_no_impreso`.

---

## 12. Audio de sala

Fragmentos en `media/voz/` (nombres estables):

- Letras: `E.wav`, `R.wav`, …
- Dígitos: `0.wav` … `9.wav`
- Palabras: `box.wav`, quizás `turno.wav` / silencio corto

Función pura: `buildAudioSequence("E-024", boxNumero|boxNombre)` → lista ordenada de paths.  
Test: `"E-024", box 2` → fragmentos exactos esperados (ej. `E`, `0`, `2`, `4`, `box`, `2` — definir convención en implementación y fijarla en el test).

Reproducción: Web Audio, encadenar buffers; cola si llega otro llamado.

---

## 13. WebSocket

Eventos mínimos hacia llamador y sala:

- `turno.llamado` `{ numeroPublico, boxNombre, filaNombre, at }`
- `filas.conteo` (opcional, para llamador)
- `sala.snapshot`

Cliente sala: backoff de reconexión; al reconectar pide snapshot.

---

## 14. Tests obligatorios (antes / junto a implementación TDD)

Orden de ataque: **estos primero**, red-green uno a uno.

| # | Comportamiento |
|---|----------------|
| 1 | Numeración por fila resetea a las 00:00 y no saltea números |
| 2 | Dos llamadas simultáneas desde dos boxes no entregan el mismo turno |
| 3 | Con preferencial esperando, el siguiente es ese aunque haya llegado después |
| 4 | Derivar conserva el número original del paciente |
| 5 | Payload ESC/POS del ticket = snapshot exacto |
| 6 | Evento reenviado al outbox no se duplica en la nube (idempotencia) |
| 7 | Timeout de impresora: turno igual emitido y `impreso=false` |
| 8 | Pantalla de sala reconecta sola al WebSocket tras corte |
| 9 | Secuencia de audio de `E-024, box 2` arma fragmentos correctos |
| 10 | `POST /api/boxes/:boxId/llamar-siguiente` con token hace lo mismo que el llamador (botonera) |

Framework: Vitest para dominio/API; Playwright para sala WS reconnection y humo de UIs críticas.

**No testeable de forma unitaria pura (declarar):**
- Hardware real de impresora y HDMI: se mockea socket y se valida payload; prueba manual en lab documentada en DEPLOY.
- Autologin/kiosco Chromium: smoke manual / script de integración en máquina real.

---

## 15. Estructura de repo propuesta

```
turnos/
  CLAUDE.md                 # tras aprobación de spec
  docs/
    SPEC.md                 # este archivo
    DEPLOY.md               # systemd, kiosco, IP fija, update remoto
  src/
    server/                 # Fastify, ws, sqlite, dominio, impresión, outbox
    shared/                 # tipos, buildAudioSequence, etc.
  web/
    turnero/
    llamador/
    sala/
    admin/
  media/voz/                # audios (placeholders + guión de grabación)
  tests/
```

Monorepo simple con workspaces npm o un `package.json` raíz. Preferencia: **un package.json** al inicio (menos capas); split solo si duele.

---

## 16. Despliegue (detalle en `docs/DEPLOY.md` — se escribe en etapa deploy, contrato aquí)

Contrato que DEPLOY.md debe cubrir:

1. **systemd** unit del proceso Node, `Restart=always`.
2. **Chromium kiosk**: una ventana por salida de video (turnero display1, sala display2); autologin; start al boot; watchdog si cierra/cuelga; bloquear salida a escritorio.
3. **IP fija** mini PC + impresora.
4. **Update remoto** cuando hay internet (git pull / artifact + restart service; documentar).
5. Backup cron alineado con job in-process o timer systemd.

Sin Docker en la mini PC de producción.

---

## 17. Seguridad (v1 pragmática)

- LAN confiable del laboratorio.
- Tokens de box largos y no adivinables.
- PIN admin hasheado (scrypt/argon2).
- Panel admin no expuesto a internet sin túnel autenticado (Cloudflare Tunnel / WireGuard — documentar, no inventar producto).
- Nube: HTTPS + auth de dispositivo (HMAC o token de sitio).

Datos personales: v1 **no** guarda DNI/nombre de paciente (solo número de turno). Menos superficie Ley 25.326.

---

## 18. Plan de etapas (post-aprobación)

Cada etapa = rama + PR. No trabajar en `main`.

| Etapa | Entrega | Tests gate |
|-------|---------|------------|
| E0 | SPEC aprobada, CLAUDE.md, scaffold repo, Vitest verde vacío | — |
| E1 | Dominio: filas, numeración, prioridad, concurrencia, derivar | tests 1–4 |
| E2 | Impresión ESC/POS + timeout | tests 5, 7 |
| E3 | API Fastify + WS + endpoint botonera | test 10 + API |
| E4 | Outbox idempotente (+ cliente nube mínimo/mock) | test 6 |
| E5 | Audio sequence + UI sala + reconexión WS | tests 8–9 |
| E6 | UI turnero + llamador | Playwright humo |
| E7 | UI admin + estadísticas | Vitest queries + humo |
| E8 | DEPLOY.md + unidades systemd + scripts kiosk | revisión humana en lab |

TDD en cada etapa: test que falla → código mínimo → verde → refactor.

---

## 19. Decisiones cerradas (2026-12-01)

1. **Nube:** monorepo, paquete opcional `src/cloud` (o `apps/cloud`). El laboratorio no depende de que esté deployado.
2. **Auth admin:** PIN de 6 dígitos, almacenado hasheado (scrypt o argon2).
3. **Front:** un front Vite con **4 entrypoints** (turnero, llamador, sala, admin), chunks compartidos; Fastify sirve los estáticos.
4. **ESC/POS:** bytes a mano en módulo propio + snapshot de test. Sin `node-thermal-printer` salvo que duela después.
5. **Timezone default:** `America/Argentina/Cordoba`.

---

## 20. Criterios de aceptación v1

- [ ] Sin cable WAN: turnero, impresión LAN, llamador, sala+voz y admin LAN funcionan.
- [ ] Corte de impresora no impide emitir turno.
- [ ] Preferencial gana según política.
- [ ] Sin números duplicados bajo llamadas concurrentes.
- [ ] Derivar conserva número.
- [ ] Outbox idempotente.
- [ ] Sala anuncia con fragmentos locales y reconecta WS.
- [ ] Endpoint botonera listo y testeado.
- [ ] Documentación DEPLOY suficiente para dejar la mini PC autónoma al encender.

---

## 21. Qué no se toca (anticipado para CLAUDE.md)

- No agregar Docker/K8s/Redis/Postgres en prod lab.
- No TTS cloud ni CDNs.
- No features de la lista “fuera de alcance”.
- No originar turnos desde la nube.

---

**SPEC aprobada. Siguiente: plan de ejecución + E0 (CLAUDE.md, scaffold, Vitest).**
