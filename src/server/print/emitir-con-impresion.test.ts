import { describe, expect, it, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDatabase } from "../db/open.js";
import { migrate } from "../db/migrate.js";
import { TurnosService, type Clock } from "../domain/turnos.js";
import { emitirConImpresion } from "./emitir-con-impresion.js";
import type { EscPosPrinter } from "./printer.js";

class FakeClock implements Clock {
  constructor(private current: Date) {}
  now(): Date {
    return new Date(this.current);
  }
}

class TimeoutPrinter implements EscPosPrinter {
  async print(_bytes: Uint8Array): Promise<void> {
    throw new Error("printer_timeout");
  }
}

class OkPrinter implements EscPosPrinter {
  last: Uint8Array | null = null;
  async print(bytes: Uint8Array): Promise<void> {
    this.last = bytes;
  }
}

describe("emitirConImpresion", () => {
  let dbPath: string;
  let service: TurnosService;
  let filaE: string;

  beforeEach(() => {
    dbPath = path.join(os.tmpdir(), `turnos-print-${Date.now()}.sqlite`);
    const db = openDatabase(dbPath);
    migrate(db);
    service = new TurnosService(db, new FakeClock(new Date("2026-03-15T10:00:00-03:00")));
    filaE = service.createFila({ letra: "E", nombre: "Extraccion", preferencial: false });
  });

  afterEach(() => {
    service.close();
    for (const s of ["", "-wal", "-shm"]) {
      const p = dbPath + s;
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }
  });

  it("si la impresora no responde, el turno se emite igual marcado no impreso", async () => {
    const result = await emitirConImpresion({
      service,
      filaId: filaE,
      printer: new TimeoutPrinter(),
      columns: 32,
      personasAdelante: 0,
      leyenda: "Leyenda test",
      labNombre: "LBC",
    });

    expect(result.turno.numeroPublico).toBe("E-001");
    expect(result.turno.impreso).toBe(false);
    expect(result.printError).toBe("printer_timeout");
  });

  it("si imprime OK, marca impreso=true", async () => {
    const printer = new OkPrinter();
    const result = await emitirConImpresion({
      service,
      filaId: filaE,
      printer,
      columns: 32,
      personasAdelante: 0,
      leyenda: "Leyenda test",
      labNombre: "LBC",
    });

    expect(result.turno.impreso).toBe(true);
    expect(result.printError).toBeNull();
    expect(printer.last).not.toBeNull();
  });
});
