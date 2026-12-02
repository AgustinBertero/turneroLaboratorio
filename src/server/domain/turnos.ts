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

  derivar(turnoId: string, filaDestinoId: string): Turno {
    const fila = this.db
      .prepare(`SELECT id FROM filas WHERE id = ? AND activa = 1`)
      .get(filaDestinoId) as { id: string } | undefined;
    if (!fila) throw new Error(`fila_inexistente:${filaDestinoId}`);

    const nowIso = this.clock.now().toISOString();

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

      // touch emitido_en? SPEC: conserve number; stay waiting in destination.
      // Keep original emitido_en for FIFO fairness within new queue? Prefer
      // re-queue at "now" so they don't jump ahead of people already waiting
      // in destination — but SPEC only says conserve number. Keep emitido_en.
      void nowIso;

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
