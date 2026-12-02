import { describe, expect, it } from "vitest";
import { buildTicketEscPos, type TicketData } from "./ticket.js";

const sample: TicketData = {
  numeroPublico: "E-001",
  filaNombre: "Extraccion",
  emitidoEn: new Date("2026-03-15T10:05:00-03:00"),
  personasAdelante: 3,
  leyenda: "Aguarde a ser llamado en la pantalla. Gracias por su visita al laboratorio.",
  labNombre: "Laboratorio Bioquimico Central",
};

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
});
