# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Delegated and confirmed in `docs/SPEC.md` (2026-12-01): Node 22 + TypeScript, Fastify, `ws`, `better-sqlite3`, Vite + React (4 entrypoints), ESC/POS TCP :9100 a mano, Vitest + Playwright. Un solo proceso Node en la mini PC; sin Docker en producción del laboratorio.

## Users

- **Paciente / acompañante** en recepción del laboratorio: saca turno en tótem táctil (a menudo adultos mayores; botones grandes, legibles a ~1 m).
- **Personal de box / mostrador**: llama, rellama, marca atendido/ausente, deriva; usa celular, notebook o PC en la LAN.
- **Administración del laboratorio**: configura filas, boxes, marca, leyenda, prioridad; mira estadísticas.
- **Sala de espera**: solo mira/escucha la TV (monitor tonto + voz).

## Product Purpose

Sistema de gestión de turnos para un laboratorio de análisis bioquímicos en Santiago del Estero. El paciente saca número, espera sentado y es llamado a un box con aviso visual y sonoro. Éxito: filas ordenadas sin “¿quién sigue?”, operación continua aunque no haya internet.

## Positioning

La mini PC del laboratorio es la **única fuente de verdad**. Offline no es degradado: es el diseño. Voz con audios pregrabados locales (sin TTS nube). Nube = réplica/backup de solo lectura. Boxes ilimitados por navegador.

## Operating Context

- Hardware objetivo: mini PC N100 (2 salidas video), táctil 15" (turnero), Smart TV 43" HDMI (sala), impresora Xprinter XP-V320N Ethernet :9100, llamadores en LAN.
- Cuatro filas semilla (configurables): Extracción (E), Entrega (R), Preferencial (P), Consultas (C).
- Desarrollo y prueba sin hardware físico vía mocks (impresora TCP, 2 ventanas browser).
- Presupuesto comercial Bertium → Javier Ibañez (PDF 30/11/2026). Relación con Laboratorio Bioquímico Central: no confirmada.

## Capabilities and Constraints

**Incluye (v1):** turnero + ticket; llamador; pantalla sala + voz; panel admin + stats; prioridad preferencial configurable; derivar conservando número; outbox idempotente; backup cifrado diario; endpoint botonera `POST /api/boxes/:boxId/llamar-siguiente`.

**No incluye (v1):** publicidad/noticias en sala, WhatsApp, multi-sede operativa, app nativa, QR/DNI, turnos online, botonera ESP32 física (solo API).

**Constraints:** cero CDN; assets locales; timezone `America/Argentina/Cordoba`; admin PIN 6 dígitos; datos de paciente = solo número de turno (sin DNI/nombre en v1).

## Brand Commitments

- Cliente / marca UI: **Laboratorio Bioquímico Central (LBC)** — https://laboratoriobioquimicocentral.com/
- Colores de logo (binding): verde `#008838`, gris `#989898`, blanco `#FFFFFF`, negro `#000000`.
- Logo: `media/brand/logo-lbc.png` (hexágonos LBC + DNA + microscopio).
- Producto Bertium; panel permite override futuro de logo/colores, default = LBC.
- Voz: tono claro, siempre igual (fragmentos fijos).
- Microcopy realista en español argentino; sin marketing vacío.

## Evidence on Hand

- `docs/SPEC.md` (aprobada), `docs/PLAN.md`, `docs/BRAND.md`, `CLAUDE.md`
- Presupuesto: `~/Descargas/Presupuesto_Turnero_Laboratorio_Javier_Ibanez_Bertium.pdf`
- Vault: `03-Clientes-Proyectos/Turnero-producto.md`, `Laboratorio-Bioquimico-Central.md`
- Logo LBC en repo. **Ausente aún:** grabaciones de voz, fotos del local, SVG logo claro.

## Product Principles

1. Sin internet el laboratorio no se entera.
2. Lo más simple que cumpla el presupuesto; sin capas no pedidas.
3. Preferencial y numeración correctas importan más que ornamentación.
4. Turnero y sala pensados para lectura a distancia y adultos mayores.
5. Cada comportamiento crítico del dominio lleva test automatizado (TDD).

## Accessibility & Inclusion

Turnero: botones grandes, alto contraste, legible a ~1 m; fila preferencial para embarazadas, personas mayores y con discapacidad. Sala: número y box muy grandes + anuncio por voz. WCAG formal no pactado; no degradar legibilidad por estética.
