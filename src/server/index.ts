import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import { buildApp } from "./app.js";
import { APP_DEFAULTS } from "../shared/defaults.js";
import { LBC_BRAND } from "../shared/brand.js";
import type { EscPosPrinter } from "./print/printer.js";
import { EscPosUsb } from "./print/escpos-usb.js";
import { EscPosNetwork } from "./print/escpos-network.js";
import { startLocalBackupScheduler } from "./backup/scheduler.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

class MockPrinter implements EscPosPrinter {
  async print(bytes: Uint8Array): Promise<void> {
    console.log(`[print:mock] ${bytes.byteLength} bytes`);
  }
}

function createPrinter(): EscPosPrinter {
  const mode = process.env.PRINTER_MODE ?? "mock";
  if (mode === "usb") {
    return new EscPosUsb({
      devicePath: process.env.PRINTER_DEVICE ?? "/dev/lp0",
    });
  }
  if (mode === "network") {
    return new EscPosNetwork({
      host: process.env.PRINTER_HOST ?? "127.0.0.1",
      port: Number(process.env.PRINTER_PORT ?? 9100),
    });
  }
  return new MockPrinter();
}

const port = Number(process.env.PORT ?? APP_DEFAULTS.port);
const dbPath = process.env.DATABASE_PATH ?? path.resolve("data/turnos.sqlite");
const backupDir =
  process.env.BACKUP_DIR ?? path.join(path.dirname(dbPath), "backups");
const backupKeep = Number(process.env.BACKUP_KEEP ?? 14);
const backupIntervalMs = Number(
  process.env.BACKUP_INTERVAL_MS ?? 24 * 60 * 60 * 1000,
);
const staticRoot = path.resolve(__dirname, "../../web/dist");

const app = await buildApp({
  dbPath,
  backupDir,
  backupKeep,
  printer: createPrinter(),
  columns: (Number(process.env.PRINTER_COLUMNS ?? 32) === 48 ? 48 : 32),
  seedDefaults: true,
  staticRoot,
});

const backupScheduler = startLocalBackupScheduler({
  dbPath,
  backupDir,
  keep: backupKeep,
  intervalMs: backupIntervalMs,
  runOnStart: process.env.BACKUP_ON_START !== "0",
});
app.addHook("onClose", async () => {
  backupScheduler.stop();
});

await app.listen({ port, host: "0.0.0.0" });

const wss = new WebSocketServer({ server: app.server, path: "/ws" });
wss.on("connection", (socket) => {
  app.salaHub.add(socket);
  app.salaHub.sendSnapshot(
    socket,
    app.attachSalaAudio(app.turnosService.getSalaEstado()),
  );
  socket.on("message", (raw) => {
    try {
      const msg = JSON.parse(String(raw)) as { type?: string };
      if (msg.type === "sala.sync") {
        app.salaHub.sendSnapshot(
          socket,
          app.attachSalaAudio(app.turnosService.getSalaEstado()),
        );
      }
    } catch {
      // ignore
    }
  });
});

console.log(
  `${LBC_BRAND.shortName} turnos listening :${port} db=${dbPath} printer=${process.env.PRINTER_MODE ?? "mock"}`,
);
console.log(`backups  ${backupDir} (keep=${backupKeep})`);
console.log(`turnero  http://127.0.0.1:${port}/turnero/`);
console.log(`llamador http://127.0.0.1:${port}/llamador/demo-sec-1/ (sec)`);
console.log(`         http://127.0.0.1:${port}/llamador/demo-ext-1/ (ext)`);
console.log(`sala     http://127.0.0.1:${port}/sala/`);
console.log(`sala sec http://127.0.0.1:${port}/sala/secretaria/`);
console.log(`sala ext http://127.0.0.1:${port}/sala/extraccion/`);
console.log(`admin    http://127.0.0.1:${port}/admin/  (PIN demo 123456)`);
