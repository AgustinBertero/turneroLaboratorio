import { describe, expect, it, beforeEach, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDatabase } from "../db/open.js";
import { migrate } from "../db/migrate.js";
import { TurnosService, type Clock } from "./turnos.js";

class FakeClock implements Clock {
  constructor(private current: Date) {}
  now(): Date {
    return new Date(this.current);
  }
  set(d: Date) {
    this.current = d;
  }
}

function tmpDbPath(): string {
  return path.join(
    os.tmpdir(),
    `turnos-e1-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.sqlite`,
  );
}

describe("TurnosService dominio", () => {
  let dbPath: string;
  let clock: FakeClock;
  let service: TurnosService;
  let filaE: string;
  let filaP: string;
  let filaR: string;
  let boxAll: string;
  let boxExtraccion: string;

  beforeEach(() => {
    dbPath = tmpDbPath();
    const db = openDatabase(dbPath);
    migrate(db);
    clock = new FakeClock(new Date("2026-03-15T10:00:00-03:00"));
    service = new TurnosService(db, clock);

    filaE = service.createFila({ letra: "E", nombre: "Extracción", preferencial: false });
    filaR = service.createFila({ letra: "R", nombre: "Entrega", preferencial: false });
    filaP = service.createFila({ letra: "P", nombre: "Preferencial", preferencial: true });
    boxAll = service.createBox({
      nombre: "Box 1",
      filaIds: [filaE, filaR, filaP],
    });
    boxExtraccion = service.createBox({
      nombre: "Box 2",
      filaIds: [filaE],
    });
  });

  afterEach(() => {
    service.close();
    for (const suffix of ["", "-wal", "-shm"]) {
      const p = dbPath + suffix;
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }
  });

  it("numera por fila, no saltea, y resetea a las 00:00", () => {
    const a = service.emitir(filaE);
    const b = service.emitir(filaE);
    const r = service.emitir(filaR);

    expect(a.numeroPublico).toBe("E-001");
    expect(b.numeroPublico).toBe("E-002");
    expect(r.numeroPublico).toBe("R-001");

    clock.set(new Date("2026-03-16T00:00:30-03:00"));
    const nextDay = service.emitir(filaE);
    expect(nextDay.numeroPublico).toBe("E-001");
  });

  it("dos llamadas concurrentes desde boxes distintos no entregan el mismo turno", async () => {
    service.emitir(filaE);
    service.emitir(filaE);

    const db2 = openDatabase(dbPath);
    const service2 = new TurnosService(db2, clock);

    const [c1, c2] = await Promise.all([
      Promise.resolve().then(() => service.llamarSiguiente(boxAll)),
      Promise.resolve().then(() => service2.llamarSiguiente(boxExtraccion)),
    ]);

    expect(c1).not.toBeNull();
    expect(c2).not.toBeNull();
    expect(c1!.id).not.toBe(c2!.id);
    expect(new Set([c1!.numeroPublico, c2!.numeroPublico])).toEqual(
      new Set(["E-001", "E-002"]),
    );

    service2.close();
  });

  it("con preferencial esperando, el siguiente es ese aunque haya llegado después", () => {
    service.emitir(filaE); // E-001 primero
    service.emitir(filaP); // P-001 después

    const llamado = service.llamarSiguiente(boxAll);
    expect(llamado?.numeroPublico).toBe("P-001");
  });

  it("derivar conserva el número original del paciente", () => {
    const t = service.emitir(filaE);
    expect(t.numeroPublico).toBe("E-001");

    const llamado = service.llamarSiguiente(boxAll);
    expect(llamado?.id).toBe(t.id);

    const derivado = service.derivar(t.id, filaR);
    expect(derivado.numeroPublico).toBe("E-001");
    expect(derivado.filaId).toBe(filaR);
    expect(derivado.estado).toBe("esperando");
  });
});
