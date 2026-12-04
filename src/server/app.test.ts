import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildApp } from "./app.js";
import type { EscPosPrinter } from "./print/printer.js";

class OkPrinter implements EscPosPrinter {
  async print(): Promise<void> {}
}

class FailPrinter implements EscPosPrinter {
  async print(): Promise<void> {
    throw new Error("printer_timeout");
  }
}

describe("HTTP API turnero", () => {
  let dbPath: string;
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeEach(async () => {
    dbPath = path.join(os.tmpdir(), `turnos-api-${Date.now()}.sqlite`);
    app = await buildApp({
      dbPath,
      printer: new OkPrinter(),
      columns: 32,
      seedDefaults: true,
    });
  });

  afterEach(async () => {
    await app.close();
    for (const s of ["", "-wal", "-shm"]) {
      const p = dbPath + s;
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }
  });

  it("GET /api/theme expone colores de marca sin PIN", async () => {
    const res = await app.inject({ method: "GET", url: "/api/theme" });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { brandGreen: string; brandGrey: string };
    expect(body.brandGreen).toMatch(/^#/);
    expect(body.brandGrey).toMatch(/^#/);
  });

  it("GET /api/filas lista filas activas con letra y nombre", async () => {
    const res = await app.inject({ method: "GET", url: "/api/filas" });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { filas: Array<{ letra: string; nombre: string }> };
    expect(body.filas.map((f) => f.letra).sort()).toEqual([
      "A",
      "A",
      "A",
      "A",
      "B",
      "C",
      "D",
    ]);
    expect(body.filas.map((f) => f.nombre)).toContain("PAMI");
  });

  it("POST /api/turnos emite turno e imprime", async () => {
    const filas = (
      await app.inject({ method: "GET", url: "/api/filas" })
    ).json() as { filas: Array<{ id: string; letra: string; nombre: string }> };
    const fila = filas.filas.find((f) => f.nombre === "PAMI")!;

    const res = await app.inject({
      method: "POST",
      url: "/api/turnos",
      payload: { filaId: fila.id },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json() as {
      turno: { numeroPublico: string; impreso: boolean };
      printError: string | null;
    };
    expect(body.turno.numeroPublico).toBe("A-001");
    expect(body.turno.impreso).toBe(true);
    expect(body.printError).toBeNull();
  });

  it("POST /api/turnos con impresora caída igual emite y marca no impreso", async () => {
    await app.close();
    app = await buildApp({
      dbPath,
      printer: new FailPrinter(),
      columns: 32,
      seedDefaults: true,
    });

    const filas = (
      await app.inject({ method: "GET", url: "/api/filas" })
    ).json() as { filas: Array<{ id: string; letra: string; nombre: string }> };
    const fila = filas.filas.find((f) => f.nombre === "PAMI")!;

    const res = await app.inject({
      method: "POST",
      url: "/api/turnos",
      payload: { filaId: fila.id },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json() as {
      turno: { numeroPublico: string; impreso: boolean };
      printError: string | null;
    };
    expect(body.turno.numeroPublico).toBe("A-001");
    expect(body.turno.impreso).toBe(false);
    expect(body.printError).toBeTruthy();
  });
});
