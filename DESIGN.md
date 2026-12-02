# Design system — turnos LBC

<!-- impeccable:design-schema 1 -->

## World

**Clínica de mostrador, luz fluorescente, toque con el dedo.** Restrained: neutros claros + acento verde LBC. Sin “SaaS púrpura”, sin glass, sin blur (iGPU HD 3000).

## Color

| Token | Hex | Rol |
|-------|-----|-----|
| `--brand` | `#008838` | CTA / filas / foco |
| `--brand-ink` | `#FFFFFF` | Texto sobre brand |
| `--grey` | `#989898` | Secundario / meta |
| `--bg` | `#F4F6F4` | Fondo sala/turnero (tinte frío-verdoso mínimo) |
| `--surface` | `#FFFFFF` | Botones / paneles |
| `--ink` | `#121512` | Texto principal |
| `--danger` | `#B42318` | Error discreto |
| `--border` | `#D0D5D0` | Bordes 1px |

## Type

- Familia: **Atkinson Hyperlegible** (accesibilidad / adultos mayores), self-hosted en `web/public/fonts/`.
- Escala Operate fija (rem): label 1rem, botón 1.5–2rem, número mostrado 4–6rem.
- Tracking ≥ -0.02em. Sin display serif.

## Shape & depth

- Bordes 1px `var(--border)` o `var(--brand)`.
- Radio botones turnero: 12px. Sin sombras compuestas; como mucho `0 1px 0` sutil.
- Nada de WebGL, backdrop-filter, layout transitions pesadas.

## Motion

- Solo lo necesario: fade/opacity del número 3s (opacity, ~150–200ms). Cero animaciones de layout.

## Surfaces

- **Turnero:** Operate — una composición: logo chico + grilla de trámites a pantalla completa.
- **Llamador / admin / sala:** heredan este mundo; sala prioriza número gigante + contraste.
