import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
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

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export type BuildAppOptions = {
  dbPath: string;
  printer: EscPosPrinter;
  columns?: TicketColumns;
  seedDefaults?: boolean;
  clock?: Clock;
  staticRoot?: string;
  leyenda?: string;
};

export async function buildApp(opts: BuildAppOptions) {
  const db = openDatabase(opts.dbPath);
  migrate(db);
  const clock = opts.clock ?? { now: () => new Date() };
  const service = new TurnosService(db, clock);
  if (opts.seedDefaults) service.seedFilasLaboratorio();

  const columns = opts.columns ?? 32;
  const leyenda =
    opts.leyenda ??
    "Aguarde a ser llamado en la pantalla. Gracias por su visita.";

  const app = Fastify({ logger: false });

  app.addHook("onClose", async () => {
    service.close();
  });

  app.get("/api/health", async () => ({ ok: true }));

  app.get("/api/filas", async () => ({
    filas: service.listFilasActivas(),
  }));

  app.post<{ Body: { filaId?: string } }>("/api/turnos", async (req, reply) => {
    const filaId = req.body?.filaId;
    if (!filaId || typeof filaId !== "string") {
      return reply.code(400).send({
        error: { code: "fila_requerida", message: "Falta filaId" },
      });
    }

    const personasAdelante = service.countEsperando(filaId);
    const result = await emitirConImpresion({
      service,
      filaId,
      printer: opts.printer,
      columns,
      personasAdelante,
      leyenda,
      labNombre: LBC_BRAND.name,
    });

    return reply.code(201).send(result);
  });

  const staticRoot =
    opts.staticRoot ?? path.resolve(__dirname, "../../web/dist");
  const { default: fs } = await import("node:fs");
  if (fs.existsSync(staticRoot)) {
    await app.register(fastifyStatic, {
      root: staticRoot,
      prefix: "/",
    });
    app.get("/", async (_req, reply) => reply.redirect("/turnero/"));
    app.get("/turnero", async (_req, reply) => reply.redirect("/turnero/"));
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith("/api/")) {
        return reply.code(404).send({
          error: { code: "not_found", message: "No encontrado" },
        });
      }
      return reply.sendFile("turnero/index.html");
    });
  }

  return app;
}

export { APP_DEFAULTS };
