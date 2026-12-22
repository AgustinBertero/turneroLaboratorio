import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import fastifyStatic from "@fastify/static";
import type { AppContext } from "./context.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export async function registerStaticRoutes(
  ctx: AppContext,
  staticRootOverride?: string,
): Promise<void> {
  const { app } = ctx;

  const staticRoot =
    staticRootOverride ?? path.resolve(__dirname, "../../../web/dist");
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
}
