import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

export type LocalBackupResult = {
  fileName: string;
  filePath: string;
  bytes: number;
  createdAt: string;
};

export type CreateLocalBackupOptions = {
  dbPath: string;
  backupDir: string;
  now?: Date;
  /** Cuántos backups conservar (default 14). */
  keep?: number;
};

function stamp(now: Date): string {
  return now
    .toISOString()
    .replace(/\.\d{3}Z$/, "Z")
    .replace(/:/g, "-");
}

export async function createLocalBackup(
  opts: CreateLocalBackupOptions,
): Promise<LocalBackupResult> {
  const now = opts.now ?? new Date();
  const keep = opts.keep ?? 14;
  fs.mkdirSync(opts.backupDir, { recursive: true });

  const fileName = `turnos-${stamp(now)}.sqlite`;
  const filePath = path.join(opts.backupDir, fileName);

  const source = new Database(opts.dbPath, {
    readonly: true,
    fileMustExist: true,
  });
  try {
    await source.backup(filePath);
  } finally {
    source.close();
  }

  pruneOldBackups(opts.backupDir, keep);

  return {
    fileName,
    filePath,
    bytes: fs.statSync(filePath).size,
    createdAt: now.toISOString(),
  };
}

export function listLocalBackups(
  backupDir: string,
): Array<{ fileName: string; filePath: string; bytes: number; mtimeMs: number }> {
  if (!fs.existsSync(backupDir)) return [];
  return fs
    .readdirSync(backupDir)
    .filter((f) => f.startsWith("turnos-") && f.endsWith(".sqlite"))
    .map((fileName) => {
      const filePath = path.join(backupDir, fileName);
      const st = fs.statSync(filePath);
      return {
        fileName,
        filePath,
        bytes: st.size,
        mtimeMs: st.mtimeMs,
      };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);
}

function pruneOldBackups(backupDir: string, keep: number): void {
  const listed = listLocalBackups(backupDir);
  for (const old of listed.slice(keep)) {
    fs.unlinkSync(old.filePath);
  }
}
