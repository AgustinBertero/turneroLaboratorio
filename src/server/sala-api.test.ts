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

describe("API sala + WS", () => {
  let dbPath: string;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let boxId: string;
  let token: string;

  beforeEach(async () => {
    dbPath = path.join(os.tmpdir(), `turnos-sala-${Date.now()}.sqlite`);
    app = await buildApp({
      dbPath,
      printer: new OkPrinter(),
      seedDefaults: true,
    });
    await app.close();

    const db = openDatabase(dbPath);
    const svc = new TurnosService(db, { now: () => new Date() });
    const filas = svc.listFilasActivas({ soloTurnero: true });
    const pami = filas.find((f) => f.letra === "A")!.id;
    token = "tok-sala";
    boxId = svc.createBox({
      nombre: "Box 2",
      filaIds: filas.map((f) => f.id),
      token,
    });
    svc.emitir(pami);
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

  it("GET /api/sala/estado refleja llamado actual y recientes", async () => {
    await app.inject({
      method: "POST",
      url: `/api/boxes/${boxId}/llamar-siguiente`,
      headers: { "x-box-token": token },
    });

    const res = await app.inject({ method: "GET", url: "/api/sala/estado" });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      actual: {
        numeroPublico: string;
        boxNombre: string;
        boxTipo: string;
        audioUrl?: string | null;
      } | null;
      recientes: Array<{ numeroPublico: string }>;
    };
    expect(body.actual?.numeroPublico).toBe("A-001");
    expect(body.actual?.boxNombre).toBe("Box 2");
    expect(body.actual?.boxTipo).toBe("secretaria");
    expect(body.actual?.audioUrl).toMatch(
      /^\/api\/sala\/anuncio\/[a-f0-9]{16}\.wav$/,
    );
    const audio = await app.inject({
      method: "GET",
      url: body.actual!.audioUrl!,
    });
    expect(audio.statusCode).toBe(200);
    expect(audio.headers["content-type"]).toMatch(/audio\/wav/);
  });

  it("GET /api/sala/estado?tipo= filtra por box", async () => {
    await app.inject({
      method: "POST",
      url: `/api/boxes/${boxId}/llamar-siguiente`,
      headers: { "x-box-token": token },
    });

    const sec = await app.inject({
      method: "GET",
      url: "/api/sala/estado?tipo=secretaria",
    });
    expect(sec.statusCode).toBe(200);
    expect(sec.json().actual?.numeroPublico).toBe("A-001");

    const ext = await app.inject({
      method: "GET",
      url: "/api/sala/estado?tipo=extraccion",
    });
    expect(ext.statusCode).toBe(200);
    expect(ext.json().actual).toBeNull();
  });
});
