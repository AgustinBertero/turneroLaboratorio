import { describe, expect, it } from "vitest";
import {
  TICKET_FEED_BOTTOM_LINES,
  TICKET_FEED_TOP_LINES,
  buildTicketEscPos,
  type TicketData,
} from "./ticket.js";

const sample: TicketData = {
  numeroPublico: "E-001",
  filaNombre: "Extraccion",
  emitidoEn: new Date("2026-03-15T10:05:00-03:00"),
  personasAdelante: 3,
  leyenda: "Aguarde a ser llamado en la pantalla. Gracias por su visita al laboratorio.",
  labNombre: "Laboratorio Bioquimico Central",
};

const CUT = Buffer.from([0x1d, 0x56]);

function countTrailingNewlines(buf: Buffer): number {
  let n = 0;
  for (let i = buf.length - 1; i >= 0; i--) {
    if (buf[i] !== 0x0a) break;
    n++;
  }
  return n;
}

describe("buildTicketEscPos", () => {
  it("snapshot ticket a 32 columnas con numero doble alto/ancho", () => {
    const bytes = buildTicketEscPos(sample, 32);
    expect(Buffer.from(bytes).toString("hex")).toMatchSnapshot();
    // GS ! 0x11 = double height + double width
    expect(Buffer.from(bytes).includes(Buffer.from([0x1d, 0x21, 0x11]))).toBe(true);
  });

  it("snapshot ticket a 48 columnas (config de ancho)", () => {
    const bytes = buildTicketEscPos(sample, 48);
    expect(Buffer.from(bytes).toString("hex")).toMatchSnapshot();
    expect(Buffer.from(bytes).includes(Buffer.from([0x1d, 0x21, 0x11]))).toBe(true);
  });

  it("deja margen arriba/abajo para corte manual y no envia cut", () => {
    const buf = Buffer.from(buildTicketEscPos(sample, 32));
    expect(buf.includes(CUT)).toBe(false);
    // ESC @ + feeds arriba antes del contenido centrado
    expect(buf.subarray(0, 2).equals(Buffer.from([0x1b, 0x40]))).toBe(true);
    const afterInit = buf.subarray(2, 2 + TICKET_FEED_TOP_LINES);
    expect(afterInit.equals(Buffer.alloc(TICKET_FEED_TOP_LINES, 0x0a))).toBe(true);
    expect(countTrailingNewlines(buf)).toBeGreaterThanOrEqual(TICKET_FEED_BOTTOM_LINES);
  });
});
