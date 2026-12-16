import { describe, expect, it } from "vitest";
import { rangoToCsv } from "./dashboard-csv.js";

describe("rangoToCsv", () => {
  it("arma header y filas del histórico", () => {
    const csv = rangoToCsv([
      {
        fecha: "2026-12-16",
        emitidos: 12,
        atendidos: 9,
        ausentes: 1,
        esperaPromedioMin: 4.5,
        atencionPromedioMin: 6.25,
        picoHora: "09",
        picoCantidad: 5,
      },
    ]);
    expect(csv).toBe(
      "fecha,emitidos,atendidos,ausentes,espera_prom_min,atencion_prom_min,pico_hora,pico_cantidad\n" +
        "2026-12-16,12,9,1,4.5,6.25,09,5",
    );
  });

  it("usa vacío cuando no hay pico", () => {
    const csv = rangoToCsv([
      {
        fecha: "2026-12-15",
        emitidos: 0,
        atendidos: 0,
        ausentes: 0,
        esperaPromedioMin: 0,
        atencionPromedioMin: 0,
        picoHora: null,
        picoCantidad: 0,
      },
    ]);
    expect(csv.split("\n")[1]).toBe("2026-12-15,0,0,0,0,0,,0");
  });
});
