# turnos — laboratorio bioquímico (Santiago del Estero)

Sistema de gestión de turnos offline-first. La mini PC del laboratorio es la fuente de verdad; la nube solo replica.

Spec: `docs/SPEC.md` (aprobada). Deploy: `docs/DEPLOY.md` (etapa E8).

## Stack

- Node 22 + TypeScript
- Fastify + `ws` (un solo proceso)
- `better-sqlite3`
- Vite + React + TypeScript — 4 entrypoints (turnero, llamador, sala, admin)
- ESC/POS a mano por TCP :9100
- Vitest + Playwright
- Timezone: `America/Argentina/Cordoba`
- Admin: PIN 6 dígitos
- Nube: paquete opcional en este monorepo (nunca origina turnos)

## Branding

Laboratorio Bioquímico Central: verde `#008838`, gris `#989898`, blanco, negro. Ver `docs/BRAND.md` y `src/shared/brand.ts`.

## Cómo correr

```bash
npm install
npm test
npm run dev          # placeholder E0; API real desde E3
npm run build        # server + 4 fronts (cuando existan)
npm start            # proceso único (prod local)
```

Puerto default: `8787` (worktree: ver `.env.worktree`). Variables: `.env.example`.

## Git

Sin `origin` todavía. Cuando exista repo en GitHub:

```bash
git remote add origin git@github.com:<user>/turnos.git
git push -u origin main
```

## Cómo testear

```bash
npm test             # Vitest
npm run test:e2e     # Playwright
gate 0               # lint + tipos + unit (cuando gate esté cableado)
```

TDD obligatorio: test que falla → implementación → verde. Sin salida de tests, no afirmar que pasa.

## Despliegue (terminal del laboratorio)

Detalle en `docs/DEPLOY.md`:

- systemd: servicio Node con `Restart=always`
- Chromium kiosk: turnero en display 1, sala en display 2; autologin; watchdog
- IP fija mini PC + impresora Ethernet :9100
- Update remoto solo con internet (pull/artifact + restart)

Sin Docker en producción en la mini PC.

## Qué no se toca

- No Docker/K8s/Redis/Postgres en prod del lab
- No CDN ni TTS en la nube; audio = fragmentos locales + Web Audio
- No originar turnos/llamados desde la nube
- Fuera de v1: publicidad sala, WhatsApp, multi-sede operativa, app nativa, QR/DNI, turnos online
- No botoneras ESP32 (solo endpoint `POST /api/boxes/:boxId/llamar-siguiente` listo)

## Principio offline

Si no hay internet, el laboratorio no se entera. Outbox y backup esperan; la operación local sigue.
