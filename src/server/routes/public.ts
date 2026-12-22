import { emitirConImpresion } from "../print/emitir-con-impresion.js";
import { LBC_BRAND } from "../../shared/brand.js";
import type { AppContext } from "./context.js";

export function registerPublicRoutes(ctx: AppContext): void {
  const {
    app, service, config, clock, printerFor, pkgVersion, gitCommit,
    turneroHeartbeat, notifySala,
  } = ctx;

  app.get("/api/health", async () => ({
    ok: true,
    version: pkgVersion,
    commit: gitCommit,
    turneroSeenAgoMs: turneroHeartbeat.seenAgoMs(),
  }));

  app.post("/api/turnero/heartbeat", async () => {
    turneroHeartbeat.ping();
    return { ok: true };
  });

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
}
