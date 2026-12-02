/**
 * Proceso único del laboratorio (Fastify + estáticos + WS).
 * E0: placeholder — API real en E3.
 */
import { APP_DEFAULTS } from "../shared/defaults.js";
import { LBC_BRAND } from "../shared/brand.js";

const port = Number(process.env.PORT ?? APP_DEFAULTS.port);

console.log(
  `${LBC_BRAND.shortName} turnos — scaffold E0 (sin HTTP aún). Puerto previsto: ${port}. TZ=${APP_DEFAULTS.timezone}`,
);
