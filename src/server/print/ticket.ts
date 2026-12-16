import {
  formatDateTime,
  normalizeForPrint,
  previewTicketText,
  wrapLines,
  type TicketColumns,
  type TicketData,
} from "../../shared/ticket-layout.js";

export {
  previewTicketText,
  type TicketColumns,
  type TicketData,
} from "../../shared/ticket-layout.js";

const ESC = 0x1b;
const GS = 0x1d;

/** P156 ICOD T58K2: sin cuchilla — margen para que el cliente rasgue sin comerse el texto. */
export const TICKET_FEED_TOP_LINES = 3;
export const TICKET_FEED_BOTTOM_LINES = 6;
/** GS ! n — 5× ancho y 5× alto (A-011 cabe en 58 mm / 32 cols). */
export const TICKET_NUMERO_SIZE = 0x44;

function encodeAscii(text: string): Uint8Array {
  return Buffer.from(normalizeForPrint(text), "ascii");
}

export function buildTicketEscPos(
  data: TicketData,
  columns: TicketColumns,
): Uint8Array {
  const leyenda = data.leyenda.slice(0, 120);
  const chunks: Uint8Array[] = [];

  const push = (...parts: Array<number | Uint8Array>) => {
    for (const p of parts) {
      if (typeof p === "number") chunks.push(Uint8Array.of(p));
      else chunks.push(p);
    }
  };

  // ESC @ init
  push(ESC, 0x40);
  // margen superior (corte/rasgado manual)
  push(encodeAscii("\n".repeat(TICKET_FEED_TOP_LINES)));
  // center
  push(ESC, 0x61, 0x01);

  for (const line of wrapLines(data.labNombre, columns)) {
    push(encodeAscii(line + "\n"));
  }

  push(encodeAscii("\n"));
  // GS ! — numero bien grande (5x); ~6 chars útiles en 32 cols
  push(GS, 0x21, TICKET_NUMERO_SIZE);
  const maxNumeroChars = columns === 32 ? 6 : 9;
  push(encodeAscii(data.numeroPublico.slice(0, maxNumeroChars) + "\n"));
  // normal size
  push(GS, 0x21, 0x00);

  push(encodeAscii(data.filaNombre.slice(0, columns) + "\n"));
  push(encodeAscii(formatDateTime(data.emitidoEn).slice(0, columns) + "\n"));
  push(
    encodeAscii(
      `Adelante: ${data.personasAdelante}`.slice(0, columns) + "\n",
    ),
  );
  push(encodeAscii("\n"));

  // left for leyenda
  push(ESC, 0x61, 0x00);
  for (const line of wrapLines(leyenda, columns)) {
    push(encodeAscii(line + "\n"));
  }

  // margen inferior; sin GS V (esta unidad no corta)
  push(encodeAscii("\n".repeat(TICKET_FEED_BOTTOM_LINES)));

  const total = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}
