import { describe, expect, it } from "vitest";
import {
  TICKET_FEED_BOTTOM_LINES,
  TICKET_FEED_TOP_LINES,
  TICKET_NUMERO_SIZE,
  buildTicketEscPos,
  previewTicketText,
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
  it("snapshot ticket a 32 columnas con numero grande", () => {
    const bytes = buildTicketEscPos(sample, 32);
    expect(Buffer.from(bytes).toString("hex")).toMatchSnapshot();
    expect(
      Buffer.from(bytes).includes(Buffer.from([0x1d, 0x21, TICKET_NUMERO_SIZE])),
    ).toBe(true);
  });

  it("snapshot ticket a 48 columnas (config de ancho)", () => {
    const bytes = buildTicketEscPos(sample, 48);
    expect(Buffer.from(bytes).toString("hex")).toMatchSnapshot();
    expect(
      Buffer.from(bytes).includes(Buffer.from([0x1d, 0x21, TICKET_NUMERO_SIZE])),
    ).toBe(true);
  });

  it("numero tipo A-011 entra a 5x en 32 columnas", () => {
    const bytes = buildTicketEscPos({ ...sample, numeroPublico: "A-011" }, 32);
    const text = Buffer.from(bytes).toString("latin1");
    expect(text).toContain("A-011");
    expect(Buffer.from(bytes).includes(Buffer.from([0x1d, 0x21, 0x11]))).toBe(
      false,
    );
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

  it("previewTicketText muestra el ticket en texto a 32 columnas", () => {
    const text = previewTicketText(sample, 32);
    expect(text).toContain("E-001");
    expect(text).toContain("Extraccion");
    expect(text).toContain("15/03/2026");
    expect(text).toContain("Adelante: 3");
    const lines = text.split("\n");
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(32);
    expect(text).toMatchInlineSnapshot(`
      " Laboratorio Bioquimico Central

                   E-001
      Extraccion
      15/03/2026 10:05
      Adelante: 3

      Aguarde a ser llamado en la
      pantalla. Gracias por su visita
      al laboratorio."
    `);
  });

  it("previewTicketText respeta el ancho de 48 columnas", () => {
    const text = previewTicketText(sample, 48);
    const lines = text.split("\n");
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(48);
    expect(text).toMatchInlineSnapshot(`
      "         Laboratorio Bioquimico Central

                           E-001
      Extraccion
      15/03/2026 10:05
      Adelante: 3

      Aguarde a ser llamado en la pantalla. Gracias
      por su visita al laboratorio."
    `);
  });
});
