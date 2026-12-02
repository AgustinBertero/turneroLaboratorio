import type Database from "better-sqlite3";
import { fechaDiaEn, type Clock } from "../domain/turnos.js";
import { APP_DEFAULTS } from "../../shared/defaults.js";

export function getAdminStats(db: Database.Database, clock: Clock) {
  const fecha = fechaDiaEn(clock.now(), APP_DEFAULTS.timezone);

  const porFila = db
    .prepare(
      `SELECT f.letra AS letra, f.nombre AS nombre,
              SUM(CASE WHEN t.estado = 'atendido' THEN 1 ELSE 0 END) AS atendidos,
              SUM(CASE WHEN t.estado = 'ausente' THEN 1 ELSE 0 END) AS ausentes
       FROM filas f
       LEFT JOIN turnos t ON t.fila_id = f.id AND t.fecha_dia = ?
       WHERE f.activa = 1
       GROUP BY f.id
       ORDER BY f.orden ASC, f.letra ASC`,
    )
    .all(fecha) as Array<{
    letra: string;
    nombre: string;
    atendidos: number;
    ausentes: number;
  }>;

  const porBox = db
    .prepare(
      `SELECT b.nombre AS nombre,
              SUM(CASE WHEN t.estado = 'atendido' THEN 1 ELSE 0 END) AS atendidos,
              SUM(CASE WHEN t.estado = 'ausente' THEN 1 ELSE 0 END) AS ausentes
       FROM boxes b
       LEFT JOIN turnos t ON t.box_id = b.id AND t.fecha_dia = ?
       WHERE b.activo = 1
       GROUP BY b.id
       ORDER BY b.nombre ASC`,
    )
    .all(fecha) as Array<{
    nombre: string;
    atendidos: number;
    ausentes: number;
  }>;

  const waitRows = db
    .prepare(
      `SELECT (julianday(t.llamado_en) - julianday(t.emitido_en)) * 24 * 60 AS mins
       FROM turnos t
       WHERE t.fecha_dia = ? AND t.llamado_en IS NOT NULL`,
    )
    .all(fecha) as Array<{ mins: number }>;

  const attnRows = db
    .prepare(
      `SELECT (julianday(t.cerrado_en) - julianday(t.llamado_en)) * 24 * 60 AS mins
       FROM turnos t
       WHERE t.fecha_dia = ?
         AND t.llamado_en IS NOT NULL
         AND t.cerrado_en IS NOT NULL
         AND t.estado = 'atendido'`,
    )
    .all(fecha) as Array<{ mins: number }>;

  const avg = (rows: Array<{ mins: number }>) =>
    rows.length
      ? rows.reduce((a, r) => a + (r.mins || 0), 0) / rows.length
      : 0;

  const picos = db
    .prepare(
      `SELECT strftime('%H', emitido_en) AS hora, COUNT(*) AS cantidad
       FROM turnos
       WHERE fecha_dia = ?
       GROUP BY hora
       ORDER BY hora ASC`,
    )
    .all(fecha) as Array<{ hora: string; cantidad: number }>;

  const totales = {
    atendidos: porFila.reduce((a, r) => a + Number(r.atendidos), 0),
    ausentes: porFila.reduce((a, r) => a + Number(r.ausentes), 0),
    emitidos: (
      db
        .prepare(`SELECT COUNT(*) AS n FROM turnos WHERE fecha_dia = ?`)
        .get(fecha) as { n: number }
    ).n,
  };

  return {
    fecha,
    totales,
    porFila,
    porBox,
    tiempoEsperaPromedioMin: Number(avg(waitRows).toFixed(2)),
    tiempoAtencionPromedioMin: Number(avg(attnRows).toFixed(2)),
    picosPorHora: picos,
  };
}
