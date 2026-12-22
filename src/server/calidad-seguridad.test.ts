import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildApp } from "./app.js";
import type { EscPosPrinter } from "./print/printer.js";

class OkPrinter implements EscPosPrinter {
  async print(): Promise<void> {}
}

describe("lote calidad/seguridad", () => {
  let root: string;
  let app: Awaited<ReturnType<typeof buildApp>>;
  const admin = { "x-admin-pin": "123456" };

  beforeEach(async () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "turnos-calidad-"));
    app = await buildApp({
      dbPath: path.join(root, "turnos.sqlite"),
      backupDir: path.join(root, "backups"),
      printer: new OkPrinter(),
      seedDefaults: true,
      adminPin: "123456",
    });
  });

  afterEach(async () => {
    await app.close();
    fs.rmSync(root, { recursive: true, force: true });
  });

  async function fila(letra: string) {
    const filas = (
      await app.inject({ method: "GET", url: "/api/filas" })
    ).json() as { filas: Array<{ id: string; letra: string }> };
    return filas.filas.find((f) => f.letra === letra)!;
  }

  async function box(token: string) {
    const res = await app.inject({
      method: "GET",
      url: `/api/boxes/by-token/${token}`,
    });
    return (res.json() as { box: { id: string } }).box;
  }

  async function emitirYLLamarSec() {
    const a = await fila("A");
    const emitido = await app.inject({
      method: "POST",
      url: "/api/turnos",
      payload: { filaId: a.id },
    });
    const turno = (emitido.json() as { turno: { id: string } }).turno;
    const sec = await box("demo-sec-1");
    await app.inject({
      method: "POST",
      url: `/api/boxes/${sec.id}/llamar-siguiente`,
      headers: { "x-box-token": "demo-sec-1" },
    });
    return { turno, sec };
  }

  it("stats separa enviados a extracción vs derivados a otra fila", async () => {
    const { sec } = await emitirYLLamarSec();

    await app.inject({
      method: "POST",
      url: `/api/boxes/${sec.id}/enviar-extraccion`,
      headers: { "x-box-token": "demo-sec-1" },
    });

    const s1 = (
      await app.inject({
        method: "GET",
        url: "/api/admin/stats",
        headers: admin,
      })
    ).json() as {
      totales: { derivados: number; enviadosExtraccion: number };
    };
    expect(s1.totales.enviadosExtraccion).toBe(1);
    expect(s1.totales.derivados).toBe(0);

    const ext = await box("demo-ext-1");
    await app.inject({
      method: "POST",
      url: `/api/boxes/${ext.id}/llamar-siguiente`,
      headers: { "x-box-token": "demo-ext-1" },
    });
    const b = await fila("B");
    await app.inject({
      method: "POST",
      url: `/api/boxes/${ext.id}/derivar`,
      headers: { "x-box-token": "demo-ext-1", "content-type": "application/json" },
      payload: { filaIdDestino: b.id },
    });

    const s2 = (
      await app.inject({
        method: "GET",
        url: "/api/admin/stats",
        headers: admin,
      })
    ).json() as {
      totales: { derivados: number; enviadosExtraccion: number };
    };
    expect(s2.totales.derivados).toBe(1);

    const resumen = (
      await app.inject({
        method: "GET",
        url: `/api/boxes/${sec.id}/resumen-dia`,
        headers: { "x-box-token": "demo-sec-1" },
      })
    ).json() as { derivados: number; enviadosExtraccion: number };
    expect(resumen.enviadosExtraccion).toBe(1);
    expect(resumen.derivados).toBe(0);
  });

  it("auditoría registra PIN, config impresora y reimpresión", async () => {
    const { turno } = await emitirYLLamarSec();

    await app.inject({
      method: "PUT",
      url: "/api/admin/config",
      headers: { ...admin, "content-type": "application/json" },
      payload: { printerMode: "usb", printerDevice: "/dev/lp0" },
    });
    await app.inject({
      method: "POST",
      url: `/api/admin/turnos/${turno.id}/reimprimir`,
      headers: admin,
    });

    const res = await app.inject({
      method: "GET",
      url: "/api/admin/auditoria?limit=50",
      headers: admin,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      eventos: Array<{ action: string; detail: string; actor: string }>;
    };
    const actions = body.eventos.map((e) => e.action);
    expect(actions).toContain("printer.config");
    expect(actions).toContain("reprint");

    const sinPin = await app.inject({
      method: "GET",
      url: "/api/admin/auditoria",
    });
    expect(sinPin.statusCode).toBe(401);

    // cambio de PIN queda auditado y el PIN nuevo funciona
    await app.inject({
      method: "PUT",
      url: "/api/admin/config",
      headers: { ...admin, "content-type": "application/json" },
      payload: { adminPin: "654321" },
    });
    const conNuevo = await app.inject({
      method: "GET",
      url: "/api/admin/auditoria",
      headers: { "x-admin-pin": "654321" },
    });
    expect(conNuevo.statusCode).toBe(200);
    const acciones =
      (conNuevo.json() as { eventos: Array<{ action: string }> }).eventos.map(
        (e) => e.action,
      );
    expect(acciones).toContain("pin.change");
  });

  it("rotar token de box invalida el token viejo", async () => {
    const creada = await app.inject({
      method: "POST",
      url: "/api/admin/boxes",
      headers: { ...admin, "content-type": "application/json" },
      payload: { nombre: "Secretaría 9" },
    });
    expect(creada.statusCode).toBe(201);
    const box = (
      creada.json() as { box: { id: string; token: string } }
    ).box;

    const rotate = await app.inject({
      method: "POST",
      url: `/api/admin/boxes/${box.id}/rotar-token`,
      headers: admin,
    });
    expect(rotate.statusCode).toBe(200);
    const nuevo = (rotate.json() as { token: string }).token;
    expect(nuevo).toBeTruthy();
    expect(nuevo).not.toBe(box.token);

    const viejo = await app.inject({
      method: "GET",
      url: `/api/boxes/by-token/${box.token}`,
    });
    expect(viejo.statusCode).toBe(404);

    const nuevoOk = await app.inject({
      method: "GET",
      url: `/api/boxes/by-token/${nuevo}`,
    });
    expect(nuevoOk.statusCode).toBe(200);

    const sinPin = await app.inject({
      method: "POST",
      url: `/api/admin/boxes/${box.id}/rotar-token`,
    });
    expect(sinPin.statusCode).toBe(401);

    const missing = await app.inject({
      method: "POST",
      url: "/api/admin/boxes/no-existe/rotar-token",
      headers: admin,
    });
    expect(missing.statusCode).toBe(404);
  });

  it("heartbeat del turnero aparece en /api/health", async () => {
    const antes = await app.inject({ method: "GET", url: "/api/health" });
    const h0 = antes.json() as { turneroSeenAgoMs: number | null };
    expect(h0.turneroSeenAgoMs).toBeNull();

    const ping = await app.inject({
      method: "POST",
      url: "/api/turnero/heartbeat",
    });
    expect(ping.statusCode).toBe(200);

    const despues = await app.inject({ method: "GET", url: "/api/health" });
    const h1 = despues.json() as { turneroSeenAgoMs: number | null };
    expect(typeof h1.turneroSeenAgoMs).toBe("number");
    expect(h1.turneroSeenAgoMs!).toBeLessThan(5000);
  });

  it("PIN: tras 5 intentos fallidos bloquea con 429 aunque el PIN sea correcto", async () => {
    for (let i = 0; i < 5; i++) {
      const bad = await app.inject({
        method: "GET",
        url: "/api/admin/config",
        headers: { "x-admin-pin": "000000" },
      });
      expect(bad.statusCode).toBe(401);
    }
    const blocked = await app.inject({
      method: "GET",
      url: "/api/admin/config",
      headers: admin,
    });
    expect(blocked.statusCode).toBe(429);
  });

  it("stats incluye lastPrint", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/api/admin/stats",
      headers: admin,
    });
    const body = res.json() as {
      lastPrint: { ok: boolean | null; error: string | null; at: string | null };
    };
    expect(body.lastPrint.ok).toBeNull();

    await app.inject({
      method: "POST",
      url: "/api/admin/impresora/prueba",
      headers: admin,
    });
    const res2 = await app.inject({
      method: "GET",
      url: "/api/admin/stats",
      headers: admin,
    });
    const body2 = res2.json() as typeof body;
    expect(body2.lastPrint.ok).toBe(true);
  });
});
