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
import { listAudit, recordAudit } from "./admin/audit.js";
import {
  registerAdminRoutes,
  registerBoxRoutes,
  registerPublicRoutes,
  registerStaticRoutes,
  type AppContext,
} from "./routes/index.js";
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
  /** Logger de Fastify (default false; en producción pasa { level: "info" }). */
  logger?: boolean | Record<string, unknown>;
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
  const app = Fastify({ logger: opts.logger ?? false });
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

  // Lockout simple anti fuerza bruta del PIN (LAN): 5 fallos -> 60 s de bloqueo.
  let pinFails = 0;
  let pinBlockedUntilMs = 0;
  const denyAdmin = (
    req: { headers: Record<string, string | string[] | undefined> },
    reply: {
      code: (n: number) => { send: (b: unknown) => unknown };
    },
  ): boolean => {
    const nowMs = clock.now().getTime();
    if (pinBlockedUntilMs > nowMs) {
      reply.code(429).send({
        error: {
          code: "pin_bloqueado",
          message: "Demasiados intentos. Probá de nuevo en un minuto.",
        },
      });
      return true;
    }
    if (requireAdmin(req.headers["x-admin-pin"])) {
      pinFails = 0;
      return false;
    }
    pinFails += 1;
    if (pinFails >= 5) {
      pinBlockedUntilMs = nowMs + 60_000;
      pinFails = 0;
    }
    reply.code(401).send({
      error: { code: "pin_invalido", message: "PIN admin inválido" },
    });
    return true;
  };

  const audit = (
    actor: string,
    action: string,
    detail?: Record<string, unknown>,
  ) => {
    try {
      recordAudit(db, {
        at: clock.now().toISOString(),
        actor,
        action,
        detail,
      });
    } catch {
      // auditoría nunca debe romper la operación
    }
  };

  // Heartbeat del turnero (kiosco): lo usa el watchdog para detectar cuelgues.
  let lastTurneroPingMs: number | null = null;
  const turneroHeartbeat = {
    ping(): void {
      lastTurneroPingMs = clock.now().getTime();
    },
    seenAgoMs(): number | null {
      return lastTurneroPingMs === null
        ? null
        : clock.now().getTime() - lastTurneroPingMs;
    },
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

  const ctx: AppContext = {
    app,
    db,
    clock,
    service,
    config,
    hub,
    backupDir,
    backupKeep,
    dbPath: opts.dbPath,
    denyAdmin,
    audit,
    notifySala,
    registrarImpresion,
    imprimirTurno,
    turneroHeartbeat,
    printerFor,
    pkgVersion,
    gitCommit,
  };
  registerPublicRoutes(ctx);
  registerAdminRoutes(ctx);
  registerBoxRoutes(ctx);
  await registerStaticRoutes(ctx, opts.staticRoot);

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
