import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openDatabase } from "./db/open.js";
import { migrate } from "./db/migrate.js";
import { TurnosService, type Clock } from "./domain/turnos.js";
import { emitirConImpresion } from "./print/emitir-con-impresion.js";
import type { EscPosPrinter } from "./print/printer.js";
import type { TicketColumns } from "./print/ticket.js";
import { LBC_BRAND } from "../shared/brand.js";
import { APP_DEFAULTS } from "../shared/defaults.js";
import { assertBoxToken, extractBoxToken } from "./box-auth.js";
import { SalaHub } from "./ws/hub.js";
import { ConfigStore } from "./admin/config.js";
import { getAdminStats } from "./admin/stats.js";
import {
  createLocalBackup,
  listLocalBackups,
} from "./backup/local-backup.js";
import { VoiceAnnounceService } from "./voice/announce.js";
import type { SalaSnapshot } from "../shared/ws-reconnect.js";
const __dirname = path.dirname(fileURLToPath(import.meta.url));

export type BuildAppOptions = {
  dbPath: string;
  /** Directorio de backups locales (default: <dir-db>/backups). */
  backupDir?: string;
  /** Retención máxima de backups locales. */
  backupKeep?: number;
  printer: EscPosPrinter;
  columns?: TicketColumns;
  seedDefaults?: boolean;
  clock?: Clock;
  staticRoot?: string;
  leyenda?: string;
  /** PIN inicial local / tests (default 123456 si seedDefaults). */
  adminPin?: string;
  /** Cache de anuncios WAV únicos. */
  voiceCacheDir?: string;
  /** Directorio de fragmentos /voz/*.wav */
  voiceFragmentsDir?: string;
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
  config.ensureDefaults(initialPin);
  if (opts.leyenda) config.update({ leyenda: opts.leyenda });
  if (opts.columns) config.update({ printerColumns: opts.columns });

  if (opts.seedDefaults) {
    service.seedFilasLaboratorio();
    service.seedBoxDemo();
  }

  const hub = new SalaHub();
  const staticRootDefault = path.resolve(__dirname, "../../web/dist");
  const fragmentsDir =
    opts.voiceFragmentsDir ??
    (fs.existsSync(path.join(opts.staticRoot ?? staticRootDefault, "voz"))
      ? path.join(opts.staticRoot ?? staticRootDefault, "voz")
      : path.resolve(__dirname, "../../web/public/voz"));
  const voice = new VoiceAnnounceService({
    cacheDir:
      opts.voiceCacheDir ??
      path.join(path.dirname(opts.dbPath), "voz-anuncios"),
    fragmentsDir,
  });
  const app = Fastify({ logger: false });

  function attachAudio(
    snap: ReturnType<TurnosService["getSalaEstado"]>,
  ): SalaSnapshot {
    if (!snap.actual) return snap;
    try {
      const audioUrl = voice.ensure(
        snap.actual.numeroPublico,
        snap.actual.boxNombre,
      );
      return { ...snap, actual: { ...snap.actual, audioUrl } };
    } catch {
      return { ...snap, actual: { ...snap.actual, audioUrl: null } };
    }
  }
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
  app.decorate("attachSalaAudio", attachAudio);

  const requireAdmin = (pin: string | string[] | undefined) => {
    const value = Array.isArray(pin) ? pin[0] : pin;
    return config.verifyAdminPin(value ?? null);
  };

  app.addHook("onClose", async () => {
    service.close();
  });

  const notifySala = () => {
    const snap = attachAudio(service.getSalaEstado());
    if (snap.actual) hub.broadcastLlamado(snap.actual);
    hub.broadcastSnapshot(snap);
  };

  app.get("/api/health", async () => ({ ok: true }));

  /** Tema público (sin PIN) para pintar tokens en turnero/sala/llamador. */
  app.get("/api/theme", async () => {
    const cfg = config.get();
    return {
      brandGreen: cfg.brandGreen,
      brandGrey: cfg.brandGrey,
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
      printer: opts.printer,
      columns: cfg.printerColumns,
      personasAdelante,
      leyenda: cfg.leyenda,
      labNombre: LBC_BRAND.name,
    });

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
    return config.get();
  });

  app.put<{
    Body: {
      leyenda?: string;
      printerColumns?: 32 | 48;
      brandGreen?: string;
      brandGrey?: string;
      adminPin?: string;
    };
  }>("/api/admin/config", async (req, reply) => {
    if (!requireAdmin(req.headers["x-admin-pin"])) {
      return reply.code(401).send({
        error: { code: "pin_invalido", message: "PIN admin inválido" },
      });
    }
    const body = req.body ?? {};
    if (body.adminPin) config.setAdminPin(body.adminPin);
    return config.update({
      leyenda: body.leyenda,
      printerColumns: body.printerColumns,
      brandGreen: body.brandGreen,
      brandGrey: body.brandGrey,
    });
  });

  app.get("/api/admin/boxes", async (req, reply) => {
    if (!requireAdmin(req.headers["x-admin-pin"])) {
      return reply.code(401).send({
        error: { code: "pin_invalido", message: "PIN admin inválido" },
      });
    }
    return { boxes: service.listBoxes() };
  });

  app.post<{
    Body: { nombre?: string; filaIds?: string[] };
  }>("/api/admin/boxes", async (req, reply) => {
    if (!requireAdmin(req.headers["x-admin-pin"])) {
      return reply.code(401).send({
        error: { code: "pin_invalido", message: "PIN admin inválido" },
      });
    }
    const nombre = req.body?.nombre?.trim();
    const filaIds = req.body?.filaIds ?? service.listFilasActivas().map((f) => f.id);
    if (!nombre) {
      return reply.code(400).send({
        error: { code: "nombre_requerido", message: "Falta nombre" },
      });
    }
    const id = service.createBox({ nombre, filaIds });
    const box = service.getBox(id)!;
    return reply.code(201).send({ box: { ...box, filaIds } });
  });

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

  app.get("/api/admin/stats", async (req, reply) => {
    if (!requireAdmin(req.headers["x-admin-pin"])) {
      return reply.code(401).send({
        error: { code: "pin_invalido", message: "PIN admin inválido" },
      });
    }
    return getAdminStats(db, clock);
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

  app.get<{ Querystring: { tipo?: string } }>(
    "/api/sala/estado",
    async (req) => {
      const tipo = req.query.tipo;
      const snap =
        tipo === "secretaria" || tipo === "extraccion"
          ? service.getSalaEstado({ tipo })
          : service.getSalaEstado();
      return attachAudio(snap);
    },
  );

  app.get<{ Params: { file: string } }>(
    "/api/sala/anuncio/:file",
    async (req, reply) => {
      const hash = req.params.file.replace(/\.wav$/i, "");
      const buf = voice.readCached(hash);
      if (!buf) {
        return reply.code(404).send({
          error: { code: "anuncio_no_encontrado", message: "Sin audio" },
        });
      }
      return reply
        .header("Cache-Control", "public, max-age=86400")
        .type("audio/wav")
        .send(buf);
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
    attachSalaAudio: (
      snap: ReturnType<TurnosService["getSalaEstado"]>,
    ) => SalaSnapshot;
  }
}

export { APP_DEFAULTS };
