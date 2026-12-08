import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildApp } from "./app.js";
import type { EscPosPrinter } from "./print/printer.js";
import { openDatabase } from "./db/open.js";
import { TurnosService } from "./domain/turnos.js";

class OkPrinter implements EscPosPrinter {
  async print(): Promise<void> {}
}

describe("API área extracción", () => {
  let dbPath: string;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let extBoxId: string;
  let secBoxId: string;
  let filaX: string;

  beforeEach(async () => {
    dbPath = path.join(os.tmpdir(), `turnos-area-${Date.now()}.sqlite`);
    app = await buildApp({
      dbPath,
      printer: new OkPrinter(),
      seedDefaults: true,
    });
    await app.close();

    const db = openDatabase(dbPath);
    const svc = new TurnosService(db, { now: () => new Date() });
    extBoxId = svc.listBoxesByTipo("extraccion")[0]!.id;
    secBoxId = svc.listBoxesByTipo("secretaria")[0]!.id;
    filaX = svc.getFilaExtraccionId()!;
    svc.emitir(filaX);
    svc.close();

    app = await buildApp({
      dbPath,
      printer: new OkPrinter(),
      seedDefaults: false,
    });
  });

  afterEach(async () => {
    await app.close();
    for (const s of ["", "-wal", "-shm"]) {
      const p = dbPath + s;
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }
  });

  it("GET /api/areas/by-token/demo-ext lista boxes de extracción", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/areas/by-token/demo-ext",
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      area: { tipo: string; nombre: string };
      boxes: Array<{ id: string; nombre: string }>;
    };
    expect(body.area.tipo).toBe("extraccion");
    expect(body.boxes.length).toBeGreaterThanOrEqual(3);
  });

  it("token demo-ext puede llamar en un box de extracción", async () => {
    const res = await app.inject({
      method: "POST",
      url: `/api/boxes/${extBoxId}/llamar-siguiente`,
      headers: { "x-box-token": "demo-ext" },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { turno: { numeroPublico: string } | null };
    expect(body.turno?.numeroPublico).toMatch(/^X-/);
  });

  it("demo-ext no opera un box de secretaría", async () => {
    const res = await app.inject({
      method: "POST",
      url: `/api/boxes/${secBoxId}/llamar-siguiente`,
      headers: { "x-box-token": "demo-ext" },
    });
    expect(res.statusCode).toBe(401);
  });
});
