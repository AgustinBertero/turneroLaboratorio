import { afterEach, beforeEach, describe, expect, it } from "vitest";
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
}

describe("Flujo Javier: letras compartidas + apellido + extracción", () => {
  let dbPath: string;
  let service: TurnosService;

  beforeEach(() => {
    dbPath = path.join(
      os.tmpdir(),
      `turnos-javier-${Date.now()}-${Math.random().toString(16).slice(2)}.sqlite`,
    );
    const db = openDatabase(dbPath);
    migrate(db);
    service = new TurnosService(
      db,
      new FakeClock(new Date("2026-03-15T10:00:00-03:00")),
    );
    service.seedFilasLaboratorio();
    service.seedBoxDemo();
  });

  afterEach(() => {
    service.close();
    for (const s of ["", "-wal", "-shm"]) {
      const p = dbPath + s;
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }
  });

  it("grupo A es una sola opcion en turnero y numera A-001…", () => {
    const filas = service.listFilasActivas({ soloTurnero: true });
    const grupoA = filas.find((f) => f.letra === "A")!;
    expect(filas.filter((f) => f.letra === "A")).toHaveLength(1);
    expect(grupoA.nombre).toContain("PAMI");
    const a = service.emitir(grupoA.id);
    const b = service.emitir(grupoA.id);
    expect(a.numeroPublico).toBe("A-001");
    expect(b.numeroPublico).toBe("A-002");
  });

  it("turnero no lista Extracción (X) y tiene 4 opciones", () => {
    const turnero = service.listFilasActivas({ soloTurnero: true });
    expect(turnero.some((f) => f.letra === "X")).toBe(false);
    expect(turnero).toHaveLength(4);
    expect(turnero.map((f) => f.letra).sort()).toEqual(["A", "B", "C", "D"]);
  });

  it("asigna apellido, envía a extracción y llama en box concreto", () => {
    const grupoA = service
      .listFilasActivas({ soloTurnero: true })
      .find((f) => f.letra === "A")!;
    const turno = service.emitir(grupoA.id);
    const sec = service.getBoxByToken("demo-sec-1")!;
    const llamado = service.llamarSiguiente(sec.id);
    expect(llamado?.id).toBe(turno.id);

    const conApellido = service.asignarApellido(turno.id, "Bertero");
    expect(conApellido.apellido).toBe("Bertero");

    const enExt = service.enviarAExtraccion(turno.id);
    expect(enExt.estado).toBe("esperando");
    expect(enExt.numeroPublico).toBe("A-001");
    expect(enExt.apellido).toBe("Bertero");

    const extBox = service.getBoxByToken("demo-ext-1")!;
    const llamadoExt = service.llamarTurnoEnBox(extBox.id, turno.id);
    expect(llamadoExt.estado).toBe("llamado");
    expect(llamadoExt.boxId).toBe(extBox.id);

    const sala = service.getSalaEstado();
    expect(sala.actual?.numeroPublico).toBe("A-001");
    expect(sala.actual?.apellido).toBe("Bertero");
    expect(sala.actual?.boxNombre).toBe("Extracción 1");
    expect(sala.actual?.boxTipo).toBe("extraccion");
  });

  it("seed crea 4 secretaría + 3 extracción (+ alias)", () => {
    const boxes = service.listBoxes();
    expect(boxes.filter((b) => b.tipo === "secretaria").length).toBeGreaterThanOrEqual(
      4,
    );
    expect(boxes.filter((b) => b.tipo === "extraccion")).toHaveLength(3);
  });
});
