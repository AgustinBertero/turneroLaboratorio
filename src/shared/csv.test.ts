import { describe, expect, it } from "vitest";
import { turnosToCsv, type CsvTurno } from "./csv.js";

describe("turnosToCsv", () => {
  it("arma header y fila con comillas cuando hace falta", () => {
    const rows: CsvTurno[] = [
      {
        numeroPublico: "A-001",
        apellido: "Pérez, Ana",
        filaLetra: "A",
        boxNombre: "Secretaría 1",
        estado: "atendido",
        emitidoEn: "2026-12-08T12:00:00.000Z",
        llamadoEn: "2026-12-08T12:02:00.000Z",
        cerradoEn: "2026-12-08T12:05:00.000Z",
        impreso: true,
      },
      {
        numeroPublico: "B-002",
        apellido: null,
        filaLetra: "B",
        boxNombre: null,
        estado: "esperando",
        emitidoEn: "2026-12-08T12:10:00.000Z",
        llamadoEn: null,
        cerradoEn: null,
        impreso: false,
      },
    ];
    const csv = turnosToCsv(rows);
    const lines = csv.split("\n");
    expect(lines[0]).toBe(
      "numero,apellido,fila,box,estado,emitido,llamado,cerrado,impreso",
    );
    expect(lines[1]).toBe(
      'A-001,"Pérez, Ana",A,Secretaría 1,atendido,2026-12-08T12:00:00.000Z,2026-12-08T12:02:00.000Z,2026-12-08T12:05:00.000Z,si',
    );
    expect(lines[2]).toBe(
      "B-002,,B,,esperando,2026-12-08T12:10:00.000Z,,,no",
    );
  });

  it("escapa comillas dobles", () => {
    const csv = turnosToCsv([
      {
        numeroPublico: "A-003",
        apellido: 'D"Angelo',
        filaLetra: "A",
        boxNombre: null,
        estado: "ausente",
        emitidoEn: "2026-12-08T12:00:00.000Z",
        llamadoEn: null,
        cerradoEn: null,
        impreso: true,
      },
    ]);
    expect(csv.split("\n")[1]).toContain('"D""Angelo"');
  });
});
