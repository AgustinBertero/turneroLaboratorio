import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildApp } from "./app.js";
import type { EscPosPrinter } from "./print/printer.js";
import { TurnosService } from "./domain/turnos.js";
import { openDatabase } from "./db/open.js";

class OkPrinter implements EscPosPrinter {
  async print(): Promise<void> {}
}

describe("API llamador / box", () => {
  let dbPath: string;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let boxId: string;
  let boxToken: string;
  let filaE: string;
  let filaR: string;

  beforeEach(async () => {
    dbPath = path.join(os.tmpdir(), `turnos-box-${Date.now()}.sqlite`);
    app = await buildApp({
      dbPath,
      printer: new OkPrinter(),
      columns: 32,
      seedDefaults: true,
    });

    // seed box via domain (same db file; reopen briefly)
    await app.close();
    const db = openDatabase(dbPath);
    const svc = new TurnosService(db, { now: () => new Date() });
    const filas = svc.listFilasActivas({ soloTurnero: true });
    filaE = filas.find((f) => f.nombre === "PAMI")!.id;
    filaR = filas.find((f) => f.nombre === "Particulares")!.id;
    boxToken = "token-box-extraccion-test";
    boxId = svc.createBox({
      nombre: "Box 1",
      filaIds: [filaE, filaR],
      token: boxToken,
    });
    svc.emitir(filaE);
    svc.emitir(filaE);
    svc.close();

    app = await buildApp({
      dbPath,
      printer: new OkPrinter(),
      columns: 32,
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

  it("GET by-token resuelve el box", async () => {
    const res = await app.inject({
      method: "GET",
      url: `/api/boxes/by-token/${boxToken}`,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { box: { id: string; nombre: string } };
    expect(body.box.id).toBe(boxId);
    expect(body.box.nombre).toBe("Box 1");
  });

  it("POST llamar-siguiente con token llama un turno", async () => {
    const res = await app.inject({
      method: "POST",
      url: `/api/boxes/${boxId}/llamar-siguiente`,
      headers: { authorization: `Bearer ${boxToken}` },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { turno: { numeroPublico: string } | null };
    expect(body.turno?.numeroPublico).toBe("A-001");
  });

  it("POST llamar-siguiente sin token válido es 401 (botonera)", async () => {
    const res = await app.inject({
      method: "POST",
      url: `/api/boxes/${boxId}/llamar-siguiente`,
      headers: { authorization: "Bearer wrong" },
    });
    expect(res.statusCode).toBe(401);
  });

  it("POST llamar-siguiente tolera Content-Type json sin body", async () => {
    const res = await app.inject({
      method: "POST",
      url: `/api/boxes/${boxId}/llamar-siguiente`,
      headers: {
        "x-box-token": boxToken,
        "content-type": "application/json",
      },
      payload: "",
    });
    expect(res.statusCode).toBe(200);
  });

  it("atendido y resumen-dia cuentan", async () => {
    await app.inject({
      method: "POST",
      url: `/api/boxes/${boxId}/llamar-siguiente`,
      headers: { "x-box-token": boxToken },
    });
    const atendido = await app.inject({
      method: "POST",
      url: `/api/boxes/${boxId}/atendido`,
      headers: { "x-box-token": boxToken },
    });
    expect(atendido.statusCode).toBe(200);

    const resumen = await app.inject({
      method: "GET",
      url: `/api/boxes/${boxId}/resumen-dia`,
      headers: { "x-box-token": boxToken },
    });
    expect(resumen.statusCode).toBe(200);
    const body = resumen.json() as {
      atendidos: number;
      ausentes: number;
      derivados: number;
    };
    expect(body.atendidos).toBe(1);
  });

  it("derivar conserva numero y vuelve a espera", async () => {
    const llamado = await app.inject({
      method: "POST",
      url: `/api/boxes/${boxId}/llamar-siguiente`,
      headers: { "x-box-token": boxToken },
    });
    const turno = (llamado.json() as { turno: { id: string; numeroPublico: string } })
      .turno;

    const der = await app.inject({
      method: "POST",
      url: `/api/boxes/${boxId}/derivar`,
      headers: { "x-box-token": boxToken },
      payload: { filaIdDestino: filaR },
    });
    expect(der.statusCode).toBe(200);
    const body = der.json() as { turno: { numeroPublico: string; filaId: string; estado: string } };
    expect(body.turno.numeroPublico).toBe(turno.numeroPublico);
    expect(body.turno.filaId).toBe(filaR);
    expect(body.turno.estado).toBe("esperando");
  });
});
