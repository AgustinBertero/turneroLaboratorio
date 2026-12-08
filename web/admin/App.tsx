import { useCallback, useEffect, useState } from "react";
import { applyThemeFromApi } from "../shared/applyTheme";
import { BertiumCredit } from "../shared/BertiumCredit";

type Config = {
  leyenda: string;
  printerColumns: 32 | 48;
  brandGreen: string;
  brandGrey: string;
};

type Box = {
  id: string;
  nombre: string;
  token: string;
  tipo?: "secretaria" | "extraccion";
  filaIds: string[];
};
type ExtTurno = {
  id: string;
  numeroPublico: string;
  apellido: string | null;
};
type Fila = {
  id: string;
  letra: string;
  nombre: string;
  preferencial: boolean;
  esperando: number;
};
type Stats = {
  fecha: string;
  totales: { atendidos: number; ausentes: number; emitidos: number };
  porFila: Array<{ letra: string; nombre: string; atendidos: number; ausentes: number }>;
  porBox: Array<{ nombre: string; atendidos: number; ausentes: number }>;
  tiempoEsperaPromedioMin: number;
  tiempoAtencionPromedioMin: number;
  picosPorHora: Array<{ hora: string; cantidad: number }>;
};
type BackupRow = { fileName: string; bytes: number; mtimeMs: number };

const PIN_KEY = "lbc-admin-pin";

export function App() {
  const [pin, setPin] = useState(() => sessionStorage.getItem(PIN_KEY) ?? "");
  const [pinInput, setPinInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [config, setConfig] = useState<Config | null>(null);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [filas, setFilas] = useState<Fila[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [nuevaFila, setNuevaFila] = useState({ letra: "", nombre: "" });
  const [nuevoBox, setNuevoBox] = useState("");
  const [backups, setBackups] = useState<BackupRow[]>([]);
  const [backupBusy, setBackupBusy] = useState(false);
  const [colaExt, setColaExt] = useState<ExtTurno[]>([]);
  const [boxesExt, setBoxesExt] = useState<Box[]>([]);
  const [despacho, setDespacho] = useState<Record<string, string>>({});

  const headers = useCallback(
    () => ({
      "content-type": "application/json",
      "x-admin-pin": pin,
    }),
    [pin],
  );

  const load = useCallback(async () => {
    if (!pin) return;
    setError(null);
    const [c, b, f, s, bk, ex] = await Promise.all([
      fetch("/api/admin/config", { headers: headers() }),
      fetch("/api/admin/boxes", { headers: headers() }),
      fetch("/api/filas"),
      fetch("/api/admin/stats", { headers: headers() }),
      fetch("/api/admin/backups", { headers: headers() }),
      fetch("/api/admin/extraccion/cola", { headers: headers() }),
    ]);
    if (
      c.status === 401 ||
      b.status === 401 ||
      s.status === 401 ||
      bk.status === 401 ||
      ex.status === 401
    ) {
      sessionStorage.removeItem(PIN_KEY);
      setPin("");
      setError("PIN inválido");
      return;
    }
    if (!c.ok || !b.ok || !f.ok || !s.ok || !bk.ok || !ex.ok) {
      setError("No se pudo cargar el panel");
      return;
    }
    setConfig((await c.json()) as Config);
    setBoxes(((await b.json()) as { boxes: Box[] }).boxes);
    setFilas(((await f.json()) as { filas: Fila[] }).filas);
    setStats((await s.json()) as Stats);
    setBackups(((await bk.json()) as { backups: BackupRow[] }).backups);
    const ext = (await ex.json()) as { turnos: ExtTurno[]; boxes: Box[] };
    setColaExt(ext.turnos);
    setBoxesExt(ext.boxes);
  }, [headers, pin]);

  useEffect(() => {
    void applyThemeFromApi();
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    sessionStorage.setItem(PIN_KEY, pinInput);
    setPin(pinInput);
  }

  async function saveConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!config) return;
    setOk(null);
    const res = await fetch("/api/admin/config", {
      method: "PUT",
      headers: headers(),
      body: JSON.stringify(config),
    });
    if (!res.ok) {
      setError("No se pudo guardar la config");
      return;
    }
    setConfig((await res.json()) as Config);
    await applyThemeFromApi();
    setOk("Configuración guardada");
  }

  async function createFila(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin/filas", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        letra: nuevaFila.letra,
        nombre: nuevaFila.nombre,
        preferencial: false,
      }),
    });
    if (!res.ok) {
      setError("No se pudo crear la fila");
      return;
    }
    setNuevaFila({ letra: "", nombre: "" });
    setOk("Fila creada");
    await load();
  }

  async function createBox(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/admin/boxes", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ nombre: nuevoBox }),
    });
    if (!res.ok) {
      setError("No se pudo crear el box");
      return;
    }
    setNuevoBox("");
    setOk("Box creado");
    await load();
  }

  async function runBackup() {
    setBackupBusy(true);
    setOk(null);
    setError(null);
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
      setBackupBusy(false);
    }
  }

  if (!pin) {
    return (
      <div className="ad-shell">
        <form className="ad-login ad-card" onSubmit={(e) => void login(e)}>
          <div className="ad-brand">
            <img
              src="/brand/logo-lbc-white.png"
              alt="Laboratorio Bioquímico Central"
            />
            <h1>Admin turnos</h1>
          </div>
          <p>PIN de 6 dígitos (local demo: 123456)</p>
          {error ? <div className="ad-error">{error}</div> : null}
          <label>
            PIN
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              autoComplete="one-time-code"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              autoFocus
            />
          </label>
          <button className="ad-btn" type="submit">
            Entrar
          </button>
        </form>
        <BertiumCredit />
      </div>
    );
  }

  return (
    <div className="ad-shell">
      <header className="ad-brand">
        <img src="/brand/logo-lbc-white.png" alt="LBC" />
        <div>
          <h1>Administración</h1>
          <div style={{ color: "var(--grey)", fontSize: "0.9rem" }}>
            Laboratorio Bioquímico Central
          </div>
        </div>
        <button
          type="button"
          className="ad-btn secondary"
          style={{ marginLeft: "auto" }}
          onClick={() => {
            sessionStorage.removeItem(PIN_KEY);
            setPin("");
          }}
        >
          Salir
        </button>
      </header>

      {error ? <div className="ad-error">{error}</div> : null}
      {ok ? <div className="ad-ok">{ok}</div> : null}

      {stats ? (
        <section className="ad-card">
          <h2>Estadísticas · {stats.fecha}</h2>
          <div className="ad-stats">
            <div className="ad-stat">
              <div className="n">{stats.totales.emitidos}</div>
              <div className="l">Emitidos</div>
            </div>
            <div className="ad-stat">
              <div className="n">{stats.totales.atendidos}</div>
              <div className="l">Atendidos</div>
            </div>
            <div className="ad-stat">
              <div className="n">{stats.totales.ausentes}</div>
              <div className="l">Ausentes</div>
            </div>
            <div className="ad-stat">
              <div className="n">{stats.tiempoEsperaPromedioMin}</div>
              <div className="l">Espera media (min)</div>
            </div>
            <div className="ad-stat">
              <div className="n">{stats.tiempoAtencionPromedioMin}</div>
              <div className="l">Atención media (min)</div>
            </div>
          </div>
          <table className="ad-table">
            <thead>
              <tr>
                <th>Fila</th>
                <th>Atendidos</th>
                <th>Ausentes</th>
              </tr>
            </thead>
            <tbody>
              {stats.porFila.map((r) => (
                <tr key={r.letra}>
                  <td>
                    {r.letra} · {r.nombre}
                  </td>
                  <td>{r.atendidos}</td>
                  <td>{r.ausentes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      {config ? (
        <form className="ad-card" onSubmit={(e) => void saveConfig(e)}>
          <h2>Configuración</h2>
          <label>
            Leyenda del ticket (máx 120)
            <textarea
              maxLength={120}
              value={config.leyenda}
              onChange={(e) => setConfig({ ...config, leyenda: e.target.value })}
            />
          </label>
          <div className="ad-row">
            <label>
              Ancho impresión
              <select
                value={config.printerColumns}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    printerColumns: Number(e.target.value) === 48 ? 48 : 32,
                  })
                }
              >
                <option value={32}>32 cols (58 mm)</option>
                <option value={48}>48 cols (80 mm)</option>
              </select>
            </label>
            <label>
              Verde marca
              <input
                value={config.brandGreen}
                onChange={(e) =>
                  setConfig({ ...config, brandGreen: e.target.value })
                }
              />
            </label>
            <label>
              Gris marca
              <input
                value={config.brandGrey}
                onChange={(e) =>
                  setConfig({ ...config, brandGrey: e.target.value })
                }
              />
            </label>
          </div>
          <button className="ad-btn" type="submit">
            Guardar config
          </button>
        </form>
      ) : null}

      <section className="ad-card">
        <h2>Filas</h2>
        <table className="ad-table">
          <thead>
            <tr>
              <th>Letra</th>
              <th>Nombre</th>
              <th>Pref.</th>
              <th>Espera</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.id}>
                <td>{f.letra}</td>
                <td>{f.nombre}</td>
                <td>{f.preferencial ? "sí" : "no"}</td>
                <td>{f.esperando}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <form className="ad-row" onSubmit={(e) => void createFila(e)}>
          <label>
            Letra
            <input
              maxLength={2}
              value={nuevaFila.letra}
              onChange={(e) =>
                setNuevaFila({ ...nuevaFila, letra: e.target.value })
              }
              required
            />
          </label>
          <label>
            Nombre
            <input
              value={nuevaFila.nombre}
              onChange={(e) =>
                setNuevaFila({ ...nuevaFila, nombre: e.target.value })
              }
              required
            />
          </label>
          <button className="ad-btn" type="submit">
            Agregar fila
          </button>
        </form>
      </section>

      <section className="ad-card">
        <h2>Boxes</h2>
        <table className="ad-table">
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Tipo</th>
              <th>URL llamador</th>
            </tr>
          </thead>
          <tbody>
            {boxes.map((b) => (
              <tr key={b.id}>
                <td>{b.nombre}</td>
                <td>{b.tipo ?? "secretaria"}</td>
                <td className="ad-mono">/llamador/{b.token}/</td>
              </tr>
            ))}
          </tbody>
        </table>
        <form className="ad-row" onSubmit={(e) => void createBox(e)}>
          <label>
            Nombre del box
            <input
              value={nuevoBox}
              onChange={(e) => setNuevoBox(e.target.value)}
              required
            />
          </label>
          <button className="ad-btn" type="submit">
            Agregar box
          </button>
        </form>
      </section>

      <section className="ad-card">
        <h2>Cola extracción</h2>
        <p style={{ color: "var(--grey)", marginTop: 0 }}>
          Pacientes ya ingresados. Elegí box de extracción y llamá (mismo número).
        </p>
        {colaExt.length === 0 ? (
          <p style={{ color: "var(--grey)" }}>Nadie en espera de extracción.</p>
        ) : (
          <table className="ad-table">
            <thead>
              <tr>
                <th>Número</th>
                <th>Apellido</th>
                <th>Box</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {colaExt.map((t) => (
                <tr key={t.id}>
                  <td className="ad-mono">{t.numeroPublico}</td>
                  <td>{t.apellido ?? "—"}</td>
                  <td>
                    <select
                      aria-label={`Box para ${t.numeroPublico}`}
                      value={despacho[t.id] ?? boxesExt[0]?.id ?? ""}
                      onChange={(e) =>
                        setDespacho({ ...despacho, [t.id]: e.target.value })
                      }
                    >
                      {boxesExt.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.nombre}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="ad-btn"
                      onClick={() =>
                        void (async () => {
                          const boxId = despacho[t.id] ?? boxesExt[0]?.id;
                          if (!boxId) return;
                          setError(null);
                          const res = await fetch(
                            `/api/admin/turnos/${t.id}/llamar-en-box`,
                            {
                              method: "POST",
                              headers: headers(),
                              body: JSON.stringify({ boxId }),
                            },
                          );
                          if (!res.ok) {
                            setError("No se pudo llamar en ese box");
                            return;
                          }
                          setOk(`Llamado ${t.numeroPublico}`);
                          await load();
                        })()
                      }
                    >
                      Llamar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="ad-card">
        <h2>Backups locales</h2>
        <p style={{ color: "var(--grey)", marginTop: 0 }}>
          Copia SQLite en disco del equipo. Subida a la nube: más adelante.
        </p>
        <button
          className="ad-btn"
          type="button"
          disabled={backupBusy}
          onClick={() => void runBackup()}
        >
          {backupBusy ? "Creando…" : "Crear backup ahora"}
        </button>
        {backups.length === 0 ? (
          <p style={{ color: "var(--grey)" }}>Todavía no hay backups.</p>
        ) : (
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
        )}
      </section>

      <BertiumCredit />
    </div>
  );
}
