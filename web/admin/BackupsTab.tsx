import { useCallback, useEffect, useState } from "react";

type BackupRow = { fileName: string; bytes: number; mtimeMs: number };

export function BackupsTab({
  headers,
}: {
  headers: () => Record<string, string>;
}) {
  const [backups, setBackups] = useState<BackupRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/backups", { headers: headers() });
    if (!res.ok) {
      setError("No se pudieron cargar los backups");
      return;
    }
    setBackups(((await res.json()) as { backups: BackupRow[] }).backups);
  }, [headers]);

  useEffect(() => {
    void load();
  }, [load]);

  async function runBackup() {
    setBusy(true);
    setError(null);
    setOk(null);
    try {
      const res = await fetch("/api/admin/backups", {
        method: "POST",
        headers: headers(),
      });
      if (!res.ok) {
        setError("No se pudo crear el backup local");
        return;
      }
      const body = (await res.json()) as { backup: { fileName: string } };
      setOk(`Backup local: ${body.backup.fileName}`);
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="ad-card">
      <h2>Backups locales</h2>
      <p className="ad-muted">
        Copia SQLite en el disco del equipo (carpeta <code>data/backups</code>).
        Subida cifrada a la nube: pendiente.
      </p>
      {error ? <div className="ad-error">{error}</div> : null}
      {ok ? <div className="ad-ok">{ok}</div> : null}
      <div>
        <button
          className="ad-btn"
          type="button"
          disabled={busy}
          onClick={() => void runBackup()}
        >
          {busy ? "Creando…" : "Crear backup ahora"}
        </button>
      </div>
      {backups.length === 0 ? (
        <p className="ad-muted">Todavía no hay backups.</p>
      ) : (
        <div className="ad-table-wrap">
          <table className="ad-table">
            <thead>
              <tr>
                <th>Archivo</th>
                <th>Tamaño</th>
                <th>Fecha</th>
              </tr>
            </thead>
            <tbody>
              {backups.map((b) => (
                <tr key={b.fileName}>
                  <td className="ad-mono">{b.fileName}</td>
                  <td>{Math.max(1, Math.round(b.bytes / 1024))} KB</td>
                  <td>{new Date(b.mtimeMs).toLocaleString("es-AR")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
