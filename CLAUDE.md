# turnos — Laboratorio Bioquímico Central

Sistema de turnos offline-first. El **VYSE P156 (all-in-one)** en recepción es la fuente de verdad; la nube solo replica.

Spec: `docs/SPEC.md` (v2 hardware — aprobar antes de más código).  
Hardware check: `docs/HARDWARE-CHECK.md` (obligatorio antes de instalar SO/app).  
Brand: `docs/BRAND.md`. Deploy: `docs/DEPLOY.md` (etapa 8).

## Stack

- Node 22 + TypeScript — un solo proceso
- Fastify + `ws`
- `better-sqlite3` **WAL**
- Vite + React — 4 entrypoints (turnero, llamador, sala, admin)
- ESC/POS a mano: `EscPosUsb` (58 mm integrada) + `EscPosNetwork` (:9100 plan B); columnas 32|48
- Vitest + Playwright
- TZ: `America/Argentina/Cordoba`
- Admin: PIN 6 dígitos

## Hardware (resumen)

- **P156:** turnero + servidor + impresora USB 58 mm; sin parlantes; cable LAN; Ubuntu/Debian (no Windows).
- **Sala:** Smart TV + cajita Android (cliente de red + voz por parlantes TV). No HDMI desde el POS.
- iGPU HD 3000 → UI sin blur/animaciones pesadas/WebGL.

## Cómo correr

```bash
npm install
npm test
npm run build
PRINTER_MODE=mock npm start
# turnero  http://localhost:8787/turnero/
# llamador http://localhost:8787/llamador/demo-sec-1/  (secretaría)
#          http://localhost:8787/llamador/demo-ext/    (extracción área: elige box)
#          http://localhost:8787/llamador/demo-ext-1/  (extracción box suelto)
# sala     http://localhost:8787/sala/
# admin    http://localhost:8787/admin/   PIN demo: 123456
npm run dev                   # API watch
npm run dev:web               # Vite + proxy /api
```

Puerto default `8787`. `PRINTER_MODE=mock|usb|network`. Tokens demo: `demo-sec-1..4`, `demo-ext` (área extracción), `demo-ext-1..3`, `demo-box-1` = alias sec. PIN admin demo: `123456`. Ver `.env.example`.

## Cómo testear

```bash
npm test
npm run build && npm run test:e2e   # Playwright: 4 smokes (turnero/llamador/sala/admin), cada uno con su DB
```

TDD obligatorio. Sin salida de tests, no afirmar que pasa.

## Despliegue (terminal del lab)

Detalle en `docs/DEPLOY.md` (etapa 8):

- Ubuntu LTS/Debian en P156; IP fija DHCP; sin wifi en el POS
- systemd Node + Restart + healthcheck
- Chromium kiosk → turnero localhost; watchdog; sin suspensión
- Cajita Android: kiosk URL fija + autoplay audio
- Update remoto solo con internet

## Qué no se toca

- No Docker/K8s/Redis/Postgres en prod del lab
- No CDN ni TTS nube ni `speechSynthesis` como dependencia
- No originar turnos desde la nube
- No segunda ventana “sala” en el POS (sala es cliente de red)
- Fuera v1: publicidad, WhatsApp, multi-sede operativa, app nativa, QR/DNI, turnos online
- No botonera ESP32 física (solo endpoint)

## Principio offline

Si no hay internet, el laboratorio no se entera.
