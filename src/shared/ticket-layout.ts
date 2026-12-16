import { APP_DEFAULTS } from "./defaults.js";

export type TicketColumns = 32 | 48;

export type TicketData = {
  numeroPublico: string;
  filaNombre: string;
  emitidoEn: Date;
  personasAdelante: number;
  leyenda: string;
  labNombre: string;
};

export function normalizeForPrint(text: string): string {
  // ESC/POS tickets: ASCII/latin1 safe chars; strip accents for printer reliability.
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\x20-\x7E\n]/g, "?");
}

export function wrapLines(text: string, width: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if (!cur) {
      cur = w.slice(0, width);
      if (w.length > width) {
        lines.push(cur);
        let rest = w.slice(width);
        while (rest.length > width) {
          lines.push(rest.slice(0, width));
          rest = rest.slice(width);
        }
        cur = rest;
      }
      continue;
    }
    if (`${cur} ${w}`.length <= width) {
      cur = `${cur} ${w}`;
    } else {
      lines.push(cur);
      cur = w.slice(0, width);
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

export function formatDateTime(
  d: Date,
  timeZone = APP_DEFAULTS.timezone,
): string {
  const fecha = new Intl.DateTimeFormat("es-AR", {
    timeZone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(d);
  const hora = new Intl.DateTimeFormat("es-AR", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
  return `${fecha} ${hora}`;
}

function centerLine(text: string, width: number): string {
  if (text.length >= width) return text.slice(0, width);
  const pad = Math.floor((width - text.length) / 2);
  return " ".repeat(pad) + text;
}

/**
 * Vista previa en texto plano del ticket (misma lógica de columnas que ESC/POS)
 * para mostrar en el admin sin gastar papel.
 */
export function previewTicketText(
  data: TicketData,
  columns: TicketColumns,
): string {
  const lines: string[] = [];
  const lab = normalizeForPrint(data.labNombre);
  for (const line of wrapLines(lab, columns)) {
    lines.push(centerLine(line, columns));
  }
  lines.push("");
  const maxNumeroChars = columns === 32 ? 6 : 9;
  lines.push(
    centerLine(
      normalizeForPrint(data.numeroPublico).slice(0, maxNumeroChars),
      columns,
    ),
  );
  lines.push(normalizeForPrint(data.filaNombre).slice(0, columns));
  lines.push(
    normalizeForPrint(formatDateTime(data.emitidoEn)).slice(0, columns),
  );
  lines.push(`Adelante: ${data.personasAdelante}`.slice(0, columns));
  lines.push("");
  const leyenda = normalizeForPrint(data.leyenda.slice(0, 120));
  for (const line of wrapLines(leyenda, columns)) lines.push(line);
  return lines.join("\n");
}
