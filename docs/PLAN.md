# Plan de ejecución — turnos v1

Base: `docs/SPEC.md` aprobada 2026-12-01.

Cada etapa = `wt new <slug>` + rama + PR. TDD. `gate 0` al cerrar etapa.

## E0 — Scaffold

**Archivos:** `package.json`, `tsconfig*`, Vitest, estructura `src/server`, `src/shared`, `web/` (4 entrypoints vacíos), `.env.example`, `gate` si aplica.

**Test:** suite Vitest corre y pasa (smoke `expect(true)` o health del harness).

**Hecho cuando:** `npm test` verde; `CLAUDE.md` + SPEC en repo; sin lógica de dominio.

## E1 — Dominio turnos

**Archivos:** sqlite schema, `filas`, numeración, prioridad, llamar siguiente, derivar, clock inyectable.

**Tests (fallan primero):** SPEC §14 ítems 1–4.

**Hecho cuando:** esos 4 verdes; sin HTTP aún (o API mínima solo si el test lo pide).

## E2 — ESC/POS

**Archivos:** `src/server/print/escpos.ts`, printer TCP con timeout.

**Tests:** §14 ítems 5 y 7.

## E3 — HTTP + WS + botonera

**Archivos:** Fastify routes, WS hub, auth token box.

**Tests:** §14 ítem 10 + tests API de flujo llamar/atender.

## E4 — Outbox

**Archivos:** tabla outbox, flush idempotente, `CloudClient` mock + stub `src/cloud`.

**Tests:** §14 ítem 6.

## E5 — Sala voz + WS client

**Archivos:** `buildAudioSequence`, UI `/sala`, reconexión WS.

**Tests:** §14 ítems 8–9.

## E6 — Turnero + llamador UI

**Archivos:** entrypoints turnero/llamador; PIN ajustes turnero.

**Tests:** Playwright humo emisión + llamar.

## E7 — Admin + stats

**Archivos:** admin PIN, CRUD, estadísticas.

**Tests:** queries stats + humo login PIN.

## E8 — Deploy lab

**Archivos:** `docs/DEPLOY.md`, units systemd, scripts kiosk/watchdog.

**Hecho cuando:** revisión humana en mini PC real.

## Orden de merge

E0–E7: docs/tests/UI sin dinero → gate verde, merge según política repo.  
Auth (PIN), datos operación, sync: merge humano.  
E8/infra: merge humano. Sin deploy prod sin confirmación.
