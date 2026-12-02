# turnos — Laboratorio Bioquímico Central

Sistema de gestión de turnos offline-first (Bertium).  
Servidor + turnero en **VYSE P156**; sala = cliente Android en la TV.

## Docs

- `docs/SPEC.md` — spec v2 (aprobar antes de más código)
- `docs/HARDWARE-CHECK.md` — validación live USB del P156 (30 días devolución)
- `docs/BRAND.md` — colores LBC
- `docs/PLAN.md` — orden de etapas
- `CLAUDE.md` — cómo correr / qué no tocar

## Dev (local)

```bash
npm install
npm test
```

Git solo local por ahora (sin `origin`). Push a GitHub más adelante.

## Estado

Scaffold E0 (brand + Vitest) en `main`.  
Spec v2 **aprobada**. Parar código de dominio hasta completar `docs/HARDWARE-CHECK.md` en el P156.
