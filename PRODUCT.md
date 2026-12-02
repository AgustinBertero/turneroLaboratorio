# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Confirmado: Node 22 + TypeScript, Fastify, `ws`, `better-sqlite3` WAL, Vite + React (4 entrypoints), ESC/POS a mano (`EscPosUsb` + `EscPosNetwork`), Vitest + Playwright. Un proceso en el all-in-one. Sin Docker en prod del lab.

## Users

- **Paciente / acompañante** en recepción: saca turno en el VYSE P156 táctil (adultos mayores; botones enormes).
- **Personal de box:** principalmente **celular** en extracción; PCs en secretaría.
- **Administración:** configura filas/boxes/marca/impresión/stats.
- **Sala de espera:** mira/escucha la TV (cliente Android); no interactúa.

## Product Purpose

Turnos para laboratorio bioquímico en Santiago del Estero. Número en ticket 58 mm, espera sentado, llamado visual + voz en TV. Éxito: sin filas de pie ni “¿quién sigue?”, y operación OK sin internet.

## Positioning

El all-in-one de recepción es la **única fuente de verdad**. Offline = diseño, no fallback. Sala y voz viven en cliente de red (no hay cable HDMI largo). Voz = audios locales + Web Audio. Nube = réplica/backup de solo lectura.

## Operating Context

- Hardware: VYSE P156 (i5 Sandy Bridge, 8 GB, táctil 15,6", impresora USB 58 mm, sin parlantes, LAN cableada).
- Sala: TV 43" + cajita Android por wifi; >15 m del tótem, sin cable de video.
- Brand LBC: https://laboratoriobioquimicocentral.com/ — verde `#008838`, gris `#989898`, blanco, negro.
- Validación previa: `docs/HARDWARE-CHECK.md` (30 días devolución).
- Presupuesto Bertium → Javier Ibañez (PDF); desarrollo en `~/dev/turnos`.

## Capabilities and Constraints

**Incluye v1:** turnero localhost; ticket 32 cols (48 configurable); llamador mobile first; sala+voz+SW+resync; admin; outbox; backup nocturno; endpoint botonera.

**No v1:** publicidad, WhatsApp, multi-sede operativa, app nativa, QR/DNI, turnos online, ESP32 físico.

**Constraints:** HD 3000 → UI plana sin blur/WebGL/animaciones pesadas; solo el turnero imprime; autoplay audio resuelto en cajita; SQLite WAL.

## Brand Commitments

- LBC binding colors + logo `media/brand/logo-lbc.png`.
- Admin puede override logo/colores; default LBC.
- Español argentino; sin marketing vacío.

## Evidence on Hand

- `docs/SPEC.md` v2, `docs/HARDWARE-CHECK.md`, `docs/BRAND.md`, `docs/PLAN.md`
- Presupuesto PDF en Descargas; vault `Turnero-producto.md`
- **Ausente:** resultado del HARDWARE-CHECK real, grabaciones de voz, app kiosco Android elegida

## Product Principles

1. Sin internet el laboratorio no se entera.
2. Hardware manda: USB 58 mm, sala por red, UI liviana.
3. Preferencial y numeración correctas > ornamentación.
4. Mobile first en llamador.
5. TDD en comportamientos críticos.

## Accessibility & Inclusion

Turnero alto contraste, botones a ~1 m; fila preferencial; sala número/box grandes + voz.
