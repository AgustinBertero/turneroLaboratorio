import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildApp } from "./app.js";
import type { EscPosPrinter } from "./print/printer.js";

class TogglePrinter implements EscPosPrinter {
  fail = false;
  prints = 0;
  async print(): Promise<void> {
    if (this.fail) throw new Error("printer_timeout");
    this.prints++;
  }
}

describe("lote features: impresora, reimpresión, tema, salud", () => {
  let root: string;
  let dbPath: string;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let printer: TogglePrinter;
  const admin = { "x-admin-pin": "123456" };

  beforeEach(async () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "turnos-lote-"));
    dbPath = path.join(root, "turnos.sqlite");
    printer = new TogglePrinter();
    app = await buildApp({
      dbPath,
      backupDir: path.join(root, "backups"),
      printer,
      seedDefaults: true,
      adminPin: "123456",
    });
  });

  afterEach(async () => {
    await app.close();
    fs.rmSync(root, { recursive: true, force: true });
  });

  async function emitirA() {
    const filas = (
      await app.inject({ method: "GET", url: "/api/filas" })
    ).json() as { filas: Array<{ id: string; letra: string }> };
    const a = filas.filas.find((f) => f.letra === "A")!;
    const res = await app.inject({
      method: "POST",
      url: "/api/turnos",
      payload: { filaId: a.id },
    });
    return (res.json() as { turno: { id: string; numeroPublico: string } })
      .turno;
  }

  async function secBox() {
    const boxes = await app.inject({
      method: "GET",
      url: "/api/admin/boxes",
      headers: admin,
    });
    return (
      boxes.json() as {
        boxes: Array<{ id: string; token: string; tipo: string }>;
      }
    ).boxes.find((b) => b.tipo === "secretaria" && b.token === "demo-sec-1")!;
  }

  it("config de impresora y mensaje de sala se persisten y salen en /api/theme", async () => {
    const cfg0 = await app.inject({
      method: "GET",
      url: "/api/admin/config",
      headers: admin,
    });
    const c0 = cfg0.json() as {
      printerMode: string;
      printerDevice: string;
      printerHost: string;
      printerPort: number;
      salaMensaje: string;
      lastPrint: { ok: boolean | null; error: string | null; at: string | null };
    };
    expect(c0.printerMode).toBe("mock");
    expect(c0.printerDevice).toBe("/dev/lp0");
    expect(c0.salaMensaje).toBe("");
    expect(c0.lastPrint.ok).toBeNull();

    const put = await app.inject({
      method: "PUT",
      url: "/api/admin/config",
      headers: { ...admin, "content-type": "application/json" },
      payload: {
        printerMode: "network",
        printerDevice: "/dev/usb/lp0",
        printerHost: "192.168.1.90",
        printerPort: 9100,
        salaMensaje: "Corte de extracciones 11 a 12",
      },
    });
    expect(put.statusCode).toBe(200);
    const c1 = put.json() as typeof c0;
    expect(c1.printerMode).toBe("network");
    expect(c1.printerDevice).toBe("/dev/usb/lp0");
    expect(c1.printerHost).toBe("192.168.1.90");
    expect(c1.printerPort).toBe(9100);
    expect(c1.salaMensaje).toBe("Corte de extracciones 11 a 12");

    const theme = await app.inject({ method: "GET", url: "/api/theme" });
    expect(theme.statusCode).toBe(200);
    const t = theme.json() as {
      brandGreen: string;
      salaMensaje: string;
    };
    expect(t.brandGreen).toBe("#008838");
    expect(t.salaMensaje).toBe("Corte de extracciones 11 a 12");

    const invalid = await app.inject({
      method: "PUT",
      url: "/api/admin/config",
      headers: { ...admin, "content-type": "application/json" },
      payload: { printerMode: "paralelo" },
    });
    expect(invalid.statusCode).toBe(400);

    const invalidPort = await app.inject({
      method: "PUT",
      url: "/api/admin/config",
      headers: { ...admin, "content-type": "application/json" },
      payload: { printerPort: 99999 },
    });
    expect(invalidPort.statusCode).toBe(400);
  });

  it("reimprimir desde admin imprime el mismo número y registra estado", async () => {
    const turno = await emitirA();
    const before = printer.prints;

    const res = await app.inject({
      method: "POST",
      url: `/api/admin/turnos/${turno.id}/reimprimir`,
      headers: admin,
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      ok: boolean;
      printError: string | null;
      turno: { numeroPublico: string };
    };
    expect(body.ok).toBe(true);
    expect(body.turno.numeroPublico).toBe(turno.numeroPublico);
    expect(printer.prints).toBe(before + 1);

    const cfg = (
      await app.inject({ method: "GET", url: "/api/admin/config", headers: admin })
    ).json() as { lastPrint: { ok: boolean | null; at: string | null } };
    expect(cfg.lastPrint.ok).toBe(true);
    expect(cfg.lastPrint.at).toBeTruthy();

    const sinPin = await app.inject({
      method: "POST",
      url: `/api/admin/turnos/${turno.id}/reimprimir`,
    });
    expect(sinPin.statusCode).toBe(401);

    const missing = await app.inject({
      method: "POST",
      url: "/api/admin/turnos/no-existe/reimprimir",
      headers: admin,
    });
    expect(missing.statusCode).toBe(404);
  });

  it("reimprimir desde llamador imprime el turno actual del box", async () => {
    await emitirA();
    const box = await secBox();
    await app.inject({
      method: "POST",
      url: `/api/boxes/${box.id}/llamar-siguiente`,
      headers: { "x-box-token": box.token },
    });
    const before = printer.prints;
    const res = await app.inject({
      method: "POST",
      url: `/api/boxes/${box.id}/reimprimir`,
      headers: { "x-box-token": box.token },
    });
    expect(res.statusCode).toBe(200);
    expect((res.json() as { ok: boolean }).ok).toBe(true);
    expect(printer.prints).toBe(before + 1);

    // sin turno actual
    const otra = await app.inject({
      method: "POST",
      url: `/api/boxes/${box.id}/atendido`,
      headers: { "x-box-token": box.token },
    });
    expect(otra.statusCode).toBe(200);
    const vacio = await app.inject({
      method: "POST",
      url: `/api/boxes/${box.id}/reimprimir`,
      headers: { "x-box-token": box.token },
    });
    expect(vacio.statusCode).toBe(409);
  });

  it("imprimir prueba registra ok y fallo en lastPrint", async () => {
    const okRes = await app.inject({
      method: "POST",
      url: "/api/admin/impresora/prueba",
      headers: admin,
    });
    expect(okRes.statusCode).toBe(200);
    expect((okRes.json() as { ok: boolean }).ok).toBe(true);

    printer.fail = true;
    const failRes = await app.inject({
      method: "POST",
      url: "/api/admin/impresora/prueba",
      headers: admin,
    });
    expect(failRes.statusCode).toBe(200);
    const body = failRes.json() as { ok: boolean; error: string | null };
    expect(body.ok).toBe(false);
    expect(body.error).toContain("printer_timeout");

    const cfg = (
      await app.inject({ method: "GET", url: "/api/admin/config", headers: admin })
    ).json() as { lastPrint: { ok: boolean | null; error: string | null } };
    expect(cfg.lastPrint.ok).toBe(false);
    expect(cfg.lastPrint.error).toContain("printer_timeout");

    const sinPin = await app.inject({
      method: "POST",
      url: "/api/admin/impresora/prueba",
    });
    expect(sinPin.statusCode).toBe(401);
  });

  it("fallo de impresión al emitir queda en lastPrint", async () => {
    printer.fail = true;
    await emitirA();
    const cfg = (
      await app.inject({ method: "GET", url: "/api/admin/config", headers: admin })
    ).json() as { lastPrint: { ok: boolean | null; error: string | null } };
    expect(cfg.lastPrint.ok).toBe(false);
    expect(cfg.lastPrint.error).toContain("printer_timeout");
  });

  it("GET /api/health incluye versión y commit", async () => {
    const res = await app.inject({ method: "GET", url: "/api/health" });
    const body = res.json() as {
      ok: boolean;
      version: string;
      commit: string;
    };
    expect(body.ok).toBe(true);
    expect(body.version).toMatch(/^\d+\.\d+\.\d+/);
    expect(typeof body.commit).toBe("string");
  });
});
