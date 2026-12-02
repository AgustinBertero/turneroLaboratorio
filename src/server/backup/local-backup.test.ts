import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDatabase } from "../db/open.js";
import { migrate } from "../db/migrate.js";
import { createLocalBackup, listLocalBackups } from "./local-backup.js";

describe("createLocalBackup", () => {
  let dbPath: string;
  let backupDir: string;

  beforeEach(() => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "turnos-bak-"));
    dbPath = path.join(root, "turnos.sqlite");
    backupDir = path.join(root, "backups");
    const db = openDatabase(dbPath);
    migrate(db);
    db.prepare(
      `INSERT INTO config (key, value) VALUES ('leyenda', 'backup-test')`,
    ).run();
    db.close();
  });

  afterEach(() => {
    const root = path.dirname(dbPath);
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("copia la SQLite a un archivo timestamped en el directorio de backups", async () => {
    const result = await createLocalBackup({
      dbPath,
      backupDir,
      now: new Date("2026-03-15T03:00:00-03:00"),
    });

    expect(result.fileName).toBe("turnos-2026-03-15T06-00-00Z.sqlite");
    expect(fs.existsSync(result.filePath)).toBe(true);
    expect(fs.statSync(result.filePath).size).toBeGreaterThan(0);

    const restored = openDatabase(result.filePath);
    const row = restored
      .prepare(`SELECT value FROM config WHERE key = 'leyenda'`)
      .get() as { value: string };
    expect(row.value).toBe("backup-test");
    restored.close();

    const listed = listLocalBackups(backupDir);
    expect(listed.some((f) => f.fileName === result.fileName)).toBe(true);
  });

  it("respeta retenicion maxima borrando los mas viejos", async () => {
    await createLocalBackup({
      dbPath,
      backupDir,
      now: new Date("2026-03-15T01:00:00Z"),
      keep: 2,
    });
    await createLocalBackup({
      dbPath,
      backupDir,
      now: new Date("2026-03-15T02:00:00Z"),
      keep: 2,
    });
    await createLocalBackup({
      dbPath,
      backupDir,
      now: new Date("2026-03-15T03:00:00Z"),
      keep: 2,
    });

    const listed = listLocalBackups(backupDir);
    expect(listed).toHaveLength(2);
    expect(listed.map((f) => f.fileName).sort()).toEqual([
      "turnos-2026-03-15T02-00-00Z.sqlite",
      "turnos-2026-03-15T03-00-00Z.sqlite",
    ].sort());
  });
});
