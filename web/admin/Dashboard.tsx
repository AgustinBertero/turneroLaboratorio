import { useCallback, useEffect, useMemo, useState } from "react";
import { rangoToCsv } from "@shared/dashboard-csv";
import {
  filasTabla,
  horaRangoLabel,
  rangoVacio,
  sinDatosStats,
} from "@shared/admin-charts";
import { AreaDonut, TrendChart } from "./Charts";

type Stats = {
  fecha: string;
  desde: string;
  hasta: string;
  totales: {
    emitidos: number;
    atendidos: number;
    ausentes: number;
    enEsperaAhora: number;
    derivados: number;
    enviadosExtraccion: number;
    impresionFallida: number;
    tasaAusenciaPct: number;
  };
  porFila: Array<{
    letra: string;
    nombre: string;
    visibleTurnero?: boolean;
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
  lastPrint: { ok: boolean | null; error: string | null; at: string | null };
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

function hoyCordoba(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Cordoba",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function Dashboard({
  headers,
}: {
  headers: () => Record<string, string>;
}) {
  const [desde, setDesde] = useState(hoyCordoba);
  const [hasta, setHasta] = useState(hoyCordoba);
  const [stats, setStats] = useState<Stats | null>(null);
  const [rangoDias, setRangoDias] = useState(7);
  const [rango, setRango] = useState<RangoDia[]>([]);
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
    void (async () => {
      try {
        if (desde && hasta && desde > hasta) {
          if (!cancelled) {
            setError("La fecha «desde» no puede ser mayor que «hasta»");
          }
          return;
        }
        const qs = new URLSearchParams();
        if (desde) qs.set("desde", desde);
        if (hasta) qs.set("hasta", hasta);
        const sRes = await fetch(`/api/admin/stats?${qs.toString()}`, {
          headers: headers(),
        });
        if (!sRes.ok) {
          if (!cancelled) setError("No se pudieron cargar las estadísticas");
          return;
        }
        const s = (await sRes.json()) as Stats;
        const rRes = await fetch(`/api/admin/stats/rango?dias=${rangoDias}`, {
          headers: headers(),
        });
        if (cancelled) return;
        if (!rRes.ok) {
          setError("No se pudo cargar el histórico");
          return;
        }
        const r = (await rRes.json()) as { dias: RangoDia[] };
        setError(null);
        setStats(s);
        setRango(r.dias);
      } catch {
        if (!cancelled) setError("Sin conexión con el servidor");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [desde, hasta, rangoDias, tick, headers]);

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

  const atendidosArea = useMemo(
    () => ({
      secretaria:
        comparativa.find((c) => c.tipo === "secretaria")?.atendidos ?? 0,
      extraccion:
        comparativa.find((c) => c.tipo === "extraccion")?.atendidos ?? 0,
    }),
    [comparativa],
  );

  const filasVisibles = useMemo(
    () => filasTabla(stats?.porFila ?? []),
    [stats],
  );
  const maxFila = useMemo(
    () => Math.max(1, ...filasVisibles.map((p) => p.emitidos)),
    [filasVisibles],
  );
  const maxRango = useMemo(
    () => Math.max(1, ...rango.map((d) => d.emitidos)),
    [rango],
  );
  const maxPicoTotal = useMemo(
    () =>
      Math.max(
        1,
        ...(stats?.picosPorHora ?? []).map(
          (p) => p.emitidos + p.llamados + p.atendidos,
        ),
      ),
    [stats],
  );

  const vacioRango = useMemo(
    () =>
      stats !== null &&
      sinDatosStats(stats.totales) &&
      stats.llamadosAhora.length === 0,
    [stats],
  );
  const vacioHistorico = useMemo(() => rango.length > 0 && rangoVacio(rango), [
    rango,
  ]);

  function exportRangoCsv() {
    const csv = rangoToCsv(rango);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `dashboard-${stats?.desde ?? "inicio"}_${stats?.hasta ?? "fin"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <section className="ad-card">
        <div className="ad-dash-head">
          <h2>
            Dashboard ·{" "}
            {stats
              ? stats.desde === stats.hasta
                ? stats.desde
                : `${stats.desde} → ${stats.hasta}`
              : "—"}
          </h2>
          <div className="ad-row" style={{ gap: "0.5rem" }}>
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
            <button
              type="button"
              className="ad-btn secondary"
              onClick={exportRangoCsv}
              disabled={rango.length === 0 || vacioHistorico}
            >
              Exportar CSV
            </button>
          </div>
        </div>

        {error ? <div className="ad-error">{error}</div> : null}

        {stats?.lastPrint.ok === false ? (
          <div className="ad-print-alert" role="alert">
            <strong>Impresora:</strong> la última impresión falló
            {stats.lastPrint.error ? ` (${stats.lastPrint.error})` : ""} ·{" "}
            {stats.lastPrint.at ?? "—"}. Revisá papel y conexión en
            Configuración → Impresora.
          </div>
        ) : null}

        {!stats ? (
          <p className="ad-muted">Cargando…</p>
        ) : vacioRango ? (
          <div className="ad-empty" role="status">
            <h3>Aún no hay turnos en este rango</h3>
            <p>
              Probá ampliar las fechas (Desde / Hasta) o esperá el primer
              ticket del día.
            </p>
          </div>
        ) : (
          <>
            <div className="ad-kpis-main">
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
              <div className="ad-stat ad-stat-hero">
                <div className="n">{stats.totales.enEsperaAhora}</div>
                <div className="l">En espera ahora</div>
              </div>
            </div>
            <div className="ad-kpis-secondary">
              <div className="ad-stat">
                <div className="n">{stats.totales.derivados}</div>
                <div className="l">Derivados a otra fila</div>
              </div>
              <div className="ad-stat">
                <div className="n">{stats.totales.enviadosExtraccion}</div>
                <div className="l">Enviados a extracción</div>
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
        )}
      </section>

      {stats && !vacioRango ? (
        <section className="ad-card">
          <h2>Comparativa por área</h2>
          <div className="ad-compare-layout">
            <AreaDonut
              secretaria={atendidosArea.secretaria}
              extraccion={atendidosArea.extraccion}
            />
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
          </div>
        </section>
      ) : null}

      {stats && !vacioRango ? (
        <section className="ad-card">
          <h2>Por fila</h2>
          {filasVisibles.length === 0 ? (
            <p className="ad-muted">No hay filas activas para mostrar.</p>
          ) : (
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
                  {filasVisibles.map((r) => (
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
          )}
        </section>
      ) : null}

      {stats && !vacioRango ? (
        <section className="ad-card">
          <h2>Por box</h2>
          {stats.porBox.length === 0 ? (
            <p className="ad-muted">No hay boxes activos.</p>
          ) : (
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
          )}
        </section>
      ) : null}

      {stats && !vacioRango ? (
        <section className="ad-card">
          <h2>Picos por hora</h2>
          <div className="ad-legend">
            <span>
              <i className="ad-dot brand" /> Emitidos
            </span>
            <span>
              <i className="ad-dot grey" /> Llamados
            </span>
            <span>
              <i className="ad-dot ok" /> Atendidos
            </span>
          </div>
          {stats.picosPorHora.length === 0 ? (
            <p className="ad-muted">Sin turnos emitidos en este rango.</p>
          ) : (
            <div className="ad-bars">
              {stats.picosPorHora.map((p) => (
                <div className="ad-bars-row" key={p.hora}>
                  <span className="ad-bars-label">
                    {horaRangoLabel(p.hora)}
                  </span>
                  <div className="ad-stack" aria-hidden="true">
                    <span
                      className="ad-stack-seg brand"
                      style={{
                        width: `${Math.round((p.emitidos / maxPicoTotal) * 100)}%`,
                      }}
                    />
                    <span
                      className="ad-stack-seg grey"
                      style={{
                        width: `${Math.round((p.llamados / maxPicoTotal) * 100)}%`,
                      }}
                    />
                    <span
                      className="ad-stack-seg warn"
                      style={{
                        width: `${Math.round((p.atendidos / maxPicoTotal) * 100)}%`,
                      }}
                    />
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
        ) : vacioHistorico ? (
          <div className="ad-empty" role="status">
            <h3>Aún no hay turnos en este histórico</h3>
            <p>
              Cuando se emitan turnos en los últimos {rangoDias} días vas a ver
              acá la tendencia y el detalle por día.
            </p>
          </div>
        ) : (
          <>
            <TrendChart
              dias={rango.map((d) => ({
                fecha: d.fecha,
                emitidos: d.emitidos,
                atendidos: d.atendidos,
              }))}
            />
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
                          onClick={() => {
                            setDesde(d.fecha);
                            setHasta(d.fecha);
                          }}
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
                        {d.picoHora
                          ? `${horaRangoLabel(d.picoHora)} (${d.picoCantidad})`
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {stats ? (
        <section className="ad-print-report" aria-hidden="true">
          <h1>Informe de turnos — Laboratorio Bioquímico Central</h1>
          <p>
            Rango: {stats.desde} → {stats.hasta} · Generado:{" "}
            {new Date().toLocaleString("es-AR", {
              timeZone: "America/Argentina/Cordoba",
            })}
          </p>
          <p>
            Emitidos: {stats.totales.emitidos} · Atendidos:{" "}
            {stats.totales.atendidos} · Ausentes: {stats.totales.ausentes} ·
            En espera ahora: {stats.totales.enEsperaAhora} · Derivados:{" "}
            {stats.totales.derivados} · A extracción:{" "}
            {stats.totales.enviadosExtraccion} · Impresión fallida:{" "}
            {stats.totales.impresionFallida} · Tasa de ausencia:{" "}
            {stats.totales.tasaAusenciaPct}% · Espera prom.:{" "}
            {stats.tiempoEsperaPromedioMin} min · Atención prom.:{" "}
            {stats.tiempoAtencionPromedioMin} min
          </p>
          <h2>Por fila</h2>
          <table>
            <thead>
              <tr>
                <th>Fila</th><th>Emitidos</th><th>Atendidos</th>
                <th>Ausentes</th><th>Esperando ahora</th>
                <th>Espera prom.</th><th>Atención prom.</th>
              </tr>
            </thead>
            <tbody>
              {filasVisibles.map((r) => (
                <tr key={r.letra}>
                  <td>{r.letra} · {r.nombre}</td>
                  <td>{r.emitidos}</td><td>{r.atendidos}</td>
                  <td>{r.ausentes}</td><td>{r.esperandoAhora}</td>
                  <td>{r.esperaPromedioMin} min</td>
                  <td>{r.atencionPromedioMin} min</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h2>Por box</h2>
          <table>
            <thead>
              <tr>
                <th>Box</th><th>Tipo</th><th>Llamados</th>
                <th>Atendidos</th><th>Ausentes</th>
                <th>Espera prom.</th><th>Atención prom.</th>
              </tr>
            </thead>
            <tbody>
              {stats.porBox.map((b) => (
                <tr key={b.id}>
                  <td>{b.nombre}</td>
                  <td>{b.tipo === "extraccion" ? "Extracción" : "Secretaría"}</td>
                  <td>{b.llamados}</td><td>{b.atendidos}</td>
                  <td>{b.ausentes}</td><td>{b.esperaPromedioMin} min</td>
                  <td>{b.atencionPromedioMin} min</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h2>Picos por hora</h2>
          <table>
            <thead>
              <tr><th>Hora</th><th>Emitidos</th><th>Llamados</th><th>Atendidos</th></tr>
            </thead>
            <tbody>
              {stats.picosPorHora.map((pk) => (
                <tr key={pk.hora}>
                  <td>{horaRangoLabel(pk.hora)}</td>
                  <td>{pk.emitidos}</td><td>{pk.llamados}</td><td>{pk.atendidos}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h2>Histórico (últimos {rangoDias} días)</h2>
          <table>
            <thead>
              <tr>
                <th>Fecha</th><th>Emitidos</th><th>Atendidos</th>
                <th>Ausentes</th><th>Espera prom.</th>
                <th>Atención prom.</th><th>Pico</th>
              </tr>
            </thead>
            <tbody>
              {rango.map((d) => (
                <tr key={d.fecha}>
                  <td>{d.fecha}</td><td>{d.emitidos}</td>
                  <td>{d.atendidos}</td><td>{d.ausentes}</td>
                  <td>{d.esperaPromedioMin} min</td>
                  <td>{d.atencionPromedioMin} min</td>
                  <td>{d.picoHora ? `${horaRangoLabel(d.picoHora)} (${d.picoCantidad})` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>Desarrollado por Bertium · bertium.net</p>
        </section>
      ) : null}
    </>
  );
}
