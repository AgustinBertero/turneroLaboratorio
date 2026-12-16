import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildApp } from "./app.js";
import type { EscPosPrinter } from "./print/printer.js";

class OkPrinter implements EscPosPrinter {
  async print(): Promise<void> {}
}

describe("API admin", () => {
  let dbPath: string;
  let backupDir: string;
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeEach(async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "turnos-admin-"));
    dbPath = path.join(root, "turnos.sqlite");
    backupDir = path.join(root, "backups");
    app = await buildApp({
      dbPath,
      backupDir,
      printer: new OkPrinter(),
      seedDefaults: true,
      adminPin: "123456",
    });
  });

  afterEach(async () => {
    await app.close();
    fs.rmSync(path.dirname(dbPath), { recursive: true, force: true });
  });

  it("rechaza admin sin PIN", async () => {
    const res = await app.inject({ method: "GET", url: "/api/admin/config" });
    expect(res.statusCode).toBe(401);
  });

  it("con PIN válido lee y actualiza config", async () => {
    const get = await app.inject({
      method: "GET",
      url: "/api/admin/config",
      headers: { "x-admin-pin": "123456" },
    });
    expect(get.statusCode).toBe(200);
    const cfg = get.json() as { leyenda: string; printerColumns: number };
    expect(cfg.printerColumns).toBe(32);

    const put = await app.inject({
      method: "PUT",
      url: "/api/admin/config",
      headers: { "x-admin-pin": "123456", "content-type": "application/json" },
      payload: {
        leyenda: "Nueva leyenda del laboratorio",
        printerColumns: 48,
      },
    });
    expect(put.statusCode).toBe(200);
    const updated = put.json() as { leyenda: string; printerColumns: number };
    expect(updated.leyenda).toBe("Nueva leyenda del laboratorio");
    expect(updated.printerColumns).toBe(48);
  });

  it("crea una fila nueva desde admin", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/admin/filas",
      headers: { "x-admin-pin": "123456", "content-type": "application/json" },
      payload: { letra: "X", nombre: "Rayos", preferencial: false },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json() as { fila: { letra: string; nombre: string } };
    expect(body.fila.letra).toBe("X");

    const list = await app.inject({ method: "GET", url: "/api/filas" });
    const filas = (list.json() as { filas: Array<{ letra: string }> }).filas;
    expect(filas.some((f) => f.letra === "X")).toBe(true);
  });

  it("GET stats del día no viene vacío tras emitir y atender", async () => {
    const filas = (
      await app.inject({ method: "GET", url: "/api/filas" })
    ).json() as { filas: Array<{ id: string; letra: string }> };
    const pami = filas.filas.find((f) => f.letra === "A")!;
    await app.inject({
      method: "POST",
      url: "/api/turnos",
      payload: { filaId: pami.id },
    });

    const boxes = await app.inject({
      method: "GET",
      url: "/api/admin/boxes",
      headers: { "x-admin-pin": "123456" },
    });
    expect(boxes.statusCode).toBe(200);
    const boxId = (
      boxes.json() as { boxes: Array<{ id: string; token: string; tipo: string }> }
    ).boxes.find((b) => b.tipo === "secretaria" && b.token === "demo-sec-1")!;

    await app.inject({
      method: "POST",
      url: `/api/boxes/${boxId.id}/llamar-siguiente`,
      headers: { "x-box-token": boxId.token },
    });
    await app.inject({
      method: "POST",
      url: `/api/boxes/${boxId.id}/atendido`,
      headers: { "x-box-token": boxId.token },
    });

    const stats = await app.inject({
      method: "GET",
      url: "/api/admin/stats",
      headers: { "x-admin-pin": "123456" },
    });
    expect(stats.statusCode).toBe(200);
    const body = stats.json() as {
      porFila: Array<{ letra: string; atendidos: number }>;
      totales: { atendidos: number };
    };
    expect(body.totales.atendidos).toBeGreaterThanOrEqual(1);
    expect(body.porFila.some((r) => r.letra === "A" && r.atendidos >= 1)).toBe(
      true,
    );
  });

  it("POST /api/admin/backups crea copia local y GET la lista", async () => {
    const create = await app.inject({
      method: "POST",
      url: "/api/admin/backups",
      headers: { "x-admin-pin": "123456" },
    });
    expect(create.statusCode).toBe(201);
    const created = create.json() as {
      backup: { fileName: string; bytes: number };
    };
    expect(created.backup.fileName).toMatch(/^turnos-.*\.sqlite$/);
    expect(created.backup.bytes).toBeGreaterThan(0);
    expect(fs.existsSync(path.join(backupDir, created.backup.fileName))).toBe(
      true,
    );

    const list = await app.inject({
      method: "GET",
      url: "/api/admin/backups",
      headers: { "x-admin-pin": "123456" },
    });
    expect(list.statusCode).toBe(200);
    const body = list.json() as {
      backups: Array<{ fileName: string; bytes: number }>;
    };
    expect(body.backups.some((b) => b.fileName === created.backup.fileName)).toBe(
      true,
    );
  });

  it("rechaza backups sin PIN", async () => {
    const res = await app.inject({ method: "GET", url: "/api/admin/backups" });
    expect(res.statusCode).toBe(401);
  });

  it("stats ampliadas: KPIs, llamados ahora, por fila/box y picos", async () => {
    const filas = (
      await app.inject({ method: "GET", url: "/api/filas" })
    ).json() as { filas: Array<{ id: string; letra: string }> };
    const a = filas.filas.find((f) => f.letra === "A")!;
    const b = filas.filas.find((f) => f.letra === "B")!;
    for (let i = 0; i < 2; i++) {
      await app.inject({
        method: "POST",
        url: "/api/turnos",
        payload: { filaId: a.id },
      });
    }
    await app.inject({
      method: "POST",
      url: "/api/turnos",
      payload: { filaId: b.id },
    });

    const boxes = await app.inject({
      method: "GET",
      url: "/api/admin/boxes",
      headers: { "x-admin-pin": "123456" },
    });
    const sec = (
      boxes.json() as { boxes: Array<{ id: string; token: string; tipo: string }> }
    ).boxes.find((x) => x.tipo === "secretaria" && x.token === "demo-sec-1")!;

    await app.inject({
      method: "POST",
      url: `/api/boxes/${sec.id}/llamar-siguiente`,
      headers: { "x-box-token": sec.token },
    });

    const enLlamado = await app.inject({
      method: "GET",
      url: "/api/admin/stats",
      headers: { "x-admin-pin": "123456" },
    });
    const s1 = enLlamado.json() as {
      totales: {
        enEsperaAhora: number;
        derivados: number;
        impresionFallida: number;
        tasaAusenciaPct: number;
      };
      llamadosAhora: Array<{ boxNombre: string; filaTipo: string }>;
      porFila: Array<{
        letra: string;
        esperandoAhora: number;
        esperaPromedioMin: number;
        atencionPromedioMin: number;
        emitidos: number;
      }>;
      porBox: Array<{
        nombre: string;
        tipo: string;
        llamados: number;
        atencionPromedioMin: number;
      }>;
      picosPorHora: Array<{
        hora: string;
        emitidos: number;
        llamados: number;
        atendidos: number;
      }>;
    };
    expect(s1.totales.enEsperaAhora).toBe(2);
    expect(s1.totales.derivados).toBe(0);
    expect(s1.totales.impresionFallida).toBe(0);
    expect(typeof s1.totales.tasaAusenciaPct).toBe("number");
    expect(s1.llamadosAhora).toHaveLength(1);
    expect(s1.llamadosAhora[0]!.boxNombre).toBe("Secretaría 1");
    const filaA = s1.porFila.find((r) => r.letra === "A")!;
    expect(filaA.emitidos).toBe(2);
    expect(filaA.esperandoAhora).toBe(1);
    expect(filaA.esperaPromedioMin).toBeGreaterThanOrEqual(0);
    expect(filaA.atencionPromedioMin).toBeGreaterThanOrEqual(0);
    const boxSec = s1.porBox.find((x) => x.nombre === "Secretaría 1")!;
    expect(boxSec.tipo).toBe("secretaria");
    expect(boxSec.llamados).toBe(1);
    expect(typeof boxSec.atencionPromedioMin).toBe("number");
    expect(s1.picosPorHora.length).toBeGreaterThanOrEqual(1);
    expect(s1.picosPorHora[0]!.emitidos).toBeGreaterThanOrEqual(1);

    await app.inject({
      method: "POST",
      url: `/api/boxes/${sec.id}/atendido`,
      headers: { "x-box-token": sec.token },
    });
    const fin = await app.inject({
      method: "GET",
      url: "/api/admin/stats",
      headers: { "x-admin-pin": "123456" },
    });
    const s2 = fin.json() as typeof s1;
    expect(s2.llamadosAhora).toHaveLength(0);
  });

  it("stats acepta fecha por query y rango de días", async () => {
    const fecha = await app.inject({
      method: "GET",
      url: "/api/admin/stats?fecha=2020-01-01",
      headers: { "x-admin-pin": "123456" },
    });
    expect(fecha.statusCode).toBe(200);
    const body = fecha.json() as { fecha: string; totales: { emitidos: number } };
    expect(body.fecha).toBe("2020-01-01");
    expect(body.totales.emitidos).toBe(0);

    const hoy = (
      await app.inject({
        method: "GET",
        url: "/api/admin/stats",
        headers: { "x-admin-pin": "123456" },
      })
    ).json() as { fecha: string };

    const rango = await app.inject({
      method: "GET",
      url: "/api/admin/stats/rango?dias=7",
      headers: { "x-admin-pin": "123456" },
    });
    expect(rango.statusCode).toBe(200);
    const r = rango.json() as {
      dias: Array<{
        fecha: string;
        emitidos: number;
        atendidos: number;
        picoHora: string | null;
        picoCantidad: number;
      }>;
    };
    expect(r.dias).toHaveLength(7);
    expect(r.dias[r.dias.length - 1]!.fecha).toBe(hoy.fecha);
    expect(r.dias[0]!.emitidos).toBe(0);
  });

  it("lista turnos del día con filtros y búsqueda", async () => {
    const filas = (
      await app.inject({ method: "GET", url: "/api/filas" })
    ).json() as { filas: Array<{ id: string; letra: string }> };
    const a = filas.filas.find((f) => f.letra === "A")!;
    const emitido = await app.inject({
      method: "POST",
      url: "/api/turnos",
      payload: { filaId: a.id },
    });
    const turno = (emitido.json() as { turno: { id: string; numeroPublico: string } })
      .turno;

    await app.inject({
      method: "PATCH",
      url: `/api/admin/turnos/${turno.id}/apellido`,
      headers: { "x-admin-pin": "123456", "content-type": "application/json" },
      payload: { apellido: "Pérez" },
    });

    const list = await app.inject({
      method: "GET",
      url: "/api/admin/turnos?q=perez&estado=esperando&fila=A",
      headers: { "x-admin-pin": "123456" },
    });
    expect(list.statusCode).toBe(200);
    const body = list.json() as {
      turnos: Array<{
        numeroPublico: string;
        apellido: string | null;
        filaLetra: string;
        estado: string;
        impreso: boolean;
      }>;
    };
    expect(body.turnos).toHaveLength(1);
    expect(body.turnos[0]!.numeroPublico).toBe(turno.numeroPublico);
    expect(body.turnos[0]!.filaLetra).toBe("A");

    const vacio = await app.inject({
      method: "GET",
      url: "/api/admin/turnos?q=inexistente",
      headers: { "x-admin-pin": "123456" },
    });
    expect((vacio.json() as { turnos: unknown[] }).turnos).toHaveLength(0);

    const sinPin = await app.inject({
      method: "GET",
      url: "/api/admin/turnos",
    });
    expect(sinPin.statusCode).toBe(401);
  });
});
