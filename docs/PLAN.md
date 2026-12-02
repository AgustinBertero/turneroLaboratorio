# Plan de ejecución — turnos v1 (spec v2 hardware)

Base: `docs/SPEC.md` (aprobada v2) + `docs/HARDWARE-CHECK.md`.

**Dev local sin P156:** se avanza software con SQLite en disco + mocks de impresora.  
`HARDWARE-CHECK` queda para cuando llegue el all-in-one (30 días devolución).

Cada etapa = `wt new <slug>` + rama ≠ `main`. TDD. Sin afirmar verde sin salida de tests.

| # | Etapa | Hecho cuando |
|---|--------|--------------|
| 0 | Hardware check | Bitácora cuando exista P156 — no bloquea dev local |
| 1 | Núcleo dominio | Tests 1–4 verdes (numeración, concurrencia, preferencial, derivar) |
| 2 | Impresión | Tests 5–7 (snap 32, snap 48, timeout → no impreso); `EscPosUsb` + `EscPosNetwork` |
| 3 | Turnero | UI localhost liviana; PIN; emite+print |
| 4 | Llamador | Mobile first; flujo box + test botonera (11) |
| 5 | Sala | Voz + SW cache; autoplay doc/implementado; test 9–10 |
| 6 | Admin + stats | PIN, CRUD, ancho 32/48, stats |
| 7 | Outbox + backup | Local: SQLite en `data/backups/` + admin API (hecho). Nube/outbox cifrado: después |
| 8 | Deploy | `DEPLOY.md`; systemd; kiosk P156; kiosk Android |

**Nota:** scaffold E0 previo (brand LBC, Vitest) queda; dominio E1 en pausa hasta aprobación v2 + check HW.
