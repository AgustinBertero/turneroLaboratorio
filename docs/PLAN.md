# Plan de ejecución — turnos v1 (spec v2 hardware)

Base: `docs/SPEC.md` (aprobada v2) + `docs/HARDWARE-CHECK.md`.

**Stop gate:** correr HARDWARE-CHECK en P156 → recién etapa 1.

Cada etapa = `wt new <slug>` + rama ≠ `main`. TDD. Sin afirmar verde sin salida de tests.

| # | Etapa | Hecho cuando |
|---|--------|--------------|
| 0 | Hardware check | Bitácora en HARDWARE-CHECK completa; decisión seguir/devolver |
| 1 | Núcleo dominio | Tests 1–4 verdes (numeración, concurrencia, preferencial, derivar) |
| 2 | Impresión | Tests 5–7 (snap 32, snap 48, timeout → no impreso); `EscPosUsb` + `EscPosNetwork` |
| 3 | Turnero | UI localhost liviana; PIN; emite+print |
| 4 | Llamador | Mobile first; flujo box + test botonera (11) |
| 5 | Sala | Voz + SW cache; autoplay doc/implementado; test 9–10 |
| 6 | Admin + stats | PIN, CRUD, ancho 32/48, stats |
| 7 | Outbox + backup | Test 8; backup nocturno cifrado |
| 8 | Deploy | `DEPLOY.md`; systemd; kiosk P156; kiosk Android |

**Nota:** scaffold E0 previo (brand LBC, Vitest) queda; dominio E1 en pausa hasta aprobación v2 + check HW.
