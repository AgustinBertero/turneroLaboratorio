import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openDatabase } from "./db/open.js";
import { migrate } from "./db/migrate.js";
import { TurnosService, type Clock, type Turno } from "./domain/turnos.js";
import { emitirConImpresion } from "./print/emitir-con-impresion.js";
import type { EscPosPrinter } from "./print/printer.js";
import { buildTicketEscPos, type TicketColumns } from "./print/ticket.js";
import { createPrinterFromConfig } from "./print/resolve-printer.js";
import type { PrinterDefaults } from "./admin/config.js";
import { LBC_BRAND } from "../shared/brand.js";
import { APP_DEFAULTS } from "../shared/defaults.js";
import { assertBoxToken, extractBoxToken } from "./box-auth.js";
import { resolveAreaToken } from "./area-tokens.js";
import { SalaHub } from "./ws/hub.js";
import { ConfigStore } from "./admin/config.js";
import {
  getAdminStats,
  getAdminStatsRango,
  listAdminTurnos,
} from "./admin/stats.js";
import {
  createLocalBackup,
  listLocalBackups,
} from "./backup/local-backup.js";
const __dirname = path.dirname(fileURLToPath(import.meta.url));

export type BuildAppOptions = {
  dbPath: string;
  /** Directorio de backups locales (default: <dir-db>/backups). */
  backupDir?: string;
  /** Retención máxima de backups locales. */
  backupKeep?: number;
  /** Impresora fija (tests/mocks). Si falta, se resuelve desde la config del admin. */
  printer?: EscPosPrinter;
  /** Defaults iniciales de impresora (desde env) cuando la DB es nueva. */
  printerDefaults?: PrinterDefaults;
  columns?: TicketColumns;
  seedDefaults?: boolean;
  clock?: Clock;
  staticRoot?: string;
  leyenda?: string;
  /** PIN inicial local / tests (default 123456 si seedDefaults). */
  adminPin?: string;
};

export type AppInstance = Awaited<ReturnType<typeof buildApp>>;

export async function buildApp(opts: BuildAppOptions) {
  const db = openDatabase(opts.dbPath);
  migrate(db);
  const clock = opts.clock ?? { now: () => new Date() };
  const service = new TurnosService(db, clock);
  const config = new ConfigStore(db);
  const backupDir =
    opts.backupDir ?? path.join(path.dirname(opts.dbPath), "backups");
  const backupKeep = opts.backupKeep ?? 14;
  const initialPin = opts.adminPin ?? (opts.seedDefaults ? "123456" : undefined);
  config.ensureDefaults(initialPin, opts.printerDefaults);
  const printerFor = (): EscPosPrinter =>
    opts.printer ?? createPrinterFromConfig(config.get());
  if (opts.leyenda) config.update({ leyenda: opts.leyenda });
  if (opts.columns) config.update({ printerColumns: opts.columns });

  if (opts.seedDefaults) {
    service.seedFilasLaboratorio();
    service.seedBoxDemo();
  }

  const hub = new SalaHub();
  const app = Fastify({ logger: false });
  // Llamador/botonera: POST sin body no debe fallar si mandan Content-Type json.
  app.addContentTypeParser(
    "application/json",
    { parseAs: "string" },
    (req, body, done) => {
      const raw = typeof body === "string" ? body : "";
      if (!raw.trim()) {
        done(null, {});
        return;
      }
      try {
        done(null, JSON.parse(raw) as unknown);
      } catch (err) {
        done(err as Error, undefined);
      }
    },
  );
  app.decorate("salaHub", hub);
  app.decorate("turnosService", service);
  app.decorate("configStore", config);
  app.decorate("backupDir", backupDir);

  const requireAdmin = (pin: string | string[] | undefined) => {
    const value = Array.isArray(pin) ? pin[0] : pin;
    return config.verifyAdminPin(value ?? null);
  };

  app.addHook("onClose", async () => {
    service.close();
  });

  const notifySala = () => {
    const snap = service.getSalaEstado();
    if (snap.actual) hub.broadcastLlamado(snap.actual);
    hub.broadcastSnapshot(snap);
  };

  const registrarImpresion = async (
    bytes: Uint8Array,
  ): Promise<{ ok: boolean; error: string | null }> => {
    try {
      await printerFor().print(bytes);
      config.setLastPrint(true, null, clock.now().toISOString());
      return { ok: true, error: null };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      config.setLastPrint(false, msg, clock.now().toISOString());
      return { ok: false, error: msg };
    }
  };

  const imprimirTurno = async (turno: Turno) => {
    const cfg = config.get();
    const bytes = buildTicketEscPos(
      {
        numeroPublico: turno.numeroPublico,
        filaNombre: service.getFilaNombre(turno.filaId),
        emitidoEn: new Date(turno.emitidoEn),
        personasAdelante: service.countEsperando(turno.filaId),
        leyenda: cfg.leyenda,
        labNombre: LBC_BRAND.name,
      },
      cfg.printerColumns,
    );
    return registrarImpresion(bytes);
  };

  let pkgVersion = "0.1.0";
  try {
    const pkgPath = path.resolve(__dirname, "../../package.json");
    const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8")) as {
      version?: string;
    };
    if (pkg.version) pkgVersion = pkg.version;
  } catch {
    // fallback version
  }
  const gitCommit = process.env.GIT_COMMIT || "local";

  app.get("/api/health", async () => ({
    ok: true,
    version: pkgVersion,
    commit: gitCommit,
  }));

  /** Tema público (sin PIN) para pintar tokens en turnero/sala/llamador. */
  app.get("/api/theme", async () => {
    const cfg = config.get();
    return {
      brandGreen: cfg.brandGreen,
      brandGrey: cfg.brandGrey,
      salaMensaje: cfg.salaMensaje,
    };
  });

  app.get("/api/filas", async () => ({
    filas: service.listFilasActivas({ soloTurnero: true }),
  }));

  app.post<{ Body: { filaId?: string } }>("/api/turnos", async (req, reply) => {
    const filaId = req.body?.filaId;
    if (!filaId || typeof filaId !== "string") {
      return reply.code(400).send({
        error: { code: "fila_requerida", message: "Falta filaId" },
      });
    }

    const personasAdelante = service.countEsperando(filaId);
    const cfg = config.get();
    const result = await emitirConImpresion({
      service,
      filaId,
      printer: printerFor(),
      columns: cfg.printerColumns,
      personasAdelante,
      leyenda: cfg.leyenda,
      labNombre: LBC_BRAND.name,
    });

    config.setLastPrint(
      result.printError === null,
      result.printError,
      clock.now().toISOString(),
    );
    // Avisa clientes de sala (WS); llamadores también poll-ean /estado
    notifySala();

    return reply.code(201).send(result);
  });

  app.get("/api/admin/config", async (req, reply) => {
    if (!requireAdmin(req.headers["x-admin-pin"])) {
      return reply.code(401).send({
        error: { code: "pin_invalido", message: "PIN admin inválido" },
      });
    }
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
    if (!requireAdmin(req.headers["x-admin-pin"])) {
      return reply.code(401).send({
        error: { code: "pin_invalido", message: "PIN admin inválido" },
      });
    }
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
    return config.getWithStatus();
  });

  app.post("/api/admin/impresora/prueba", async (req, reply) => {
    if (!requireAdmin(req.headers["x-admin-pin"])) {
      return reply.code(401).send({
        error: { code: "pin_invalido", message: "PIN admin inválido" },
      });
    }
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
    return { ok: res.ok, error: res.error, lastPrint: config.getLastPrint() };
  });

  app.post<{ Params: { turnoId: string } }>(
    "/api/admin/turnos/:turnoId/reimprimir",
    async (req, reply) => {
      if (!requireAdmin(req.headers["x-admin-pin"])) {
        return reply.code(401).send({
          error: { code: "pin_invalido", message: "PIN admin inválido" },
        });
      }
      const turno = service.getTurno(req.params.turnoId);
      if (!turno) {
        return reply.code(404).send({
          error: { code: "turno_inexistente", message: "Turno no encontrado" },
        });
      }
      const res = await imprimirTurno(turno);
      const updated = res.ok ? service.setImpreso(turno.id, true) : turno;
      return { ok: res.ok, printError: res.error, turno: updated };
    },
  );

  app.get("/api/admin/boxes", async (req, reply) => {
    if (!requireAdmin(req.headers["x-admin-pin"])) {
      return reply.code(401).send({
        error: { code: "pin_invalido", message: "PIN admin inválido" },
      });
    }
    return { boxes: service.listBoxesAdmin() };
  });

  app.post<{
    Body: {
      nombre?: string;
      filaIds?: string[];
      tipo?: "secretaria" | "extraccion";
    };
  }>("/api/admin/boxes", async (req, reply) => {
    if (!requireAdmin(req.headers["x-admin-pin"])) {
      return reply.code(401).send({
        error: { code: "pin_invalido", message: "PIN admin inválido" },
      });
    }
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
    if (!requireAdmin(req.headers["x-admin-pin"])) {
      return reply.code(401).send({
        error: { code: "pin_invalido", message: "PIN admin inválido" },
      });
    }
    return { filas: service.listFilasAdmin() };
  });

  app.delete<{ Params: { filaId: string } }>(
    "/api/admin/filas/:filaId",
    async (req, reply) => {
      if (!requireAdmin(req.headers["x-admin-pin"])) {
        return reply.code(401).send({
          error: { code: "pin_invalido", message: "PIN admin inválido" },
        });
      }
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
    if (!requireAdmin(req.headers["x-admin-pin"])) {
      return reply.code(401).send({
        error: { code: "pin_invalido", message: "PIN admin inválido" },
      });
    }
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
      if (!requireAdmin(req.headers["x-admin-pin"])) {
        return reply.code(401).send({
          error: { code: "pin_invalido", message: "PIN admin inválido" },
        });
      }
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
    if (!requireAdmin(req.headers["x-admin-pin"])) {
      return reply.code(401).send({
        error: { code: "pin_invalido", message: "PIN admin inválido" },
      });
    }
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
    if (!requireAdmin(req.headers["x-admin-pin"])) {
      return reply.code(401).send({
        error: { code: "pin_invalido", message: "PIN admin inválido" },
      });
    }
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
      if (!requireAdmin(req.headers["x-admin-pin"])) {
        return reply.code(401).send({
          error: { code: "pin_invalido", message: "PIN admin inválido" },
        });
      }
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
      if (!requireAdmin(req.headers["x-admin-pin"])) {
        return reply.code(401).send({
          error: { code: "pin_invalido", message: "PIN admin inválido" },
        });
      }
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
    if (!requireAdmin(req.headers["x-admin-pin"])) {
      return reply.code(401).send({
        error: { code: "pin_invalido", message: "PIN admin inválido" },
      });
    }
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
    if (!requireAdmin(req.headers["x-admin-pin"])) {
      return reply.code(401).send({
        error: { code: "pin_invalido", message: "PIN admin inválido" },
      });
    }
    return {
      backups: listLocalBackups(backupDir).map((b) => ({
        fileName: b.fileName,
        bytes: b.bytes,
        mtimeMs: b.mtimeMs,
      })),
    };
  });

  app.post("/api/admin/backups", async (req, reply) => {
    if (!requireAdmin(req.headers["x-admin-pin"])) {
      return reply.code(401).send({
        error: { code: "pin_invalido", message: "PIN admin inválido" },
      });
    }
    try {
      const backup = await createLocalBackup({
        dbPath: opts.dbPath,
        backupDir,
        keep: backupKeep,
        now: clock.now(),
      });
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
    if (!requireAdmin(req.headers["x-admin-pin"])) {
      return reply.code(401).send({
        error: { code: "pin_invalido", message: "PIN admin inválido" },
      });
    }
    return {
      turnos: service.listTurnosEsperandoExtraccion(),
      boxes: service.listBoxes().filter((b) => b.tipo === "extraccion"),
    };
  });

  app.patch<{
    Params: { turnoId: string };
    Body: { apellido?: string };
  }>("/api/admin/turnos/:turnoId/apellido", async (req, reply) => {
    if (!requireAdmin(req.headers["x-admin-pin"])) {
      return reply.code(401).send({
        error: { code: "pin_invalido", message: "PIN admin inválido" },
      });
    }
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
    if (!requireAdmin(req.headers["x-admin-pin"])) {
      return reply.code(401).send({
        error: { code: "pin_invalido", message: "PIN admin inválido" },
      });
    }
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

  app.get<{ Params: { token: string } }>(
    "/api/boxes/by-token/:token",
    async (req, reply) => {
      const box = service.getBoxByToken(req.params.token);
      if (!box) {
        return reply.code(404).send({
          error: { code: "box_inexistente", message: "Box no encontrado" },
        });
      }
      return { box: { id: box.id, nombre: box.nombre, tipo: box.tipo } };
    },
  );

  /** Llamador de área (ej. demo-ext): lista todos los boxes de extracción. */
  app.get<{ Params: { token: string } }>(
    "/api/areas/by-token/:token",
    async (req, reply) => {
      const area = resolveAreaToken(req.params.token);
      if (!area) {
        return reply.code(404).send({
          error: { code: "area_inexistente", message: "Área no encontrada" },
        });
      }
      const boxes = service.listBoxesByTipo(area.tipo).map((b) => ({
        id: b.id,
        nombre: b.nombre,
        tipo: b.tipo,
      }));
      return { area: { tipo: area.tipo, nombre: area.nombre }, boxes };
    },
  );

  app.get<{ Params: { boxId: string } }>(
    "/api/boxes/:boxId/estado",
    async (req, reply) => {
      const auth = assertBoxToken(
        service,
        req.params.boxId,
        extractBoxToken(req),
      );
      if (!auth.ok) {
        return reply.code(auth.status).send({
          error: { code: auth.code, message: auth.message },
        });
      }
      try {
        return service.estadoBox(req.params.boxId);
      } catch {
        return reply.code(404).send({
          error: { code: "box_inexistente", message: "Box no encontrado" },
        });
      }
    },
  );

  app.post<{ Params: { boxId: string } }>(
    "/api/boxes/:boxId/llamar-siguiente",
    async (req, reply) => {
      const auth = assertBoxToken(
        service,
        req.params.boxId,
        extractBoxToken(req),
      );
      if (!auth.ok) {
        return reply.code(auth.status).send({
          error: { code: auth.code, message: auth.message },
        });
      }
      const turno = service.llamarSiguiente(req.params.boxId);
      if (turno) notifySala();
      return { turno };
    },
  );

  app.post<{ Params: { boxId: string } }>(
    "/api/boxes/:boxId/volver-a-llamar",
    async (req, reply) => {
      const auth = assertBoxToken(
        service,
        req.params.boxId,
        extractBoxToken(req),
      );
      if (!auth.ok) {
        return reply.code(auth.status).send({
          error: { code: auth.code, message: auth.message },
        });
      }
      const turno = service.volverALlamar(req.params.boxId);
      if (turno) notifySala();
      return { turno };
    },
  );

  app.post<{ Params: { boxId: string } }>(
    "/api/boxes/:boxId/reimprimir",
    async (req, reply) => {
      const auth = assertBoxToken(
        service,
        req.params.boxId,
        extractBoxToken(req),
      );
      if (!auth.ok) {
        return reply.code(auth.status).send({
          error: { code: auth.code, message: auth.message },
        });
      }
      const turno = service.getTurnoActualBox(req.params.boxId);
      if (!turno) {
        return reply.code(409).send({
          error: { code: "sin_turno_llamado", message: "No hay turno llamado" },
        });
      }
      const res = await imprimirTurno(turno);
      const updated = res.ok ? service.setImpreso(turno.id, true) : turno;
      return { ok: res.ok, printError: res.error, turno: updated };
    },
  );

  app.get<{ Querystring: { tipo?: string } }>(
    "/api/sala/estado",
    async (req) => {
      const tipo = req.query.tipo;
      if (tipo === "secretaria" || tipo === "extraccion") {
        return service.getSalaEstado({ tipo });
      }
      return service.getSalaEstado();
    },
  );

  app.post<{ Params: { boxId: string } }>(
    "/api/boxes/:boxId/atendido",
    async (req, reply) => {
      const auth = assertBoxToken(
        service,
        req.params.boxId,
        extractBoxToken(req),
      );
      if (!auth.ok) {
        return reply.code(auth.status).send({
          error: { code: auth.code, message: auth.message },
        });
      }
      try {
        return { turno: service.marcarAtendido(req.params.boxId) };
      } catch {
        return reply.code(409).send({
          error: { code: "sin_turno_llamado", message: "No hay turno llamado" },
        });
      }
    },
  );

  app.post<{ Params: { boxId: string } }>(
    "/api/boxes/:boxId/ausente",
    async (req, reply) => {
      const auth = assertBoxToken(
        service,
        req.params.boxId,
        extractBoxToken(req),
      );
      if (!auth.ok) {
        return reply.code(auth.status).send({
          error: { code: auth.code, message: auth.message },
        });
      }
      try {
        return { turno: service.marcarAusente(req.params.boxId) };
      } catch {
        return reply.code(409).send({
          error: { code: "sin_turno_llamado", message: "No hay turno llamado" },
        });
      }
    },
  );

  app.post<{ Params: { boxId: string }; Body: { filaIdDestino?: string } }>(
    "/api/boxes/:boxId/derivar",
    async (req, reply) => {
      const auth = assertBoxToken(
        service,
        req.params.boxId,
        extractBoxToken(req),
      );
      if (!auth.ok) {
        return reply.code(auth.status).send({
          error: { code: auth.code, message: auth.message },
        });
      }
      const filaIdDestino = req.body?.filaIdDestino;
      if (!filaIdDestino) {
        return reply.code(400).send({
          error: { code: "fila_requerida", message: "Falta filaIdDestino" },
        });
      }
      try {
        return {
          turno: service.derivarTurnoActual(req.params.boxId, filaIdDestino),
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        if (msg === "sin_turno_llamado") {
          return reply.code(409).send({
            error: { code: "sin_turno_llamado", message: "No hay turno llamado" },
          });
        }
        return reply.code(400).send({
          error: { code: "derivar_fallo", message: msg || "No se pudo derivar" },
        });
      }
    },
  );

  app.patch<{
    Params: { boxId: string };
    Body: { apellido?: string };
  }>("/api/boxes/:boxId/apellido", async (req, reply) => {
    const auth = assertBoxToken(
      service,
      req.params.boxId,
      extractBoxToken(req),
    );
    if (!auth.ok) {
      return reply.code(auth.status).send({
        error: { code: auth.code, message: auth.message },
      });
    }
    const actual = service.getTurnoActualBox(req.params.boxId);
    if (!actual) {
      return reply.code(409).send({
        error: { code: "sin_turno_llamado", message: "No hay turno llamado" },
      });
    }
    try {
      return {
        turno: service.asignarApellido(actual.id, req.body?.apellido ?? ""),
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      return reply.code(400).send({
        error: { code: "apellido_invalido", message: msg || "Apellido inválido" },
      });
    }
  });

  app.post<{ Params: { boxId: string } }>(
    "/api/boxes/:boxId/enviar-extraccion",
    async (req, reply) => {
      const auth = assertBoxToken(
        service,
        req.params.boxId,
        extractBoxToken(req),
      );
      if (!auth.ok) {
        return reply.code(auth.status).send({
          error: { code: auth.code, message: auth.message },
        });
      }
      const actual = service.getTurnoActualBox(req.params.boxId);
      if (!actual) {
        return reply.code(409).send({
          error: { code: "sin_turno_llamado", message: "No hay turno llamado" },
        });
      }
      try {
        const turno = service.enviarAExtraccion(actual.id);
        notifySala();
        return { turno };
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        return reply.code(400).send({
          error: {
            code: "extraccion_fallo",
            message: msg || "No se pudo enviar a extracción",
          },
        });
      }
    },
  );

  app.get<{ Params: { boxId: string } }>(
    "/api/boxes/:boxId/resumen-dia",
    async (req, reply) => {
      const auth = assertBoxToken(
        service,
        req.params.boxId,
        extractBoxToken(req),
      );
      if (!auth.ok) {
        return reply.code(auth.status).send({
          error: { code: auth.code, message: auth.message },
        });
      }
      return service.resumenDia(req.params.boxId);
    },
  );

  const staticRoot =
    opts.staticRoot ?? path.resolve(__dirname, "../../web/dist");
  if (fs.existsSync(staticRoot)) {
    await app.register(fastifyStatic, {
      root: staticRoot,
      prefix: "/",
      // Fully/Android cachea index.html y deja JS viejo + WAV nuevos
      setHeaders(res, filePath) {
        if (
          filePath.endsWith(".html") ||
          filePath.endsWith("sw-sala.js") ||
          filePath.endsWith("sw-llamador.js")
        ) {
          // @fastify/static tipa res como Reply; header() es lo portable
          (res as { header: (k: string, v: string) => void }).header(
            "Cache-Control",
            "no-store",
          );
        }
      },
    });
    app.get("/", async (_req, reply) => reply.redirect("/turnero/"));
    app.get("/turnero", async (_req, reply) => reply.redirect("/turnero/"));
    app.get("/llamador", async (_req, reply) =>
      reply.redirect("/llamador/demo-box-1/"),
    );
    app.get("/llamador/extraccion", async (_req, reply) =>
      reply.redirect("/llamador/demo-ext/"),
    );
    app.get("/llamador/extraccion/", async (_req, reply) =>
      reply.redirect("/llamador/demo-ext/"),
    );
    app.get("/sala", async (_req, reply) => reply.redirect("/sala/"));
    app.get("/sala/secretaria", async (_req, reply) =>
      reply.redirect("/sala/secretaria/"),
    );
    app.get("/sala/extraccion", async (_req, reply) =>
      reply.redirect("/sala/extraccion/"),
    );
    app.get("/admin", async (_req, reply) => reply.redirect("/admin/"));
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith("/api/")) {
        return reply.code(404).send({
          error: { code: "not_found", message: "No encontrado" },
        });
      }
      reply.header("Cache-Control", "no-store");
      if (req.url.startsWith("/llamador")) {
        return reply.sendFile("llamador/index.html");
      }
      if (req.url.startsWith("/sala")) {
        return reply.sendFile("sala/index.html");
      }
      if (req.url.startsWith("/admin")) {
        return reply.sendFile("admin/index.html");
      }
      return reply.sendFile("turnero/index.html");
    });
  }

  return app;
}

declare module "fastify" {
  interface FastifyInstance {
    salaHub: SalaHub;
    turnosService: TurnosService;
    configStore: ConfigStore;
    backupDir: string;
  }
}

export { APP_DEFAULTS };
