import { createLocalBackup } from "./local-backup.js";

export type BackupSchedulerOptions = {
  dbPath: string;
  backupDir: string;
  /** Intervalo en ms (default 24h). */
  intervalMs?: number;
  keep?: number;
  /** Si true, corre un backup al arrancar. */
  runOnStart?: boolean;
  log?: (msg: string) => void;
};

/**
 * Backup local periódico en-proceso (sin cron externo).
 * Subida a la nube: más adelante.
 */
export function startLocalBackupScheduler(opts: BackupSchedulerOptions): {
  stop: () => void;
  runNow: () => Promise<Awaited<ReturnType<typeof createLocalBackup>>>;
} {
  const intervalMs = opts.intervalMs ?? 24 * 60 * 60 * 1000;
  const log = opts.log ?? ((m) => console.log(m));

  const runNow = async () => {
    const result = await createLocalBackup({
      dbPath: opts.dbPath,
      backupDir: opts.backupDir,
      keep: opts.keep,
    });
    log(`[backup] local ${result.fileName} (${result.bytes} bytes)`);
    return result;
  };

  if (opts.runOnStart) {
    void runNow().catch((err) => {
      log(`[backup] error al iniciar: ${err instanceof Error ? err.message : err}`);
    });
  }

  const timer = setInterval(() => {
    void runNow().catch((err) => {
      log(`[backup] error: ${err instanceof Error ? err.message : err}`);
    });
  }, intervalMs);
  timer.unref?.();

  return {
    stop: () => clearInterval(timer),
    runNow,
  };
}
