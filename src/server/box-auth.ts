import type { FastifyRequest } from "fastify";
import { resolveAreaToken } from "./area-tokens.js";
import type { TurnosService } from "./domain/turnos.js";

export function extractBoxToken(req: FastifyRequest): string | null {
  const header = req.headers["x-box-token"];
  if (typeof header === "string" && header.trim()) return header.trim();
  const auth = req.headers.authorization;
  if (typeof auth === "string" && auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  return null;
}

export function assertBoxToken(
  service: TurnosService,
  boxId: string,
  token: string | null,
): { ok: true } | { ok: false; status: 401 | 404; code: string; message: string } {
  const box = service.getBox(boxId);
  if (!box) {
    return { ok: false, status: 404, code: "box_inexistente", message: "Box no encontrado" };
  }
  if (token && token === box.token) {
    return { ok: true };
  }
  // Token de área (ej. demo-ext): puede operar cualquier box del mismo tipo
  const area = resolveAreaToken(token);
  if (area && area.tipo === box.tipo) {
    return { ok: true };
  }
  return { ok: false, status: 401, code: "token_invalido", message: "Token inválido" };
}
