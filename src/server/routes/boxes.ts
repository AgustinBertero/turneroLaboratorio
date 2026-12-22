import { assertBoxToken, extractBoxToken } from "../box-auth.js";
import { resolveAreaToken } from "../area-tokens.js";
import type { AppContext } from "./context.js";

export function registerBoxRoutes(ctx: AppContext): void {
  const { app, service, notifySala, imprimirTurno, audit } = ctx;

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
      audit(`box:${req.params.boxId}`, "reprint", {
        turnoId: turno.id,
        numeroPublico: turno.numeroPublico,
        ok: res.ok,
      });
      return { ok: res.ok, printError: res.error, turno: updated };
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
}
