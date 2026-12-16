import { useCallback, useEffect, useMemo, useState } from "react";
import { turnosToCsv, type CsvTurno } from "@shared/csv";

type Stats = {
  fecha: string;
  totales: {
    emitidos: number;
    atendidos: number;
    ausentes: number;
    enEsperaAhora: number;
    derivados: number;
    impresionFallida: number;
    tasaAusenciaPct: number;
  };
  porFila: Array<{
    letra: string;
    nombre: string;
    emitidos: number;
    atendidos: number;
    ausentes: number;
    esperandoAhora: number;
    esperaPromedioMin: number;
    atencionPromedioMin: number;
  }>;
  porBox: Array<{
    id: string;
    nombre: string;
    tipo: string;
    atendidos: number;
    ausentes: number;
    llamados: number;
    llamadosAhora: number;
    esperaPromedioMin: number;
    atencionPromedioMin: number;
  }>;
  tiempoEsperaPromedioMin: number;
  tiempoAtencionPromedioMin: number;
  picosPorHora: Array<{
    hora: string;
    emitidos: number;
    llamados: number;
    atendidos: number;
  }>;
  llamadosAhora: Array<{
    id: string;
    numeroPublico: string;
    apellido: string | null;
    llamadoEn: string;
    boxNombre: string;
    boxTipo: string;
    filaLetra: string;
    filaNombre: string;
  }>;
};

type RangoDia = {
  fecha: string;
  emitidos: number;
  atendidos: number;
  ausentes: number;
  esperaPromedioMin: number;
  atencionPromedioMin: number;
  picoHora: string | null;
  picoCantidad: number;
};

type TurnoRow = CsvTurno & {
  id: string;
  derivado: boolean;
  fechaDia: string;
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

function Bar({
  value,
  max,
  tone,
}: {
  value: number;
  max: number;
  tone?: "brand" | "grey" | "warn";
}) {
  const pct = max > 0 ? Math.max(2, Math.round((value / max) * 100)) : 0;
  return (
    <div className="ad-bar" aria-hidden="true">
      <span
        className={`ad-bar-fill${tone ? ` ${tone}` : ""}`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

export function Dashboard({
  headers,
}: {
  headers: () => Record<string, string>;
}) {
  const [fecha, setFecha] = useState("");
  const [stats, setStats] = useState<Stats | null>(null);
  const [rangoDias, setRangoDias] = useState(7);
  const [rango, setRango] = useState<RangoDia[]>([]);
  const [turnos, setTurnos] = useState<TurnoRow[]>([]);
  const [estado, setEstado] = useState("");
  const [fila, setFila] = useState("");
  const [q, setQ] = useState("");
  const [auto, setAuto] = useState(true);
  const [tick, setTick] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (!auto) return;
    const id = window.setInterval(() => setTick((t) => t + 1), 10000);
    return () => window.clearInterval(id);
  }, [auto]);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(
      () => {
        void (async () => {
          try {
            const qs = fecha ? `?fecha=${encodeURIComponent(fecha)}` : "";
            const sRes = await fetch(`/api/admin/stats${qs}`, {
              headers: headers(),
            });
            if (!sRes.ok) {
              if (!cancelled) setError("No se pudieron cargar las estadísticas");
              return;
            }
            const s = (await sRes.json()) as Stats;
            const turnosQs = new URLSearchParams();
            turnosQs.set("fecha", s.fecha);
            if (estado) turnosQs.set("estado", estado);
            if (fila) turnosQs.set("fila", fila);
            if (q.trim()) turnosQs.set("q", q.trim());
            const [rRes, tRes] = await Promise.all([
              fetch(`/api/admin/stats/rango?dias=${rangoDias}`, {
                headers: headers(),
              }),
              fetch(`/api/admin/turnos?${turnosQs.toString()}`, {
                headers: headers(),
              }),
            ]);
            if (cancelled) return;
            if (!rRes.ok || !tRes.ok) {
              setError("No se pudo cargar el dashboard");
              return;
            }
            const r = (await rRes.json()) as { dias: RangoDia[] };
            const t = (await tRes.json()) as { turnos: TurnoRow[] };
            setError(null);
            setStats(s);
            setRango(r.dias);
            setTurnos(t.turnos);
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
  }, [fecha, rangoDias, estado, fila, q, tick, headers]);

  const comparativa = useMemo(() => {
    const tipos: Array<"secretaria" | "extraccion"> = [
      "secretaria",
      "extraccion",
    ];
    return tipos.map((tipo) => {
      const rows = (stats?.porBox ?? []).filter((b) => b.tipo === tipo);
      const atendidos = rows.reduce((a, b) => a + b.atendidos, 0);
      const ausentes = rows.reduce((a, b) => a + b.ausentes, 0);
      const llamados = rows.reduce((a, b) => a + b.llamados, 0);
      const attnWeighted = rows.reduce(
        (a, b) => a + b.atencionPromedioMin * b.atendidos,
        0,
      );
      return {
        tipo,
        label: tipo === "secretaria" ? "Secretaría" : "Extracción",
        cajas: rows.length,
        atendidos,
        ausentes,
        llamados,
        atencionPromedioMin: atendidos ? attnWeighted / atendidos : 0,
      };
    });
  }, [stats]);

  const maxPico = useMemo(
    () => Math.max(1, ...(stats?.picosPorHora ?? []).map((p) => p.emitidos)),
    [stats],
  );
  const maxFila = useMemo(
    () => Math.max(1, ...(stats?.porFila ?? []).map((p) => p.emitidos)),
    [stats],
  );
  const maxRango = useMemo(
    () => Math.max(1, ...rango.map((d) => d.emitidos)),
    [rango],
  );

  function exportCsv() {
    const csv = turnosToCsv(turnos);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `turnos-${stats?.fecha ?? "dia"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const fechaInput = fecha || stats?.fecha || "";

  return (
    <>
      <section className="ad-card">
        <div className="ad-dash-head">
          <h2>Dashboard · {stats?.fecha ?? "—"}</h2>
          <div className="ad-row" style={{ gap: "0.5rem" }}>
            <label className="ad-inline">
              Fecha
              <input
                type="date"
                value={fechaInput}
                onChange={(e) => setFecha(e.target.value)}
              />
            </label>
            <label className="ad-inline">
              Histórico
              <select
                value={rangoDias}
                onChange={(e) => setRangoDias(Number(e.target.value))}
              >
                <option value={7}>Últimos 7 días</option>
                <option value={30}>Últimos 30 días</option>
              </select>
            </label>
            <button
              type="button"
              className={`ad-btn${auto ? "" : " secondary"}`}
              onClick={() => setAuto((v) => !v)}
              title="Actualiza cada 10 segundos"
            >
              {auto ? "En vivo · 10s" : "En vivo · pausado"}
            </button>
            <button
              type="button"
              className="ad-btn secondary"
              onClick={refresh}
            >
              Actualizar
            </button>
          </div>
        </div>

        {error ? <div className="ad-error">{error}</div> : null}

        {stats ? (
          <>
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
                <div className="n">{stats.totales.enEsperaAhora}</div>
                <div className="l">En espera ahora</div>
              </div>
              <div className="ad-stat">
                <div className="n">{stats.totales.derivados}</div>
                <div className="l">Derivados</div>
              </div>
              <div className="ad-stat">
                <div className="n">{stats.totales.impresionFallida}</div>
                <div className="l">Impresión fallida</div>
              </div>
              <div className="ad-stat">
                <div className="n">{stats.totales.tasaAusenciaPct}%</div>
                <div className="l">Tasa de ausencia</div>
              </div>
              <div className="ad-stat">
                <div className="n">{stats.tiempoEsperaPromedioMin}</div>
                <div className="l">Espera prom. (min)</div>
              </div>
              <div className="ad-stat">
                <div className="n">{stats.tiempoAtencionPromedioMin}</div>
                <div className="l">Atención prom. (min)</div>
              </div>
            </div>

            <div className="ad-sub">
              <h3>Llamando ahora</h3>
              {stats.llamadosAhora.length === 0 ? (
                <p className="ad-muted">Ningún box con turno llamado.</p>
              ) : (
                <div className="ad-calls">
                  {stats.llamadosAhora.map((c) => (
                    <div className="ad-call" key={c.id}>
                      <div className="num">{c.numeroPublico}</div>
                      <div className="who">{c.apellido ?? "—"}</div>
                      <div className="box">
                        {c.boxNombre}{" "}
                        <span className="ad-chip">
                          {c.boxTipo === "extraccion" ? "Extracción" : "Secretaría"}
                        </span>
                      </div>
                      <div className="ad-muted">
                        {c.filaLetra} · {c.filaNombre} · {fmtTime(c.llamadoEn)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : (
          <p className="ad-muted">Cargando…</p>
        )}
      </section>

      {stats ? (
        <section className="ad-card">
          <h2>Comparativa por área</h2>
          <div className="ad-compare">
            {comparativa.map((c) => (
              <div className="ad-call" key={c.tipo}>
                <div className="who">{c.label}</div>
                <div className="ad-muted">{c.cajas} boxes</div>
                <div className="ad-kv">
                  <span>Llamados</span>
                  <strong>{c.llamados}</strong>
                </div>
                <div className="ad-kv">
                  <span>Atendidos</span>
                  <strong>{c.atendidos}</strong>
                </div>
                <div className="ad-kv">
                  <span>Ausentes</span>
                  <strong>{c.ausentes}</strong>
                </div>
                <div className="ad-kv">
                  <span>Atención prom.</span>
                  <strong>{c.atencionPromedioMin.toFixed(1)} min</strong>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {stats ? (
        <section className="ad-card">
          <h2>Por fila</h2>
          <div className="ad-table-wrap">
            <table className="ad-table">
              <thead>
                <tr>
                  <th>Fila</th>
                  <th>Emitidos</th>
                  <th>Atendidos</th>
                  <th>Ausentes</th>
                  <th>Esperando</th>
                  <th>Espera prom.</th>
                  <th>Atención prom.</th>
                </tr>
              </thead>
              <tbody>
                {stats.porFila.map((r) => (
                  <tr key={r.letra}>
                    <td>
                      {r.letra} · {r.nombre}
                    </td>
                    <td>
                      <div className="ad-cell-bar">
                        <span>{r.emitidos}</span>
                        <Bar value={r.emitidos} max={maxFila} />
                      </div>
                    </td>
                    <td>{r.atendidos}</td>
                    <td>{r.ausentes}</td>
                    <td>{r.esperandoAhora}</td>
                    <td>{r.esperaPromedioMin} min</td>
                    <td>{r.atencionPromedioMin} min</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {stats ? (
        <section className="ad-card">
          <h2>Por box</h2>
          <div className="ad-table-wrap">
            <table className="ad-table">
              <thead>
                <tr>
                  <th>Box</th>
                  <th>Tipo</th>
                  <th>Llamados</th>
                  <th>Atendidos</th>
                  <th>Ausentes</th>
                  <th>Espera prom.</th>
                  <th>Atención prom.</th>
                </tr>
              </thead>
              <tbody>
                {stats.porBox.map((b) => (
                  <tr key={b.id}>
                    <td>{b.nombre}</td>
                    <td>{b.tipo === "extraccion" ? "Extracción" : "Secretaría"}</td>
                    <td>{b.llamados}</td>
                    <td>{b.atendidos}</td>
                    <td>{b.ausentes}</td>
                    <td>{b.esperaPromedioMin} min</td>
                    <td>{b.atencionPromedioMin} min</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {stats ? (
        <section className="ad-card">
          <h2>Picos por hora</h2>
          <div className="ad-legend">
            <span><i className="ad-dot brand" /> Emitidos</span>
            <span><i className="ad-dot grey" /> Llamados</span>
            <span><i className="ad-dot ok" /> Atendidos</span>
          </div>
          {stats.picosPorHora.length === 0 ? (
            <p className="ad-muted">Sin turnos en la fecha.</p>
          ) : (
            <div className="ad-bars">
              {stats.picosPorHora.map((p) => (
                <div className="ad-bars-row" key={p.hora}>
                  <span className="ad-bars-label">{p.hora}:00</span>
                  <div className="ad-bars-track">
                    <Bar value={p.emitidos} max={maxPico} tone="brand" />
                    <Bar value={p.llamados} max={maxPico} tone="grey" />
                    <Bar value={p.atendidos} max={maxPico} tone="warn" />
                  </div>
                  <span className="ad-bars-num">
                    {p.emitidos} / {p.llamados} / {p.atendidos}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : null}

      <section className="ad-card">
        <h2>Histórico · últimos {rangoDias} días</h2>
        {rango.length === 0 ? (
          <p className="ad-muted">Cargando…</p>
        ) : (
          <div className="ad-table-wrap">
            <table className="ad-table">
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Emitidos</th>
                  <th>Atendidos</th>
                  <th>Ausentes</th>
                  <th>Espera prom.</th>
                  <th>Atención prom.</th>
                  <th>Pico</th>
                </tr>
              </thead>
              <tbody>
                {rango.map((d) => (
                  <tr key={d.fecha}>
                    <td>
                      <button
                        type="button"
                        className="ad-link"
                        onClick={() => setFecha(d.fecha)}
                        title="Ver ese día"
                      >
                        {d.fecha}
                      </button>
                    </td>
                    <td>
                      <div className="ad-cell-bar">
                        <span>{d.emitidos}</span>
                        <Bar value={d.emitidos} max={maxRango} />
                      </div>
                    </td>
                    <td>{d.atendidos}</td>
                    <td>{d.ausentes}</td>
                    <td>{d.esperaPromedioMin} min</td>
                    <td>{d.atencionPromedioMin} min</td>
                    <td>
                      {d.picoHora ? `${d.picoHora}:00 (${d.picoCantidad})` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="ad-card">
        <div className="ad-dash-head">
          <h2>Turnos del día ({turnos.length})</h2>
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
              {(stats?.porFila ?? []).map((f) => (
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
