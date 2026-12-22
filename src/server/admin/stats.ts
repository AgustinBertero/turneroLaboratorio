import type Database from "better-sqlite3";
import { fechaDiaEn, type Clock } from "../domain/turnos.js";
import { APP_DEFAULTS } from "../../shared/defaults.js";

function round2(n: number): number {
  return Number((n || 0).toFixed(2));
}

function round1(n: number): number {
  return Number((n || 0).toFixed(1));
}

export type AdminStats = ReturnType<typeof getAdminStats>;

export function getAdminStats(
  db: Database.Database,
  clock: Clock,
  opts?: { fecha?: string; desde?: string; hasta?: string },
) {
  const hoy = fechaDiaEn(clock.now(), APP_DEFAULTS.timezone);
  const fecha = opts?.fecha ?? hoy;
  const desde = opts?.desde ?? opts?.fecha ?? hoy;
  const hasta = opts?.hasta ?? opts?.fecha ?? hoy;

  const porFila = (
    db
      .prepare(
        `SELECT f.letra AS letra, f.nombre AS nombre,
                f.visible_turnero AS visibleTurnero,
                COUNT(t.id) AS emitidos,
                SUM(CASE WHEN t.estado = 'atendido' THEN 1 ELSE 0 END) AS atendidos,
                SUM(CASE WHEN t.estado = 'ausente' THEN 1 ELSE 0 END) AS ausentes,
                (SELECT COUNT(*) FROM turnos t2
                 WHERE t2.fila_id = f.id
                   AND t2.estado = 'esperando'
                   AND t2.fecha_dia = ?) AS esperandoAhora,
                AVG(CASE WHEN t.llamado_en IS NOT NULL
                         THEN (julianday(t.llamado_en) - julianday(t.emitido_en)) * 1440
                         END) AS esperaPromedioMin,
                AVG(CASE WHEN t.estado = 'atendido'
                          AND t.llamado_en IS NOT NULL
                          AND t.cerrado_en IS NOT NULL
                         THEN (julianday(t.cerrado_en) - julianday(t.llamado_en)) * 1440
                         END) AS atencionPromedioMin
         FROM filas f
         LEFT JOIN turnos t ON t.fila_id = f.id AND t.fecha_dia BETWEEN ? AND ?
         WHERE f.activa = 1
         GROUP BY f.id
         ORDER BY f.orden ASC, f.letra ASC`,
      )
      .all(hoy, desde, hasta) as Array<{
      letra: string;
      nombre: string;
      visibleTurnero: number;
      emitidos: number;
      atendidos: number;
      ausentes: number;
      esperandoAhora: number;
      esperaPromedioMin: number | null;
      atencionPromedioMin: number | null;
    }>
  ).map((r) => ({
    letra: r.letra,
    nombre: r.nombre,
    visibleTurnero: Boolean(r.visibleTurnero),
    emitidos: Number(r.emitidos) || 0,
    atendidos: Number(r.atendidos) || 0,
    ausentes: Number(r.ausentes) || 0,
    esperandoAhora: Number(r.esperandoAhora) || 0,
    esperaPromedioMin: round2(Number(r.esperaPromedioMin) || 0),
    atencionPromedioMin: round2(Number(r.atencionPromedioMin) || 0),
  }));

  const porBox = (
    db
      .prepare(
        `SELECT b.id AS id, b.nombre AS nombre, b.tipo AS tipo,
                SUM(CASE WHEN t.estado = 'atendido' THEN 1 ELSE 0 END) AS atendidos,
                SUM(CASE WHEN t.estado = 'ausente' THEN 1 ELSE 0 END) AS ausentes,
                SUM(CASE WHEN t.llamado_en IS NOT NULL THEN 1 ELSE 0 END) AS llamados,
                SUM(CASE WHEN t.estado = 'llamado' THEN 1 ELSE 0 END) AS llamadosAhora,
                AVG(CASE WHEN t.llamado_en IS NOT NULL
                         THEN (julianday(t.llamado_en) - julianday(t.emitido_en)) * 1440
                         END) AS esperaPromedioMin,
                AVG(CASE WHEN t.estado = 'atendido'
                          AND t.llamado_en IS NOT NULL
                          AND t.cerrado_en IS NOT NULL
                         THEN (julianday(t.cerrado_en) - julianday(t.llamado_en)) * 1440
                         END) AS atencionPromedioMin
         FROM boxes b
         LEFT JOIN turnos t ON t.box_id = b.id AND t.fecha_dia BETWEEN ? AND ?
         WHERE b.activo = 1
         GROUP BY b.id
         ORDER BY b.nombre ASC`,
      )
      .all(desde, hasta) as Array<{
      id: string;
      nombre: string;
      tipo: string;
      atendidos: number;
      ausentes: number;
      llamados: number;
      llamadosAhora: number;
      esperaPromedioMin: number | null;
      atencionPromedioMin: number | null;
    }>
  ).map((b) => ({
    id: b.id,
    nombre: b.nombre,
    tipo: b.tipo,
    atendidos: Number(b.atendidos) || 0,
    ausentes: Number(b.ausentes) || 0,
    llamados: Number(b.llamados) || 0,
    llamadosAhora: Number(b.llamadosAhora) || 0,
    esperaPromedioMin: round2(Number(b.esperaPromedioMin) || 0),
    atencionPromedioMin: round2(Number(b.atencionPromedioMin) || 0),
  }));

  const waitRows = db
    .prepare(
      `SELECT (julianday(t.llamado_en) - julianday(t.emitido_en)) * 24 * 60 AS mins
       FROM turnos t
       WHERE t.fecha_dia BETWEEN ? AND ? AND t.llamado_en IS NOT NULL`,
    )
    .all(desde, hasta) as Array<{ mins: number }>;

  const attnRows = db
    .prepare(
      `SELECT (julianday(t.cerrado_en) - julianday(t.llamado_en)) * 24 * 60 AS mins
       FROM turnos t
       WHERE t.fecha_dia BETWEEN ? AND ?
         AND t.llamado_en IS NOT NULL
         AND t.cerrado_en IS NOT NULL
         AND t.estado = 'atendido'`,
    )
    .all(desde, hasta) as Array<{ mins: number }>;

  const avg = (rows: Array<{ mins: number }>) =>
    rows.length
      ? rows.reduce((a, r) => a + (r.mins || 0), 0) / rows.length
      : 0;

  // Picos por hora local (Argentina = UTC-3 fijo, sin horario de verano).
  const emitidosHora = db
    .prepare(
      `SELECT strftime('%H', emitido_en, '-3 hours') AS hora, COUNT(*) AS n
       FROM turnos WHERE fecha_dia BETWEEN ? AND ?
       GROUP BY hora`,
    )
    .all(desde, hasta) as Array<{ hora: string; n: number }>;
  const llamadosHora = db
    .prepare(
      `SELECT strftime('%H', llamado_en, '-3 hours') AS hora, COUNT(*) AS n
       FROM turnos WHERE fecha_dia BETWEEN ? AND ? AND llamado_en IS NOT NULL
       GROUP BY hora`,
    )
    .all(desde, hasta) as Array<{ hora: string; n: number }>;
  const atendidosHora = db
    .prepare(
      `SELECT strftime('%H', cerrado_en, '-3 hours') AS hora, COUNT(*) AS n
       FROM turnos
       WHERE fecha_dia BETWEEN ? AND ? AND estado = 'atendido' AND cerrado_en IS NOT NULL
       GROUP BY hora`,
    )
    .all(desde, hasta) as Array<{ hora: string; n: number }>;

  const horas = new Map<
    string,
    { hora: string; emitidos: number; llamados: number; atendidos: number }
  >();
  const bucket = (hora: string) => {
    const key = hora.padStart(2, "0");
    let row = horas.get(key);
    if (!row) {
      row = { hora: key, emitidos: 0, llamados: 0, atendidos: 0 };
      horas.set(key, row);
    }
    return row;
  };
  for (const r of emitidosHora) bucket(r.hora).emitidos = Number(r.n) || 0;
  for (const r of llamadosHora) bucket(r.hora).llamados = Number(r.n) || 0;
  for (const r of atendidosHora) bucket(r.hora).atendidos = Number(r.n) || 0;
  const picos = [...horas.values()].sort((a, b) =>
    a.hora.localeCompare(b.hora),
  );

  const counts = db
    .prepare(
      `SELECT
         COUNT(*) AS emitidos,
         SUM(CASE WHEN estado = 'atendido' THEN 1 ELSE 0 END) AS atendidos,
         SUM(CASE WHEN estado = 'ausente' THEN 1 ELSE 0 END) AS ausentes,
         SUM(CASE WHEN estado = 'llamado' THEN 1 ELSE 0 END) AS llamadosAhora,
         SUM(CASE WHEN derivado_desde_turno_id IS NOT NULL AND derivacion_tipo = 'fila' THEN 1 ELSE 0 END) AS derivados,
         SUM(CASE WHEN envio_extraccion_box_id IS NOT NULL THEN 1 ELSE 0 END) AS enviadosExtraccion,
         SUM(CASE WHEN impreso = 0 THEN 1 ELSE 0 END) AS impresionFallida
       FROM turnos WHERE fecha_dia BETWEEN ? AND ?`,
    )
    .get(desde, hasta) as {
    emitidos: number;
    atendidos: number | null;
    ausentes: number | null;
    enEsperaAhora: number | null;
    llamadosAhora: number | null;
    derivados: number | null;
    enviadosExtraccion: number | null;
    impresionFallida: number | null;
  };

  const totales = {
    emitidos: Number(counts.emitidos) || 0,
    atendidos: Number(counts.atendidos) || 0,
    ausentes: Number(counts.ausentes) || 0,
    enEsperaAhora: (
      db
        .prepare(
          `SELECT COUNT(*) AS n FROM turnos
           WHERE estado = 'esperando' AND fecha_dia = ?`,
        )
        .get(hoy) as { n: number }
    ).n,
    derivados: Number(counts.derivados) || 0,
    enviadosExtraccion: Number(counts.enviadosExtraccion) || 0,
    impresionFallida: Number(counts.impresionFallida) || 0,
    tasaAusenciaPct: 0,
  };
  const cerrados = totales.atendidos + totales.ausentes;
  totales.tasaAusenciaPct = cerrados
    ? round1((totales.ausentes / cerrados) * 100)
    : 0;

  const llamadosAhora = db
    .prepare(
      `SELECT t.id AS id, t.numero_publico AS numeroPublico, t.apellido AS apellido,
              t.llamado_en AS llamadoEn,
              b.nombre AS boxNombre, b.tipo AS boxTipo,
              f.letra AS filaLetra, f.nombre AS filaNombre
       FROM turnos t
       JOIN boxes b ON b.id = t.box_id
       JOIN filas f ON f.id = t.fila_id
       WHERE t.estado = 'llamado' AND t.fecha_dia = ?
       ORDER BY t.llamado_en DESC`,
    )
    .all(hoy) as Array<{
    id: string;
    numeroPublico: string;
    apellido: string | null;
    llamadoEn: string;
    boxNombre: string;
    boxTipo: string;
    filaLetra: string;
    filaNombre: string;
  }>;

  const cfgRows = db
    .prepare(
      `SELECT key, value FROM config
       WHERE key IN ('last_print_ok', 'last_print_error', 'last_print_at')`,
    )
    .all() as Array<{ key: string; value: string }>;
  const cfgMap = new Map(cfgRows.map((r) => [r.key, r.value]));
  const lastPrintOk = cfgMap.get("last_print_ok");

  return {
    fecha,
    desde,
    hasta,
    totales,
    lastPrint: {
      ok:
        lastPrintOk === undefined ? null : lastPrintOk === "1",
      error: cfgMap.get("last_print_error") || null,
      at: cfgMap.get("last_print_at") || null,
    },
    porFila,
    porBox,
    tiempoEsperaPromedioMin: round2(avg(waitRows)),
    tiempoAtencionPromedioMin: round2(avg(attnRows)),
    picosPorHora: picos,
    llamadosAhora,
  };
}

function shiftDate(fecha: string, deltaDays: number): string {
  const [y, m, d] = fecha.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function getAdminStatsRango(
  db: Database.Database,
  clock: Clock,
  dias: number,
) {
  const span = Math.max(1, Math.min(60, Math.floor(dias) || 7));
  const hoy = fechaDiaEn(clock.now(), APP_DEFAULTS.timezone);
  const out: Array<{
    fecha: string;
    emitidos: number;
    atendidos: number;
    ausentes: number;
    esperaPromedioMin: number;
    atencionPromedioMin: number;
    picoHora: string | null;
    picoCantidad: number;
  }> = [];
  for (let i = span - 1; i >= 0; i--) {
    const fecha = shiftDate(hoy, -i);
    const s = getAdminStats(db, clock, { fecha });
    let picoHora: string | null = null;
    let picoCantidad = 0;
    for (const p of s.picosPorHora) {
      if (p.emitidos > picoCantidad) {
        picoCantidad = p.emitidos;
        picoHora = p.hora;
      }
    }
    out.push({
      fecha,
      emitidos: s.totales.emitidos,
      atendidos: s.totales.atendidos,
      ausentes: s.totales.ausentes,
      esperaPromedioMin: s.tiempoEsperaPromedioMin,
      atencionPromedioMin: s.tiempoAtencionPromedioMin,
      picoHora,
      picoCantidad,
    });
  }
  return { dias: out };
}

export type AdminTurnoRow = {
  id: string;
  numeroPublico: string;
  apellido: string | null;
  estado: string;
  filaLetra: string;
  filaNombre: string;
  boxId: string | null;
  boxNombre: string | null;
  boxTipo: string | null;
  impreso: boolean;
  derivado: boolean;
  fechaDia: string;
  emitidoEn: string;
  llamadoEn: string | null;
  cerradoEn: string | null;
};

function normText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function listAdminTurnos(
  db: Database.Database,
  clock: Clock,
  params: {
    fecha?: string;
    desde?: string;
    hasta?: string;
    estado?: string;
    fila?: string;
    boxId?: string;
    q?: string;
    limit?: number;
  },
): AdminTurnoRow[] {
  const where: string[] = [];
  const args: unknown[] = [];
  if (params.desde || params.hasta) {
    if (params.desde) {
      where.push("t.fecha_dia >= ?");
      args.push(params.desde);
    }
    if (params.hasta) {
      where.push("t.fecha_dia <= ?");
      args.push(params.hasta);
    }
  } else {
    const fecha =
      params.fecha ?? fechaDiaEn(clock.now(), APP_DEFAULTS.timezone);
    where.push("t.fecha_dia = ?");
    args.push(fecha);
  }
  if (params.estado) {
    where.push("t.estado = ?");
    args.push(params.estado);
  }
  if (params.fila) {
    where.push("f.letra = ?");
    args.push(params.fila);
  }
  if (params.boxId) {
    where.push("t.box_id = ?");
    args.push(params.boxId);
  }
  const rows = db
    .prepare(
      `SELECT t.id AS id, t.numero_publico AS numeroPublico, t.apellido AS apellido,
              t.estado AS estado, t.impreso AS impreso,
              (t.derivado_desde_turno_id IS NOT NULL) AS derivado,
              t.fecha_dia AS fechaDia, t.emitido_en AS emitidoEn,
              t.llamado_en AS llamadoEn, t.cerrado_en AS cerradoEn,
              f.letra AS filaLetra, f.nombre AS filaNombre,
              b.id AS boxId, b.nombre AS boxNombre, b.tipo AS boxTipo
       FROM turnos t
       JOIN filas f ON f.id = t.fila_id
       LEFT JOIN boxes b ON b.id = t.box_id
       WHERE ${where.join(" AND ")}
       ORDER BY t.emitido_en DESC`,
    )
    .all(...args) as Array<{
    id: string;
    numeroPublico: string;
    apellido: string | null;
    estado: string;
    impreso: number;
    derivado: number;
    fechaDia: string;
    emitidoEn: string;
    llamadoEn: string | null;
    cerradoEn: string | null;
    filaLetra: string;
    filaNombre: string;
    boxId: string | null;
    boxNombre: string | null;
    boxTipo: string | null;
  }>;

  let out = rows.map((r) => ({
    ...r,
    impreso: Boolean(r.impreso),
    derivado: Boolean(r.derivado),
  }));
  const q = params.q?.trim();
  if (q) {
    const needle = normText(q);
    out = out.filter(
      (r) =>
        normText(r.apellido ?? "").includes(needle) ||
        normText(r.numeroPublico).includes(needle),
    );
  }
  const limit = Math.max(1, Math.min(1000, Math.floor(params.limit ?? 200) || 200));
  return out.slice(0, limit);
}
