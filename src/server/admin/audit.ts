import type Database from "better-sqlite3";

export type AuditEvento = {
  id: number;
  at: string;
  actor: string;
  action: string;
  detail: string;
};

export function recordAudit(
  db: Database.Database,
  input: { at: string; actor: string; action: string; detail?: Record<string, unknown> },
): void {
  db.prepare(
    `INSERT INTO audit_log (at, actor, action, detail) VALUES (?, ?, ?, ?)`,
  ).run(input.at, input.actor, input.action, JSON.stringify(input.detail ?? {}));
}

export function listAudit(db: Database.Database, limit = 50): AuditEvento[] {
  const n = Math.max(1, Math.min(500, Math.floor(limit) || 50));
  return db
    .prepare(
      `SELECT id, at, actor, action, detail FROM audit_log ORDER BY id DESC LIMIT ?`,
    )
    .all(n) as AuditEvento[];
}
