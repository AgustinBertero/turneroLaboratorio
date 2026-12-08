import type { SalaSnapshot } from "./ws-reconnect.js";

export type SalaVista = "todas" | "secretaria" | "extraccion";

export function salaVistaFromPath(pathname: string): SalaVista {
  const parts = pathname.split("/").filter(Boolean);
  // /sala/secretaria/ | /sala/extraccion/ | /sala/
  if (parts[0] !== "sala") return "todas";
  if (parts[1] === "secretaria") return "secretaria";
  if (parts[1] === "extraccion") return "extraccion";
  return "todas";
}

export function filterSalaSnapshot(
  snap: SalaSnapshot,
  vista: SalaVista,
): SalaSnapshot {
  if (vista === "todas") return snap;
  const actual =
    snap.actual?.boxTipo === vista ? snap.actual : null;
  const recientes = snap.recientes.filter((r) => r.boxTipo === vista);
  return { actual, recientes };
}

export function tituloSalaVista(vista: SalaVista): string {
  if (vista === "secretaria") return "Secretaría";
  if (vista === "extraccion") return "Extracción";
  return "Sala de espera";
}
