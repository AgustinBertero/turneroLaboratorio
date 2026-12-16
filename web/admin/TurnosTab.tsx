import { useCallback, useEffect, useState } from "react";
import { turnosToCsv, type CsvTurno } from "@shared/csv";

type TurnoRow = CsvTurno & {
  id: string;
  derivado: boolean;
  fechaDia: string;
};

type ExtTurno = {
  id: string;
  numeroPublico: string;
  apellido: string | null;
};

type BoxOption = {
  id: string;
  nombre: string;
  tipo: string;
};

type FilaAdmin = {
  letra: string;
  nombre: string;
  activa: boolean;
  visibleTurnero: boolean;
};

function fmtTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Argentina/Cordoba",
  });
}

function hoyCordoba(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Cordoba",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function TurnosTab({
  headers,
}: {
  headers: () => Record<string, string>;
}) {
  const [desde, setDesde] = useState(hoyCordoba);
  const [hasta, setHasta] = useState(hoyCordoba);
  const [estado, setEstado] = useState("");
  const [fila, setFila] = useState("");
  const [q, setQ] = useState("");
  const [turnos, setTurnos] = useState<TurnoRow[]>([]);
  const [filas, setFilas] = useState<FilaAdmin[]>([]);
  const [colaExt, setColaExt] = useState<ExtTurno[]>([]);
  const [boxesExt, setBoxesExt] = useState<BoxOption[]>([]);
  const [despacho, setDespacho] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 10000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(
      () => {
        void (async () => {
          try {
            if (desde && hasta && desde > hasta) {
              setError("La fecha «desde» no puede ser mayor que «hasta»");
              return;
            }
            const qs = new URLSearchParams();
            if (desde) qs.set("desde", desde);
            if (hasta) qs.set("hasta", hasta);
            if (estado) qs.set("estado", estado);
            if (fila) qs.set("fila", fila);
            if (q.trim()) qs.set("q", q.trim());
            const [tRes, fRes, exRes] = await Promise.all([
              fetch(`/api/admin/turnos?${qs.toString()}`, { headers: headers() }),
              fetch("/api/admin/filas", { headers: headers() }),
              fetch("/api/admin/extraccion/cola", { headers: headers() }),
            ]);
            if (cancelled) return;
            if (!tRes.ok || !fRes.ok || !exRes.ok) {
              setError("No se pudieron cargar los turnos");
              return;
            }
            const t = (await tRes.json()) as { turnos: TurnoRow[] };
            const f = (await fRes.json()) as { filas: FilaAdmin[] };
            const ex = (await exRes.json()) as {
              turnos: ExtTurno[];
              boxes: BoxOption[];
            };
            setError(null);
            setTurnos(t.turnos);
            setFilas(f.filas);
            setColaExt(ex.turnos);
            setBoxesExt(ex.boxes);
          } catch {
            if (!cancelled) setError("Sin conexión con el servidor");
          }
        })();
      },
      q.trim() ? 250 : 0,
    );
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [desde, hasta, estado, fila, q, tick, headers]);

  function exportCsv() {
    const csv = turnosToCsv(turnos);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `turnos-${desde || "inicio"}_${hasta || "fin"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function reimprimir(turnoId: string, numeroPublico: string) {
    setError(null);
    setOk(null);
    const res = await fetch(`/api/admin/turnos/${turnoId}/reimprimir`, {
      method: "POST",
      headers: headers(),
    });
    if (!res.ok) {
      setError("No se pudo reimprimir el ticket");
      return;
    }
    const body = (await res.json()) as {
      ok: boolean;
      printError?: string | null;
    };
    if (!body.ok) {
      setError(
        `No se pudo imprimir ${numeroPublico}: ${body.printError ?? "error"}`,
      );
      return;
    }
    setOk(`Ticket ${numeroPublico} reimpreso`);
    reload();
  }

  async function llamarEnBox(turnoId: string, numeroPublico: string) {
    const boxId = despacho[turnoId] ?? boxesExt[0]?.id;
    if (!boxId) return;
    setError(null);
    const res = await fetch(`/api/admin/turnos/${turnoId}/llamar-en-box`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ boxId }),
    });
    if (!res.ok) {
      setError("No se pudo llamar en ese box");
      return;
    }
    setOk(`Llamado ${numeroPublico}`);
    reload();
  }

  return (
    <>
      {error ? <div className="ad-error">{error}</div> : null}
      {ok ? <div className="ad-ok">{ok}</div> : null}

      <section className="ad-card">
        <div className="ad-dash-head">
          <h2>Turnos ({turnos.length})</h2>
          <button
            type="button"
            className="ad-btn secondary"
            onClick={exportCsv}
            disabled={turnos.length === 0}
          >
            Exportar CSV
          </button>
        </div>
        <div className="ad-row">
          <label className="ad-inline">
            Desde
            <input
              type="date"
              value={desde}
              onChange={(e) => setDesde(e.target.value)}
            />
          </label>
          <label className="ad-inline">
            Hasta
            <input
              type="date"
              value={hasta}
              onChange={(e) => setHasta(e.target.value)}
            />
          </label>
          <label className="ad-inline">
            Estado
            <select value={estado} onChange={(e) => setEstado(e.target.value)}>
              <option value="">Todos</option>
              <option value="esperando">Esperando</option>
              <option value="llamado">Llamado</option>
              <option value="atendido">Atendido</option>
              <option value="ausente">Ausente</option>
            </select>
          </label>
          <label className="ad-inline">
            Fila
            <select value={fila} onChange={(e) => setFila(e.target.value)}>
              <option value="">Todas</option>
              {filas.map((f) => (
                <option key={f.letra} value={f.letra}>
                  {f.letra} · {f.nombre}
                </option>
              ))}
            </select>
          </label>
          <label className="ad-inline" style={{ flex: 2 }}>
            Buscar apellido o número
            <input
              type="search"
              value={q}
              placeholder="Ej. Pérez o A-001"
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
        </div>
        {turnos.length === 0 ? (
          <p className="ad-muted">No hay turnos con esos filtros.</p>
        ) : (
          <div className="ad-table-wrap">
            <table className="ad-table">
              <thead>
                <tr>
                  <th>Número</th>
                  <th>Apellido</th>
                  <th>Fila</th>
                  <th>Box</th>
                  <th>Estado</th>
                  <th>Impreso</th>
                  <th>Emitido</th>
                  <th>Llamado</th>
                  <th>Cerrado</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {turnos.slice(0, 200).map((t) => (
                  <tr key={t.id}>
                    <td className="ad-mono">{t.numeroPublico}</td>
                    <td>{t.apellido ?? "—"}</td>
                    <td>
                      {t.filaLetra}
                      {t.derivado ? " · derivado" : ""}
                    </td>
                    <td>{t.boxNombre ?? "—"}</td>
                    <td>{t.estado}</td>
                    <td>{t.impreso ? "sí" : "no"}</td>
                    <td>{fmtTime(t.emitidoEn)}</td>
                    <td>{fmtTime(t.llamadoEn)}</td>
                    <td>{fmtTime(t.cerradoEn)}</td>
                    <td>
                      <button
                        type="button"
                        className="ad-btn secondary"
                        onClick={() =>
                          void reimprimir(t.id, t.numeroPublico)
                        }
                        title="Reimprimir ticket con el mismo número"
                      >
                        Reimprimir
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="ad-card">
        <h2>Cola extracción · despacho</h2>
        <p className="ad-muted">
          Pacientes ya ingresados en secretaría. Elegí el box de extracción y
          llamá (conserva el mismo número).
        </p>
        {colaExt.length === 0 ? (
          <p className="ad-muted">Nadie en espera de extracción.</p>
        ) : (
          <div className="ad-table-wrap">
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
                          void llamarEnBox(t.id, t.numeroPublico)
                        }
                      >
                        Llamar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
