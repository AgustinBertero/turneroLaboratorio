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

  it("CRUD filas: lista admin, crea, edita, desactiva y protege X", async () => {
    const create = await app.inject({
      method: "POST",
      url: "/api/admin/filas",
      headers: { "x-admin-pin": "123456", "content-type": "application/json" },
      payload: { letra: "Y", nombre: "Rayos", preferencial: true, orden: 9 },
    });
    expect(create.statusCode).toBe(201);
    const filaId = (create.json() as { fila: { id: string } }).fila.id;

    const list = await app.inject({
      method: "GET",
      url: "/api/admin/filas",
      headers: { "x-admin-pin": "123456" },
    });
    expect(list.statusCode).toBe(200);
    const filas = (list.json() as {
      filas: Array<{
        id: string;
        letra: string;
        nombre: string;
        preferencial: boolean;
        activa: boolean;
        visibleTurnero: boolean;
      }>;
    }).filas;
    const y = filas.find((f) => f.id === filaId)!;
    expect(y.nombre).toBe("Rayos");
    expect(y.preferencial).toBe(true);
    expect(y.activa).toBe(true);
    // incluye la fila interna X (oculta en turnero)
    const x = filas.find((f) => f.letra === "X");
    expect(x?.visibleTurnero).toBe(false);

    const patch = await app.inject({
      method: "PATCH",
      url: `/api/admin/filas/${filaId}`,
      headers: { "x-admin-pin": "123456", "content-type": "application/json" },
      payload: { nombre: "Rayos X", preferencial: false },
    });
    expect(patch.statusCode).toBe(200);

    const del = await app.inject({
      method: "DELETE",
      url: `/api/admin/filas/${filaId}`,
      headers: { "x-admin-pin": "123456" },
    });
    expect(del.statusCode).toBe(200);

    const after = await app.inject({
      method: "GET",
      url: "/api/admin/filas",
      headers: { "x-admin-pin": "123456" },
    });
    const yAfter = (after.json() as { filas: Array<{ id: string; nombre: string; preferencial: boolean; activa: boolean }> })
      .filas.find((f) => f.id === filaId)!;
    expect(yAfter.nombre).toBe("Rayos X");
    expect(yAfter.preferencial).toBe(false);
    expect(yAfter.activa).toBe(false);

    const xRow = (after.json() as { filas: Array<{ id: string; letra: string }> })
      .filas.find((f) => f.letra === "X")!;
    const delX = await app.inject({
      method: "DELETE",
      url: `/api/admin/filas/${xRow.id}`,
      headers: { "x-admin-pin": "123456" },
    });
    expect(delX.statusCode).toBe(400);

    const sinPin = await app.inject({ method: "GET", url: "/api/admin/filas" });
    expect(sinPin.statusCode).toBe(401);
  });

  it("CRUD boxes: crea con tipo y filas, edita, desactiva", async () => {
    const filas = (
      await app.inject({
        method: "GET",
        url: "/api/admin/filas",
        headers: { "x-admin-pin": "123456" },
      })
    ).json() as { filas: Array<{ id: string; letra: string }> };
    const filaA = filas.filas.find((f) => f.letra === "A")!;

    const create = await app.inject({
      method: "POST",
      url: "/api/admin/boxes",
      headers: { "x-admin-pin": "123456", "content-type": "application/json" },
      payload: { nombre: "Extracción 9", tipo: "extraccion", filaIds: [filaA.id] },
    });
    expect(create.statusCode).toBe(201);
    const box = (create.json() as {
      box: { id: string; token: string; tipo: string; filaIds: string[] };
    }).box;
    expect(box.tipo).toBe("extraccion");
    expect(box.filaIds).toEqual([filaA.id]);

    const patch = await app.inject({
      method: "PATCH",
      url: `/api/admin/boxes/${box.id}`,
      headers: { "x-admin-pin": "123456", "content-type": "application/json" },
      payload: { nombre: "Extracción 10", tipo: "secretaria" },
    });
    expect(patch.statusCode).toBe(200);

    const list = await app.inject({
      method: "GET",
      url: "/api/admin/boxes",
      headers: { "x-admin-pin": "123456" },
    });
    const boxes = (list.json() as {
      boxes: Array<{
        id: string;
        nombre: string;
        tipo: string;
        activo: boolean;
        filaIds: string[];
      }>;
    }).boxes;
    const edited = boxes.find((b) => b.id === box.id)!;
    expect(edited.nombre).toBe("Extracción 10");
    expect(edited.tipo).toBe("secretaria");
    expect(edited.activo).toBe(true);

    const del = await app.inject({
      method: "DELETE",
      url: `/api/admin/boxes/${box.id}`,
      headers: { "x-admin-pin": "123456" },
    });
    expect(del.statusCode).toBe(200);

    const after = await app.inject({
      method: "GET",
      url: "/api/admin/boxes",
      headers: { "x-admin-pin": "123456" },
    });
    const inactive = (after.json() as { boxes: Array<{ id: string; activo: boolean }> })
      .boxes.find((b) => b.id === box.id)!;
    expect(inactive.activo).toBe(false);

    const byToken = await app.inject({
      method: "GET",
      url: `/api/boxes/by-token/${box.token}`,
    });
    expect(byToken.statusCode).toBe(404);

    const badTipo = await app.inject({
      method: "POST",
      url: "/api/admin/boxes",
      headers: { "x-admin-pin": "123456", "content-type": "application/json" },
      payload: { nombre: "Raro", tipo: "otro" },
    });
    expect(badTipo.statusCode).toBe(400);
  });

  it("PUT config con adminPin cambia el PIN y rechaza el anterior", async () => {
    const change = await app.inject({
      method: "PUT",
      url: "/api/admin/config",
      headers: { "x-admin-pin": "123456", "content-type": "application/json" },
      payload: { adminPin: "654321" },
    });
    expect(change.statusCode).toBe(200);

    const oldPin = await app.inject({
      method: "GET",
      url: "/api/admin/config",
      headers: { "x-admin-pin": "123456" },
    });
    expect(oldPin.statusCode).toBe(401);

    const newPin = await app.inject({
      method: "GET",
      url: "/api/admin/config",
      headers: { "x-admin-pin": "654321" },
    });
    expect(newPin.statusCode).toBe(200);

    const short = await app.inject({
      method: "PUT",
      url: "/api/admin/config",
      headers: { "x-admin-pin": "654321", "content-type": "application/json" },
      payload: { adminPin: "12" },
    });
    expect(short.statusCode).toBe(400);
  });

  it("lista turnos por rango desde/hasta", async () => {
    const filas = (
      await app.inject({ method: "GET", url: "/api/filas" })
    ).json() as { filas: Array<{ id: string; letra: string }> };
    const a = filas.filas.find((f) => f.letra === "A")!;
    await app.inject({
      method: "POST",
      url: "/api/turnos",
      payload: { filaId: a.id },
    });

    const hoy = (
      await app.inject({
        method: "GET",
        url: "/api/admin/stats",
        headers: { "x-admin-pin": "123456" },
      })
    ).json() as { fecha: string };

    const enRango = await app.inject({
      method: "GET",
      url: `/api/admin/turnos?desde=2020-01-01&hasta=${hoy.fecha}`,
      headers: { "x-admin-pin": "123456" },
    });
    expect(enRango.statusCode).toBe(200);
    expect((enRango.json() as { turnos: unknown[] }).turnos).toHaveLength(1);

    const fuera = await app.inject({
      method: "GET",
      url: "/api/admin/turnos?desde=2020-01-01&hasta=2020-01-02",
      headers: { "x-admin-pin": "123456" },
    });
    expect((fuera.json() as { turnos: unknown[] }).turnos).toHaveLength(0);

    const soloDesde = await app.inject({
      method: "GET",
      url: `/api/admin/turnos?desde=${hoy.fecha}`,
      headers: { "x-admin-pin": "123456" },
    });
    expect((soloDesde.json() as { turnos: unknown[] }).turnos).toHaveLength(1);

    const mala = await app.inject({
      method: "GET",
      url: "/api/admin/turnos?desde=12/12/2026",
      headers: { "x-admin-pin": "123456" },
    });
    expect(mala.statusCode).toBe(400);
  });

  it("stats principales aceptan rango desde/hasta", async () => {
    const filas = (
      await app.inject({ method: "GET", url: "/api/filas" })
    ).json() as { filas: Array<{ id: string; letra: string }> };
    const a = filas.filas.find((f) => f.letra === "A")!;
    await app.inject({
      method: "POST",
      url: "/api/turnos",
      payload: { filaId: a.id },
    });

    const hoy = (
      await app.inject({
        method: "GET",
        url: "/api/admin/stats",
        headers: { "x-admin-pin": "123456" },
      })
    ).json() as { fecha: string };

    const enRango = await app.inject({
      method: "GET",
      url: `/api/admin/stats?desde=2020-01-01&hasta=${hoy.fecha}`,
      headers: { "x-admin-pin": "123456" },
    });
    expect(enRango.statusCode).toBe(200);
    const body = enRango.json() as {
      fecha: string;
      desde: string;
      hasta: string;
      totales: { emitidos: number; enEsperaAhora: number };
    };
    expect(body.desde).toBe("2020-01-01");
    expect(body.hasta).toBe(hoy.fecha);
    expect(body.totales.emitidos).toBe(1);
    expect(body.totales.enEsperaAhora).toBe(1);

    const fuera = await app.inject({
      method: "GET",
      url: "/api/admin/stats?desde=2020-01-01&hasta=2020-01-02",
      headers: { "x-admin-pin": "123456" },
    });
    const fueraBody = fuera.json() as {
      totales: { emitidos: number; enEsperaAhora: number };
      porFila: Array<{
        letra: string;
        emitidos: number;
        esperandoAhora: number;
      }>;
    };
    expect(fueraBody.totales.emitidos).toBe(0);
    expect(fueraBody.totales.enEsperaAhora).toBe(1);
    // “Esperando” por fila también es “ahora” (no del rango histórico)
    const filaFuera = fueraBody.porFila.find((f) => f.letra === "A")!;
    expect(filaFuera.emitidos).toBe(0);
    expect(filaFuera.esperandoAhora).toBe(1);

    const invalido = await app.inject({
      method: "GET",
      url: `/api/admin/stats?desde=${hoy.fecha}&hasta=2020-01-01`,
      headers: { "x-admin-pin": "123456" },
    });
    expect(invalido.statusCode).toBe(400);
  });

  it("stats porFila indica visibleTurnero (X interna oculta)", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/admin/stats",
      headers: { "x-admin-pin": "123456" },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      porFila: Array<{ letra: string; visibleTurnero: boolean }>;
    };
    const x = body.porFila.find((f) => f.letra === "X");
    expect(x?.visibleTurnero).toBe(false);
    const a = body.porFila.find((f) => f.letra === "A");
    expect(a?.visibleTurnero).toBe(true);
  });
});
