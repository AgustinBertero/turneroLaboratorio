import type Database from "better-sqlite3";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { ConfigStore } from "../admin/config.js";
import type { TurnosService, Turno, Clock } from "../domain/turnos.js";
import type { EscPosPrinter } from "../print/printer.js";
import type { SalaHub } from "../ws/hub.js";

export type DenyAdmin = (
  req: Pick<FastifyRequest, "headers">,
  reply: FastifyReply,
) => boolean;

export interface AppContext {
  app: import("fastify").FastifyInstance;
  db: Database.Database;
  clock: Clock;
  service: TurnosService;
  config: ConfigStore;
  hub: SalaHub;
  backupDir: string;
  backupKeep: number;
  dbPath: string;
  printerFor: () => EscPosPrinter;
  denyAdmin: DenyAdmin;
  audit: (
    actor: string,
    action: string,
    detail?: Record<string, unknown>,
  ) => void;
  notifySala: () => void;
  registrarImpresion: (
    bytes: Uint8Array,
  ) => Promise<{ ok: boolean; error: string | null }>;
  imprimirTurno: (
    turno: Turno,
  ) => Promise<{ ok: boolean; error: string | null }>;
  turneroHeartbeat: { ping: () => void; seenAgoMs: () => number | null };
  pkgVersion: string;
  gitCommit: string;
}
