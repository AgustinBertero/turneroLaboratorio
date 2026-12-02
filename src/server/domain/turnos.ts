import { randomBytes, randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { APP_DEFAULTS } from "../../shared/defaults.js";

export type Clock = { now(): Date };

export type TurnoEstado = "esperando" | "llamado" | "atendido" | "ausente";

export type Turno = {
  id: string;
  filaId: string;
  numero: number;
  numeroPublico: string;
  estado: TurnoEstado;
  boxId: string | null;
  impreso: boolean;
  fechaDia: string;
  emitidoEn: string;
};

export type PoliticaPrioridad = "preferencial_primero" | "fifo_puro";

type FilaRow = {
  id: string;
  letra: string;
  preferencial: number;
};

function padNumero(n: number): string {
  return String(n).padStart(3, "0");
}

function formatNumeroPublico(letra: string, numero: number): string {
  return `${letra}-${padNumero(numero)}`;
}

/** Fecha de negocio YYYY-MM-DD en timezone del lab. */
export function fechaDiaEn(now: Date, timeZone = APP_DEFAULTS.timezone): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function mapTurno(row: {
  id: string;
  fila_id: string;
  numero: number;
  numero_publico: string;
  estado: TurnoEstado;
  box_id: string | null;
  impreso: number;
  fecha_dia: string;
  emitido_en: string;
}): Turno {
  return {
    id: row.id,
    filaId: row.fila_id,
    numero: row.numero,
    numeroPublico: row.numero_publico,
    estado: row.estado,
    boxId: row.box_id,
    impreso: Boolean(row.impreso),
    fechaDia: row.fecha_dia,
    emitidoEn: row.emitido_en,
  };
}

export class TurnosService {
  private politica: PoliticaPrioridad = "preferencial_primero";

  constructor(
    private readonly db: Database.Database,
    private readonly clock: Clock,
  ) {}

  close(): void {
    this.db.close();
  }

  setPolitica(p: PoliticaPrioridad): void {
    this.politica = p;
  }

  getFilaNombre(filaId: string): string {
    const row = this.db
      .prepare(`SELECT nombre FROM filas WHERE id = ?`)
      .get(filaId) as { nombre: string } | undefined;
    if (!row) throw new Error(`fila_inexistente:${filaId}`);
    return row.nombre;
  }

  listFilasActivas(): Array<{
    id: string;
    letra: string;
    nombre: string;
    preferencial: boolean;
    orden: number;
    esperando: number;
  }> {
    const fecha = fechaDiaEn(this.clock.now());
    const rows = this.db
      .prepare(
        `SELECT f.id, f.letra, f.nombre, f.preferencial, f.orden,
           (SELECT COUNT(*) FROM turnos t
            WHERE t.fila_id = f.id AND t.estado = 'esperando' AND t.fecha_dia = ?) AS esperando
         FROM filas f
         WHERE f.activa = 1
         ORDER BY f.orden ASC, f.letra ASC`,
      )
      .all(fecha) as Array<{
      id: string;
      letra: string;
      nombre: string;
      preferencial: number;
      orden: number;
      esperando: number;
    }>;
    return rows.map((r) => ({
      id: r.id,
      letra: r.letra,
      nombre: r.nombre,
      preferencial: Boolean(r.preferencial),
      orden: r.orden,
      esperando: r.esperando,
    }));
  }

  countEsperando(filaId: string): number {
    const fecha = fechaDiaEn(this.clock.now());
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS n FROM turnos
         WHERE fila_id = ? AND estado = 'esperando' AND fecha_dia = ?`,
      )
      .get(filaId, fecha) as { n: number };
    return row.n;
  }

  seedFilasLaboratorio(): void {
    const existing = this.db.prepare(`SELECT COUNT(*) AS n FROM filas`).get() as {
      n: number;
    };
    if (existing.n > 0) return;
    const seed = [
      { letra: "E", nombre: "Extracción", preferencial: false, orden: 1 },
      { letra: "R", nombre: "Entrega de resultados", preferencial: false, orden: 2 },
      { letra: "P", nombre: "Atención preferencial", preferencial: true, orden: 0 },
      { letra: "C", nombre: "Consultas y presupuestos", preferencial: false, orden: 3 },
    ];
    for (const f of seed) this.createFila(f);
  }

  /** Box demo local: token fijo para probar el llamador sin admin aún. */
  seedBoxDemo(): string {
    const existing = this.db.prepare(`SELECT COUNT(*) AS n FROM boxes`).get() as {
      n: number;
    };
    if (existing.n > 0) {
      const row = this.db
        .prepare(`SELECT token FROM boxes WHERE activo = 1 LIMIT 1`)
        .get() as { token: string };
      return row.token;
    }
    const filas = this.listFilasActivas().map((f) => f.id);
    this.createBox({
      nombre: "Box 1",
      filaIds: filas,
      token: "demo-box-1",
    });
    return "demo-box-1";
  }

  setImpreso(turnoId: string, impreso: boolean): Turno {
    const row = this.db
      .prepare(
        `UPDATE turnos SET impreso = ?
         WHERE id = ?
         RETURNING id, fila_id, numero, numero_publico, estado, box_id, impreso, fecha_dia, emitido_en`,
      )
      .get(impreso ? 1 : 0, turnoId) as
      | {
          id: string;
          fila_id: string;
          numero: number;
          numero_publico: string;
          estado: TurnoEstado;
          box_id: string | null;
          impreso: number;
          fecha_dia: string;
          emitido_en: string;
        }
      | undefined;
    if (!row) throw new Error(`turno_inexistente:${turnoId}`);
    return mapTurno(row);
  }

  createFila(input: {
    letra: string;
    nombre: string;
    preferencial: boolean;
    orden?: number;
  }): string {
    const id = randomUUID();
    const now = this.clock.now().toISOString();
    this.db
      .prepare(
        `INSERT INTO filas (id, letra, nombre, preferencial, activa, orden, created_at)
         VALUES (@id, @letra, @nombre, @preferencial, 1, @orden, @created_at)`,
      )
      .run({
        id,
        letra: input.letra,
        nombre: input.nombre,
        preferencial: input.preferencial ? 1 : 0,
        orden: input.orden ?? 0,
        created_at: now,
      });
    return id;
  }

  createBox(input: { nombre: string; filaIds: string[]; token?: string }): string {
    const id = randomUUID();
    const token = input.token ?? randomBytes(24).toString("hex");
    const now = this.clock.now().toISOString();
    const tx = this.db.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO boxes (id, nombre, token, activo, created_at)
           VALUES (@id, @nombre, @token, 1, @created_at)`,
        )
        .run({ id, nombre: input.nombre, token, created_at: now });
      const link = this.db.prepare(
        `INSERT INTO box_filas (box_id, fila_id) VALUES (?, ?)`,
      );
      for (const filaId of input.filaIds) {
        link.run(id, filaId);
      }
    });
    tx();
    return id;
  }

  emitir(filaId: string): Turno {
    const fila = this.db
      .prepare(`SELECT id, letra, preferencial FROM filas WHERE id = ? AND activa = 1`)
      .get(filaId) as FilaRow | undefined;
    if (!fila) throw new Error(`fila_inexistente:${filaId}`);

    const now = this.clock.now();
    const fecha = fechaDiaEn(now);
    const emitidoEn = now.toISOString();

    const turno = this.db.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO contadores_dia (fecha, fila_id, ultimo)
           VALUES (?, ?, 0)
           ON CONFLICT(fecha, fila_id) DO NOTHING`,
        )
        .run(fecha, filaId);

      const row = this.db
        .prepare(
          `UPDATE contadores_dia
           SET ultimo = ultimo + 1
           WHERE fecha = ? AND fila_id = ?
           RETURNING ultimo`,
        )
        .get(fecha, filaId) as { ultimo: number };

      const id = randomUUID();
      const numeroPublico = formatNumeroPublico(fila.letra, row.ultimo);
      this.db
        .prepare(
          `INSERT INTO turnos (
             id, fila_id, numero, numero_publico, estado, box_id, impreso,
             fecha_dia, emitido_en
           ) VALUES (
             @id, @fila_id, @numero, @numero_publico, 'esperando', NULL, 0,
             @fecha_dia, @emitido_en
           )`,
        )
        .run({
          id,
          fila_id: filaId,
          numero: row.ultimo,
          numero_publico: numeroPublico,
          fecha_dia: fecha,
          emitido_en: emitidoEn,
        });

      return mapTurno({
        id,
        fila_id: filaId,
        numero: row.ultimo,
        numero_publico: numeroPublico,
        estado: "esperando",
        box_id: null,
        impreso: 0,
        fecha_dia: fecha,
        emitido_en: emitidoEn,
      });
    })();

    return turno;
  }

  llamarSiguiente(boxId: string): Turno | null {
    const now = this.clock.now();
    const fecha = fechaDiaEn(now);
    const llamadoEn = now.toISOString();

    // IMMEDIATE: claim lock before SELECT so two connections no se pisan.
    const claim = this.db.transaction(() => {
      const filas = this.db
        .prepare(
          `SELECT f.id, f.letra, f.preferencial
           FROM box_filas bf
           JOIN filas f ON f.id = bf.fila_id
           WHERE bf.box_id = ? AND f.activa = 1`,
        )
        .all(boxId) as FilaRow[];

      if (filas.length === 0) return null;

      const filaIds = filas.map((f) => f.id);
      const placeholders = filaIds.map(() => "?").join(",");

      let candidato: { id: string } | undefined;

      if (this.politica === "preferencial_primero") {
        const prefIds = filas.filter((f) => f.preferencial === 1).map((f) => f.id);
        if (prefIds.length > 0) {
          const ph = prefIds.map(() => "?").join(",");
          candidato = this.db
            .prepare(
              `SELECT id FROM turnos
               WHERE estado = 'esperando'
                 AND fecha_dia = ?
                 AND fila_id IN (${ph})
               ORDER BY emitido_en ASC
               LIMIT 1`,
            )
            .get(fecha, ...prefIds) as { id: string } | undefined;
        }
      }

      if (!candidato) {
        candidato = this.db
          .prepare(
            `SELECT id FROM turnos
             WHERE estado = 'esperando'
               AND fecha_dia = ?
               AND fila_id IN (${placeholders})
             ORDER BY emitido_en ASC
             LIMIT 1`,
          )
          .get(fecha, ...filaIds) as { id: string } | undefined;
      }

      if (!candidato) return null;

      const updated = this.db
        .prepare(
          `UPDATE turnos
           SET estado = 'llamado', box_id = ?, llamado_en = ?
           WHERE id = ? AND estado = 'esperando'
           RETURNING id, fila_id, numero, numero_publico, estado, box_id, impreso, fecha_dia, emitido_en`,
        )
        .get(boxId, llamadoEn, candidato.id) as
        | {
            id: string;
            fila_id: string;
            numero: number;
            numero_publico: string;
            estado: TurnoEstado;
            box_id: string | null;
            impreso: number;
            fecha_dia: string;
            emitido_en: string;
          }
        | undefined;

      return updated ? mapTurno(updated) : null;
    });

    return claim.immediate();
  }

  getBoxByToken(token: string): { id: string; nombre: string; token: string } | null {
    const row = this.db
      .prepare(
        `SELECT id, nombre, token FROM boxes WHERE token = ? AND activo = 1`,
      )
      .get(token) as { id: string; nombre: string; token: string } | undefined;
    return row ?? null;
  }

  getBox(boxId: string): { id: string; nombre: string; token: string } | null {
    const row = this.db
      .prepare(
        `SELECT id, nombre, token FROM boxes WHERE id = ? AND activo = 1`,
      )
      .get(boxId) as { id: string; nombre: string; token: string } | undefined;
    return row ?? null;
  }

  listBoxes(): Array<{
    id: string;
    nombre: string;
    token: string;
    filaIds: string[];
  }> {
    const boxes = this.db
      .prepare(
        `SELECT id, nombre, token FROM boxes WHERE activo = 1 ORDER BY nombre ASC`,
      )
      .all() as Array<{ id: string; nombre: string; token: string }>;
    const link = this.db.prepare(
      `SELECT fila_id FROM box_filas WHERE box_id = ?`,
    );
    return boxes.map((b) => ({
      ...b,
      filaIds: (link.all(b.id) as Array<{ fila_id: string }>).map((r) => r.fila_id),
    }));
  }

  updateFila(
    filaId: string,
    input: { nombre?: string; preferencial?: boolean; activa?: boolean; orden?: number },
  ): void {
    const row = this.db
      .prepare(`SELECT id FROM filas WHERE id = ?`)
      .get(filaId) as { id: string } | undefined;
    if (!row) throw new Error(`fila_inexistente:${filaId}`);
    if (input.nombre !== undefined) {
      this.db.prepare(`UPDATE filas SET nombre = ? WHERE id = ?`).run(input.nombre, filaId);
    }
    if (input.preferencial !== undefined) {
      this.db
        .prepare(`UPDATE filas SET preferencial = ? WHERE id = ?`)
        .run(input.preferencial ? 1 : 0, filaId);
    }
    if (input.activa !== undefined) {
      this.db
        .prepare(`UPDATE filas SET activa = ? WHERE id = ?`)
        .run(input.activa ? 1 : 0, filaId);
    }
    if (input.orden !== undefined) {
      this.db.prepare(`UPDATE filas SET orden = ? WHERE id = ?`).run(input.orden, filaId);
    }
  }

  getTurnoActualBox(boxId: string): Turno | null {
    const row = this.db
      .prepare(
        `SELECT id, fila_id, numero, numero_publico, estado, box_id, impreso, fecha_dia, emitido_en
         FROM turnos
         WHERE box_id = ? AND estado = 'llamado'
         ORDER BY llamado_en DESC
         LIMIT 1`,
      )
      .get(boxId) as
      | {
          id: string;
          fila_id: string;
          numero: number;
          numero_publico: string;
          estado: TurnoEstado;
          box_id: string | null;
          impreso: number;
          fecha_dia: string;
          emitido_en: string;
        }
      | undefined;
    return row ? mapTurno(row) : null;
  }

  estadoBox(boxId: string): {
    box: { id: string; nombre: string };
    turnoActual: Turno | null;
    filas: ReturnType<TurnosService["listFilasActivas"]>;
  } {
    const box = this.getBox(boxId);
    if (!box) throw new Error(`box_inexistente:${boxId}`);
    const filasBox = this.db
      .prepare(`SELECT fila_id FROM box_filas WHERE box_id = ?`)
      .all(boxId) as Array<{ fila_id: string }>;
    const ids = new Set(filasBox.map((f) => f.fila_id));
    const filas = this.listFilasActivas().filter((f) => ids.has(f.id));
    return {
      box: { id: box.id, nombre: box.nombre },
      turnoActual: this.getTurnoActualBox(boxId),
      filas,
    };
  }

  volverALlamar(boxId: string): Turno | null {
    const actual = this.getTurnoActualBox(boxId);
    if (!actual) return null;
    const llamadoEn = this.clock.now().toISOString();
    const row = this.db
      .prepare(
        `UPDATE turnos SET llamado_en = ?
         WHERE id = ?
         RETURNING id, fila_id, numero, numero_publico, estado, box_id, impreso, fecha_dia, emitido_en`,
      )
      .get(llamadoEn, actual.id) as
      | {
          id: string;
          fila_id: string;
          numero: number;
          numero_publico: string;
          estado: TurnoEstado;
          box_id: string | null;
          impreso: number;
          fecha_dia: string;
          emitido_en: string;
        }
      | undefined;
    return row ? mapTurno(row) : null;
  }

  marcarAtendido(boxId: string): Turno {
    return this.cerrarTurnoActual(boxId, "atendido");
  }

  marcarAusente(boxId: string): Turno {
    return this.cerrarTurnoActual(boxId, "ausente");
  }

  private cerrarTurnoActual(
    boxId: string,
    estado: "atendido" | "ausente",
  ): Turno {
    const actual = this.getTurnoActualBox(boxId);
    if (!actual) throw new Error("sin_turno_llamado");
    const cerradoEn = this.clock.now().toISOString();
    const row = this.db
      .prepare(
        `UPDATE turnos
         SET estado = ?, cerrado_en = ?
         WHERE id = ? AND estado = 'llamado'
         RETURNING id, fila_id, numero, numero_publico, estado, box_id, impreso, fecha_dia, emitido_en`,
      )
      .get(estado, cerradoEn, actual.id) as
      | {
          id: string;
          fila_id: string;
          numero: number;
          numero_publico: string;
          estado: TurnoEstado;
          box_id: string | null;
          impreso: number;
          fecha_dia: string;
          emitido_en: string;
        }
      | undefined;
    if (!row) throw new Error("sin_turno_llamado");
    return mapTurno(row);
  }

  derivarTurnoActual(boxId: string, filaDestinoId: string): Turno {
    const actual = this.getTurnoActualBox(boxId);
    if (!actual) throw new Error("sin_turno_llamado");
    return this.derivar(actual.id, filaDestinoId);
  }

  getSalaEstado(): {
    actual: { numeroPublico: string; boxNombre: string } | null;
    recientes: Array<{ numeroPublico: string; boxNombre: string }>;
  } {
    const fecha = fechaDiaEn(this.clock.now());
    const actualRow = this.db
      .prepare(
        `SELECT t.numero_publico AS numeroPublico, b.nombre AS boxNombre
         FROM turnos t
         JOIN boxes b ON b.id = t.box_id
         WHERE t.estado = 'llamado' AND t.fecha_dia = ?
         ORDER BY t.llamado_en DESC
         LIMIT 1`,
      )
      .get(fecha) as
      | { numeroPublico: string; boxNombre: string }
      | undefined;

    const recientes = this.db
      .prepare(
        `SELECT t.numero_publico AS numeroPublico, b.nombre AS boxNombre
         FROM turnos t
         JOIN boxes b ON b.id = t.box_id
         WHERE t.llamado_en IS NOT NULL
           AND t.fecha_dia = ?
           AND t.estado != 'llamado'
         ORDER BY t.llamado_en DESC
         LIMIT 3`,
      )
      .all(fecha) as Array<{ numeroPublico: string; boxNombre: string }>;

    return {
      actual: actualRow
        ? {
            numeroPublico: actualRow.numeroPublico,
            boxNombre: actualRow.boxNombre,
          }
        : null,
      recientes,
    };
  }

  resumenDia(boxId: string): {
    atendidos: number;
    ausentes: number;
    derivados: number;
  } {
    const fecha = fechaDiaEn(this.clock.now());
    const atendidos = (
      this.db
        .prepare(
          `SELECT COUNT(*) AS n FROM turnos
           WHERE box_id = ? AND fecha_dia = ? AND estado = 'atendido'`,
        )
        .get(boxId, fecha) as { n: number }
    ).n;
    const ausentes = (
      this.db
        .prepare(
          `SELECT COUNT(*) AS n FROM turnos
           WHERE box_id = ? AND fecha_dia = ? AND estado = 'ausente'`,
        )
        .get(boxId, fecha) as { n: number }
    ).n;
    const derivados = (
      this.db
        .prepare(
          `SELECT COUNT(*) AS n FROM turnos
           WHERE derivado_desde_turno_id IS NOT NULL
             AND fecha_dia = ?
             AND EXISTS (
               SELECT 1 FROM turnos t2
               WHERE t2.id = turnos.derivado_desde_turno_id AND t2.box_id = ?
             )`,
        )
        .get(fecha, boxId) as { n: number }
    ).n;
    return { atendidos, ausentes, derivados };
  }

  derivar(turnoId: string, filaDestinoId: string): Turno {
    const fila = this.db
      .prepare(`SELECT id FROM filas WHERE id = ? AND activa = 1`)
      .get(filaDestinoId) as { id: string } | undefined;
    if (!fila) throw new Error(`fila_inexistente:${filaDestinoId}`);

    const updated = this.db.transaction(() => {
      const actual = this.db
        .prepare(
          `SELECT id, fila_id, numero, numero_publico, estado, box_id, impreso, fecha_dia, emitido_en
           FROM turnos WHERE id = ?`,
        )
        .get(turnoId) as
        | {
            id: string;
            fila_id: string;
            numero: number;
            numero_publico: string;
            estado: TurnoEstado;
            box_id: string | null;
            impreso: number;
            fecha_dia: string;
            emitido_en: string;
          }
        | undefined;

      if (!actual) throw new Error(`turno_inexistente:${turnoId}`);

      this.db
        .prepare(
          `UPDATE turnos
           SET estado = 'esperando',
               fila_id = ?,
               box_id = NULL,
               llamado_en = NULL,
               derivado_desde_turno_id = COALESCE(derivado_desde_turno_id, id)
           WHERE id = ?`,
        )
        .run(filaDestinoId, turnoId);

      return mapTurno({
        ...actual,
        fila_id: filaDestinoId,
        estado: "esperando",
        box_id: null,
      });
    })();

    return updated;
  }
}
