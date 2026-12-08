import type { BoxTipo } from "./domain/turnos.js";

/** Tokens de área (un llamador controla todos los boxes de ese tipo). */
const AREA_TOKENS: Record<string, { tipo: BoxTipo; nombre: string }> = {
  "demo-ext": { tipo: "extraccion", nombre: "Extracción" },
};

export function resolveAreaToken(
  token: string | null,
): { tipo: BoxTipo; nombre: string } | null {
  if (!token) return null;
  return AREA_TOKENS[token] ?? null;
}

export function listAreaTokens(): Array<{
  token: string;
  tipo: BoxTipo;
  nombre: string;
}> {
  return Object.entries(AREA_TOKENS).map(([token, v]) => ({
    token,
    tipo: v.tipo,
    nombre: v.nombre,
  }));
}
