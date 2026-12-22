import { createLocalBackup, listLocalBackups } from "../backup/local-backup.js";
import { listAudit } from "../admin/audit.js";
import {
  getAdminStats,
  getAdminStatsRango,
  listAdminTurnos,
} from "../admin/stats.js";
import { buildTicketEscPos } from "../print/ticket.js";
import { LBC_BRAND } from "../../shared/brand.js";
import type { AppContext } from "./context.js";

export function registerAdminRoutes(ctx: AppContext): void {
  const {
    app, db, clock, service, config, backupDir, backupKeep, dbPath,
    denyAdmin, audit, notifySala, registrarImpresion, imprimirTurno,
  } = ctx;
  const opts = { dbPath };

  app.get("/api/admin/config", async (req, reply) => {
    if (denyAdmin(req, reply)) return;
    return config.getWithStatus();
  });

  app.put<{
    Body: {
      leyenda?: string;
      printerColumns?: 32 | 48;
      printerMode?: "mock" | "usb" | "network";
      printerDevice?: string;
      printerHost?: string;
      printerPort?: number;
      brandGreen?: string;
      brandGrey?: string;
      salaMensaje?: string;
      adminPin?: string;
    };
  }>("/api/admin/config", async (req, reply) => {
    if (denyAdmin(req, reply)) return;
    const body = req.body ?? {};
    if (body.adminPin !== undefined) {
      if (!/^\d{6}$/.test(String(body.adminPin))) {
        return reply.code(400).send({
          error: { code: "pin_invalido", message: "El PIN debe tener 6 dígitos" },
        });
      }
      config.setAdminPin(body.adminPin);
    }
    if (
      body.printerMode !== undefined &&
      !["mock", "usb", "network"].includes(body.printerMode)
    ) {
      return reply.code(400).send({
        error: {
          code: "printer_mode_invalido",
          message: "Modo de impresora inválido (mock/usb/network)",
        },
      });
    }
    if (
      body.printerPort !== undefined &&
      (!Number.isInteger(body.printerPort) ||
        body.printerPort < 1 ||
        body.printerPort > 65535)
    ) {
      return reply.code(400).send({
        error: {
          code: "printer_port_invalido",
          message: "Puerto inválido (1-65535)",
        },
      });
    }
    if (body.printerDevice !== undefined && !body.printerDevice.trim()) {
      return reply.code(400).send({
        error: {
          code: "printer_device_invalido",
          message: "Device de impresora vacío",
        },
      });
    }
    if (body.printerHost !== undefined && !body.printerHost.trim()) {
      return reply.code(400).send({
        error: {
          code: "printer_host_invalido",
          message: "Host de impresora vacío",
        },
      });
    }
    const pinChanged = body.adminPin !== undefined;
    const printerTouched =
      body.printerMode !== undefined ||
      body.printerDevice !== undefined ||
      body.printerHost !== undefined ||
      body.printerPort !== undefined ||
      body.printerColumns !== undefined;
    config.update({
      leyenda: body.leyenda,
      printerColumns: body.printerColumns,
      printerMode: body.printerMode,
      printerDevice:
        body.printerDevice !== undefined ? body.printerDevice.trim() : undefined,
      printerHost:
        body.printerHost !== undefined ? body.printerHost.trim() : undefined,
      printerPort: body.printerPort,
      brandGreen: body.brandGreen,
      brandGrey: body.brandGrey,
      salaMensaje: body.salaMensaje,
    });
    if (pinChanged) audit("admin", "pin.change", {});
    if (printerTouched) {
      audit("admin", "printer.config", {
        mode: body.printerMode,
        device: body.printerDevice,
        host: body.printerHost,
        port: body.printerPort,
        columns: body.printerColumns,
      });
    }
    return config.getWithStatus();
  });

  app.post("/api/admin/impresora/prueba", async (req, reply) => {
    if (denyAdmin(req, reply)) return;
    const cfg = config.get();
    const bytes = buildTicketEscPos(
      {
        numeroPublico: "PRUEBA",
        filaNombre: "Prueba de impresion",
        emitidoEn: clock.now(),
        personasAdelante: 0,
        leyenda: "Si lee esto, la impresora funciona correctamente.",
        labNombre: LBC_BRAND.name,
      },
      cfg.printerColumns,
    );
    const res = await registrarImpresion(bytes);
    audit("admin", "printer.test", { ok: res.ok, error: res.error });
    return { ok: res.ok, error: res.error, lastPrint: config.getLastPrint() };
  });

  app.post<{ Params: { turnoId: string } }>(
    "/api/admin/turnos/:turnoId/reimprimir",
    async (req, reply) => {
      if (denyAdmin(req, reply)) return;
      const turno = service.getTurno(req.params.turnoId);
      if (!turno) {
        return reply.code(404).send({
          error: { code: "turno_inexistente", message: "Turno no encontrado" },
        });
      }
      const res = await imprimirTurno(turno);
      const updated = res.ok ? service.setImpreso(turno.id, true) : turno;
      audit("admin", "reprint", {
        turnoId: turno.id,
        numeroPublico: turno.numeroPublico,
        ok: res.ok,
      });
      return { ok: res.ok, printError: res.error, turno: updated };
    },
  );

  app.post<{ Params: { boxId: string } }>(
    "/api/admin/boxes/:boxId/rotar-token",
    async (req, reply) => {
      if (denyAdmin(req, reply)) return;
      try {
        const token = service.rotateBoxToken(req.params.boxId);
        audit("admin", "box.token.rotate", { boxId: req.params.boxId });
        return { token };
      } catch {
        return reply.code(404).send({
          error: { code: "box_inexistente", message: "Box no encontrado" },
        });
      }
    },
  );

  app.get<{ Querystring: { limit?: string } }>(
    "/api/admin/auditoria",
    async (req, reply) => {
      if (denyAdmin(req, reply)) return;
      const limit = req.query.limit ? Number(req.query.limit) : 50;
      return { eventos: listAudit(db, Number.isFinite(limit) ? limit : 50) };
    },
  );

  app.get("/api/admin/boxes", async (req, reply) => {
    if (denyAdmin(req, reply)) return;
    return { boxes: service.listBoxesAdmin() };
  });

  app.post<{
    Body: {
      nombre?: string;
      filaIds?: string[];
      tipo?: "secretaria" | "extraccion";
    };
  }>("/api/admin/boxes", async (req, reply) => {
    if (denyAdmin(req, reply)) return;
    const nombre = req.body?.nombre?.trim();
    const filaIds = req.body?.filaIds ?? service.listFilasActivas().map((f) => f.id);
    const tipo = req.body?.tipo ?? "secretaria";
    if (!nombre) {
      return reply.code(400).send({
        error: { code: "nombre_requerido", message: "Falta nombre" },
      });
    }
    if (tipo !== "secretaria" && tipo !== "extraccion") {
      return reply.code(400).send({
        error: { code: "tipo_invalido", message: "Tipo de box inválido" },
      });
    }
    const id = service.createBox({ nombre, filaIds, tipo });
    const box = service.getBox(id)!;
    return reply.code(201).send({ box: { ...box, filaIds, activo: true } });
  });

  app.get("/api/admin/filas", async (req, reply) => {
    if (denyAdmin(req, reply)) return;
    return { filas: service.listFilasAdmin() };
  });

  app.delete<{ Params: { filaId: string } }>(
    "/api/admin/filas/:filaId",
    async (req, reply) => {
      if (denyAdmin(req, reply)) return;
      const fila = service
        .listFilasAdmin()
        .find((f) => f.id === req.params.filaId);
      if (!fila) {
        return reply.code(404).send({
          error: { code: "fila_inexistente", message: "Fila no encontrada" },
        });
      }
      if (fila.letra === "X") {
        return reply.code(400).send({
          error: {
            code: "fila_protegida",
            message: "La fila de extracción es interna y no se puede desactivar",
          },
        });
      }
      service.updateFila(req.params.filaId, { activa: false });
      return { ok: true };
    },
  );

  app.patch<{
    Params: { boxId: string };
    Body: {
      nombre?: string;
      tipo?: "secretaria" | "extraccion";
      activo?: boolean;
      filaIds?: string[];
    };
  }>("/api/admin/boxes/:boxId", async (req, reply) => {
    if (denyAdmin(req, reply)) return;
    const body = req.body ?? {};
    if (
      body.tipo !== undefined &&
      body.tipo !== "secretaria" &&
      body.tipo !== "extraccion"
    ) {
      return reply.code(400).send({
        error: { code: "tipo_invalido", message: "Tipo de box inválido" },
      });
    }
    try {
      service.updateBox(req.params.boxId, {
        nombre: body.nombre,
        tipo: body.tipo,
        activo: body.activo,
        filaIds: body.filaIds,
      });
      return { ok: true };
    } catch {
      return reply.code(404).send({
        error: { code: "box_inexistente", message: "Box no encontrado" },
      });
    }
  });

  app.delete<{ Params: { boxId: string } }>(
    "/api/admin/boxes/:boxId",
    async (req, reply) => {
      if (denyAdmin(req, reply)) return;
      try {
        service.updateBox(req.params.boxId, { activo: false });
        return { ok: true };
      } catch {
        return reply.code(404).send({
          error: { code: "box_inexistente", message: "Box no encontrado" },
        });
      }
    },
  );

  app.post<{
    Body: {
      letra?: string;
      nombre?: string;
      preferencial?: boolean;
      orden?: number;
    };
  }>("/api/admin/filas", async (req, reply) => {
    if (denyAdmin(req, reply)) return;
    const letra = req.body?.letra?.trim().toUpperCase();
    const nombre = req.body?.nombre?.trim();
    if (!letra || !nombre) {
      return reply.code(400).send({
        error: { code: "datos_requeridos", message: "Faltan letra/nombre" },
      });
    }
    const id = service.createFila({
      letra,
      nombre,
      preferencial: Boolean(req.body?.preferencial),
      orden: req.body?.orden,
    });
    return reply.code(201).send({
      fila: {
        id,
        letra,
        nombre,
        preferencial: Boolean(req.body?.preferencial),
      },
    });
  });

  app.patch<{
    Params: { filaId: string };
    Body: {
      nombre?: string;
      preferencial?: boolean;
      activa?: boolean;
      orden?: number;
    };
  }>("/api/admin/filas/:filaId", async (req, reply) => {
    if (denyAdmin(req, reply)) return;
    try {
      service.updateFila(req.params.filaId, req.body ?? {});
      return { ok: true };
    } catch {
      return reply.code(404).send({
        error: { code: "fila_inexistente", message: "Fila no encontrada" },
      });
    }
  });

  app.get<{ Querystring: { fecha?: string; desde?: string; hasta?: string } }>(
    "/api/admin/stats",
    async (req, reply) => {
      if (denyAdmin(req, reply)) return;
      const { fecha, desde, hasta } = req.query;
      const fechaRe = /^\d{4}-\d{2}-\d{2}$/;
      for (const value of [fecha, desde, hasta]) {
        if (value !== undefined && !fechaRe.test(value)) {
          return reply.code(400).send({
            error: {
              code: "fecha_invalida",
              message: "Fecha inválida (YYYY-MM-DD)",
            },
          });
        }
      }
      if (desde && hasta && desde > hasta) {
        return reply.code(400).send({
          error: {
            code: "rango_invalido",
            message: "La fecha desde no puede ser mayor que hasta",
          },
        });
      }
      return getAdminStats(db, clock, { fecha, desde, hasta });
    },
  );

  app.get<{ Querystring: { dias?: string } }>(
    "/api/admin/stats/rango",
    async (req, reply) => {
      if (denyAdmin(req, reply)) return;
      const dias = Number(req.query.dias ?? 7);
      return getAdminStatsRango(db, clock, Number.isFinite(dias) ? dias : 7);
    },
  );

  app.get<{
    Querystring: {
      fecha?: string;
      desde?: string;
      hasta?: string;
      estado?: string;
      fila?: string;
      boxId?: string;
      q?: string;
      limit?: string;
    };
  }>("/api/admin/turnos", async (req, reply) => {
    if (denyAdmin(req, reply)) return;
    const q = req.query;
    const fechaRe = /^\d{4}-\d{2}-\d{2}$/;
    for (const value of [q.fecha, q.desde, q.hasta]) {
      if (value !== undefined && !fechaRe.test(value)) {
        return reply.code(400).send({
          error: {
            code: "fecha_invalida",
            message: "Fecha inválida (YYYY-MM-DD)",
          },
        });
      }
    }
    if (q.desde && q.hasta && q.desde > q.hasta) {
      return reply.code(400).send({
        error: {
          code: "rango_invalido",
          message: "La fecha desde no puede ser mayor que hasta",
        },
      });
    }
    if (
      q.estado !== undefined &&
      !["esperando", "llamado", "atendido", "ausente"].includes(q.estado)
    ) {
      return reply.code(400).send({
        error: { code: "estado_invalido", message: "Estado inválido" },
      });
    }
    return {
      turnos: listAdminTurnos(db, clock, {
        fecha: q.fecha,
        desde: q.desde,
        hasta: q.hasta,
        estado: q.estado,
        fila: q.fila,
        boxId: q.boxId,
        q: q.q,
        limit: q.limit ? Number(q.limit) : undefined,
      }),
    };
  });

  app.get("/api/admin/backups", async (req, reply) => {
    if (denyAdmin(req, reply)) return;
    return {
      backups: listLocalBackups(backupDir).map((b) => ({
        fileName: b.fileName,
        bytes: b.bytes,
        mtimeMs: b.mtimeMs,
      })),
    };
  });

  app.post("/api/admin/backups", async (req, reply) => {
    if (denyAdmin(req, reply)) return;
    try {
      const backup = await createLocalBackup({
        dbPath: opts.dbPath,
        backupDir,
        keep: backupKeep,
        now: clock.now(),
      });
      audit("admin", "backup.create", { fileName: backup.fileName });
      return reply.code(201).send({
        backup: {
          fileName: backup.fileName,
          bytes: backup.bytes,
          createdAt: backup.createdAt,
        },
      });
    } catch (err) {
      return reply.code(500).send({
        error: {
          code: "backup_fallo",
          message: err instanceof Error ? err.message : "Backup falló",
        },
      });
    }
  });

  app.get("/api/admin/extraccion/cola", async (req, reply) => {
    if (denyAdmin(req, reply)) return;
    return {
      turnos: service.listTurnosEsperandoExtraccion(),
      boxes: service.listBoxes().filter((b) => b.tipo === "extraccion"),
    };
  });

  app.patch<{
    Params: { turnoId: string };
    Body: { apellido?: string };
  }>("/api/admin/turnos/:turnoId/apellido", async (req, reply) => {
    if (denyAdmin(req, reply)) return;
    try {
      return {
        turno: service.asignarApellido(req.params.turnoId, req.body?.apellido ?? ""),
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      return reply.code(400).send({
        error: { code: "apellido_invalido", message: msg || "Apellido inválido" },
      });
    }
  });

  app.post<{
    Params: { turnoId: string };
    Body: { boxId?: string };
  }>("/api/admin/turnos/:turnoId/llamar-en-box", async (req, reply) => {
    if (denyAdmin(req, reply)) return;
    const boxId = req.body?.boxId;
    if (!boxId) {
      return reply.code(400).send({
        error: { code: "box_requerido", message: "Falta boxId" },
      });
    }
    try {
      const turno = service.llamarTurnoEnBox(boxId, req.params.turnoId);
      notifySala();
      return { turno };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      return reply.code(409).send({
        error: { code: "llamar_fallo", message: msg || "No se pudo llamar" },
      });
    }
  });
}
