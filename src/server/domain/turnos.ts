import { randomBytes, randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { APP_DEFAULTS } from "../../shared/defaults.js";

export type Clock = { now(): Date };

export type TurnoEstado = "esperando" | "llamado" | "atendido" | "ausente";
export type BoxTipo = "secretaria" | "extraccion";

export type Turno = {
  id: string;
  filaId: string;
  numero: number;
  numeroPublico: string;
  apellido: string | null;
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

type TurnoDbRow = {
  id: string;
  fila_id: string;
  numero: number;
  numero_publico: string;
  apellido: string | null;
  estado: TurnoEstado;
  box_id: string | null;
  impreso: number;
  fecha_dia: string;
  emitido_en: string;
};

const TURNO_COLS =
  `id, fila_id, numero, numero_publico, apellido, estado, box_id, impreso, fecha_dia, emitido_en`;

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

function mapTurno(row: TurnoDbRow): Turno {
  return {
    id: row.id,
    filaId: row.fila_id,
    numero: row.numero,
    numeroPublico: row.numero_publico,
    apellido: row.apellido ?? null,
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

  getFilaExtraccionId(): string | null {
    const row = this.db
      .prepare(
        `SELECT id FROM filas
         WHERE letra = 'X' AND visible_turnero = 0 AND activa = 1
         LIMIT 1`,
      )
      .get() as { id: string } | undefined;
    return row?.id ?? null;
  }

  listFilasActivas(opts?: { soloTurnero?: boolean }): Array<{
    id: string;
    letra: string;
    nombre: string;
    preferencial: boolean;
    orden: number;
    esperando: number;
  }> {
    const fecha = fechaDiaEn(this.clock.now());
    const soloTurnero = opts?.soloTurnero ?? false;
    const rows = this.db
      .prepare(
        `SELECT f.id, f.letra, f.nombre, f.preferencial, f.orden,
           (SELECT COUNT(*) FROM turnos t
            WHERE t.fila_id = f.id AND t.estado = 'esperando' AND t.fecha_dia = ?) AS esperando
         FROM filas f
         WHERE f.activa = 1
           AND (? = 0 OR f.visible_turnero = 1)
         ORDER BY f.orden ASC, f.letra ASC, f.nombre ASC`,
      )
      .all(fecha, soloTurnero ? 1 : 0) as Array<{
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

  listFilasAdmin(): Array<{
    id: string;
    letra: string;
    nombre: string;
    preferencial: boolean;
    activa: boolean;
    visibleTurnero: boolean;
    orden: number;
    esperando: number;
  }> {
    const fecha = fechaDiaEn(this.clock.now());
    const rows = this.db
      .prepare(
        `SELECT f.id, f.letra, f.nombre, f.preferencial, f.activa,
                f.visible_turnero, f.orden,
           (SELECT COUNT(*) FROM turnos t
            WHERE t.fila_id = f.id AND t.estado = 'esperando' AND t.fecha_dia = ?) AS esperando
         FROM filas f
         ORDER BY f.orden ASC, f.letra ASC, f.nombre ASC`,
      )
      .all(fecha) as Array<{
      id: string;
      letra: string;
      nombre: string;
      preferencial: number;
      activa: number;
      visible_turnero: number;
      orden: number;
      esperando: number;
    }>;
    return rows.map((r) => ({
      id: r.id,
      letra: r.letra,
      nombre: r.nombre,
      preferencial: Boolean(r.preferencial),
      activa: Boolean(r.activa),
      visibleTurnero: Boolean(r.visible_turnero),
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
    // Tipografía correcta: IOSEP (no IOSE)
    this.db
      .prepare(
        `UPDATE filas SET nombre = 'PAMI / IOSEP / Nobis / Municipalidad'
         WHERE nombre = 'PAMI / IOSE / Nobis / Municipalidad'`,
      )
      .run();

    const existing = this.db.prepare(`SELECT COUNT(*) AS n FROM filas`).get() as {
      n: number;
    };
    if (existing.n > 0) return;
    const seed: Array<{
      letra: string;
      nombre: string;
      preferencial: boolean;
      orden: number;
      visibleTurnero?: boolean;
    }> = [
      {
        letra: "A",
        nombre: "PAMI / IOSEP / Nobis / Municipalidad",
        preferencial: false,
        orden: 0,
      },
      {
        letra: "B",
        nombre: "Otras obras sociales (OSDE, Swiss, Sancor, etc.)",
        preferencial: false,
        orden: 1,
      },
      { letra: "C", nombre: "Particulares", preferencial: false, orden: 2 },
      {
        letra: "D",
        nombre: "Consultas y retiros de resultados",
        preferencial: false,
        orden: 3,
      },
      {
        letra: "X",
        nombre: "Extracción",
        preferencial: false,
        orden: 90,
        visibleTurnero: false,
      },
    ];
    for (const f of seed) this.createFila(f);
  }

  /** Boxes demo: 4 secretaría + 3 extracción. */
  seedBoxDemo(): string {
    const existing = this.db.prepare(`SELECT COUNT(*) AS n FROM boxes`).get() as {
      n: number;
    };
    if (existing.n > 0) {
      const row = this.db
        .prepare(
          `SELECT token FROM boxes WHERE activo = 1 AND tipo = 'secretaria' LIMIT 1`,
        )
        .get() as { token: string } | undefined;
      return row?.token ?? "demo-sec-1";
    }

    const ingreso = this.listFilasActivas({ soloTurnero: true }).map((f) => f.id);
    const extraccionId = this.getFilaExtraccionId();
    const extFilas = extraccionId ? [extraccionId] : ingreso;

    for (let i = 1; i <= 4; i++) {
      this.createBox({
        nombre: `Secretaría ${i}`,
        filaIds: ingreso,
        token: `demo-sec-${i}`,
        tipo: "secretaria",
      });
    }
    for (let i = 1; i <= 3; i++) {
      this.createBox({
        nombre: `Extracción ${i}`,
        filaIds: extFilas,
        token: `demo-ext-${i}`,
        tipo: "extraccion",
      });
    }
    // alias histórico
    this.createBox({
      nombre: "Box 1 (alias Secretaría 1)",
      filaIds: ingreso,
      token: "demo-box-1",
      tipo: "secretaria",
    });
    return "demo-sec-1";
  }

  setImpreso(turnoId: string, impreso: boolean): Turno {
    const row = this.db
      .prepare(
        `UPDATE turnos SET impreso = ?
         WHERE id = ?
         RETURNING ${TURNO_COLS}`,
      )
      .get(impreso ? 1 : 0, turnoId) as TurnoDbRow | undefined;
    if (!row) throw new Error(`turno_inexistente:${turnoId}`);
    return mapTurno(row);
  }

  createFila(input: {
    letra: string;
    nombre: string;
    preferencial: boolean;
    orden?: number;
    visibleTurnero?: boolean;
  }): string {
    const id = randomUUID();
    const now = this.clock.now().toISOString();
    this.db
      .prepare(
        `INSERT INTO filas (id, letra, nombre, preferencial, activa, visible_turnero, orden, created_at)
         VALUES (@id, @letra, @nombre, @preferencial, 1, @visible_turnero, @orden, @created_at)`,
      )
      .run({
        id,
        letra: input.letra,
        nombre: input.nombre,
        preferencial: input.preferencial ? 1 : 0,
        visible_turnero: input.visibleTurnero === false ? 0 : 1,
        orden: input.orden ?? 0,
        created_at: now,
      });
    return id;
  }

  createBox(input: {
    nombre: string;
    filaIds: string[];
    token?: string;
    tipo?: BoxTipo;
  }): string {
    const id = randomUUID();
    const token = input.token ?? randomBytes(24).toString("hex");
    const tipo = input.tipo ?? "secretaria";
    const now = this.clock.now().toISOString();
    const tx = this.db.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO boxes (id, nombre, token, tipo, activo, created_at)
           VALUES (@id, @nombre, @token, @tipo, 1, @created_at)`,
        )
        .run({ id, nombre: input.nombre, token, tipo, created_at: now });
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
      .prepare(
        `SELECT id, letra, preferencial FROM filas WHERE id = ? AND activa = 1`,
      )
      .get(filaId) as FilaRow | undefined;
    if (!fila) throw new Error(`fila_inexistente:${filaId}`);

    const now = this.clock.now();
    const fecha = fechaDiaEn(now);
    const emitidoEn = now.toISOString();

    const turno = this.db.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO contadores_dia (fecha, letra, ultimo)
           VALUES (?, ?, 0)
           ON CONFLICT(fecha, letra) DO NOTHING`,
        )
        .run(fecha, fila.letra);

      const row = this.db
        .prepare(
          `UPDATE contadores_dia
           SET ultimo = ultimo + 1
           WHERE fecha = ? AND letra = ?
           RETURNING ultimo`,
        )
        .get(fecha, fila.letra) as { ultimo: number };

      const id = randomUUID();
      const numeroPublico = formatNumeroPublico(fila.letra, row.ultimo);
      this.db
        .prepare(
          `INSERT INTO turnos (
             id, fila_id, numero, numero_publico, apellido, estado, box_id, impreso,
             fecha_dia, emitido_en
           ) VALUES (
             @id, @fila_id, @numero, @numero_publico, NULL, 'esperando', NULL, 0,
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
        apellido: null,
        estado: "esperando",
        box_id: null,
        impreso: 0,
        fecha_dia: fecha,
        emitido_en: emitidoEn,
      });
    })();

    return turno;
  }

  asignarApellido(turnoId: string, apellido: string): Turno {
    const clean = apellido.trim().slice(0, 80);
    if (!clean) throw new Error("apellido_requerido");
    const row = this.db
      .prepare(
        `UPDATE turnos SET apellido = ?
         WHERE id = ?
         RETURNING ${TURNO_COLS}`,
      )
      .get(clean, turnoId) as TurnoDbRow | undefined;
    if (!row) throw new Error(`turno_inexistente:${turnoId}`);
    return mapTurno(row);
  }

  /** Mueve a cola Extracción conservando numero_publico y apellido. */
  enviarAExtraccion(turnoId: string): Turno {
    const filaX = this.getFilaExtraccionId();
    if (!filaX) throw new Error("fila_extraccion_inexistente");
    return this.derivar(turnoId, filaX);
  }

  /** Llama un turno concreto en un box (despacho a extracción). */
  llamarTurnoEnBox(boxId: string, turnoId: string): Turno {
    const box = this.getBox(boxId);
    if (!box) throw new Error(`box_inexistente:${boxId}`);
    const llamadoEn = this.clock.now().toISOString();

    const updated = this.db.transaction(() => {
      // Liberar llamado previo del box
      const actual = this.getTurnoActualBox(boxId);
      if (actual && actual.id !== turnoId) {
        throw new Error("box_ocupado");
      }

      const row = this.db
        .prepare(
          `UPDATE turnos
           SET estado = 'llamado', box_id = ?, llamado_en = ?, cerrado_en = NULL
           WHERE id = ? AND estado = 'esperando'
           RETURNING ${TURNO_COLS}`,
        )
        .get(boxId, llamadoEn, turnoId) as TurnoDbRow | undefined;
      if (!row) throw new Error("turno_no_esperando");
      return mapTurno(row);
    });
    return updated.immediate();
  }

  listTurnosEsperandoExtraccion(): Turno[] {
    const filaX = this.getFilaExtraccionId();
    if (!filaX) return [];
    const fecha = fechaDiaEn(this.clock.now());
    const rows = this.db
      .prepare(
        `SELECT ${TURNO_COLS} FROM turnos
         WHERE fila_id = ? AND estado = 'esperando' AND fecha_dia = ?
         ORDER BY emitido_en ASC`,
      )
      .all(filaX, fecha) as TurnoDbRow[];
    return rows.map(mapTurno);
  }

  llamarSiguiente(boxId: string): Turno | null {
    const now = this.clock.now();
    const fecha = fechaDiaEn(now);
    const llamadoEn = now.toISOString();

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
           RETURNING ${TURNO_COLS}`,
        )
        .get(boxId, llamadoEn, candidato.id) as TurnoDbRow | undefined;

      return updated ? mapTurno(updated) : null;
    });

    return claim.immediate();
  }

  getBoxByToken(token: string): {
    id: string;
    nombre: string;
    token: string;
    tipo: BoxTipo;
  } | null {
    const row = this.db
      .prepare(
        `SELECT id, nombre, token, tipo FROM boxes WHERE token = ? AND activo = 1`,
      )
      .get(token) as
      | { id: string; nombre: string; token: string; tipo: BoxTipo }
      | undefined;
    return row ?? null;
  }

  getBox(boxId: string): {
    id: string;
    nombre: string;
    token: string;
    tipo: BoxTipo;
  } | null {
    const row = this.db
      .prepare(
        `SELECT id, nombre, token, tipo FROM boxes WHERE id = ? AND activo = 1`,
      )
      .get(boxId) as
      | { id: string; nombre: string; token: string; tipo: BoxTipo }
      | undefined;
    return row ?? null;
  }

  listBoxesByTipo(tipo: BoxTipo): Array<{
    id: string;
    nombre: string;
    token: string;
    tipo: BoxTipo;
  }> {
    return this.db
      .prepare(
        `SELECT id, nombre, token, tipo FROM boxes
         WHERE activo = 1 AND tipo = ?
         ORDER BY nombre ASC`,
      )
      .all(tipo) as Array<{
      id: string;
      nombre: string;
      token: string;
      tipo: BoxTipo;
    }>;
  }

  listBoxes(): Array<{
    id: string;
    nombre: string;
    token: string;
    tipo: BoxTipo;
    filaIds: string[];
  }> {
    const boxes = this.db
      .prepare(
        `SELECT id, nombre, token, tipo FROM boxes WHERE activo = 1 ORDER BY tipo ASC, nombre ASC`,
      )
      .all() as Array<{
      id: string;
      nombre: string;
      token: string;
      tipo: BoxTipo;
    }>;
    const link = this.db.prepare(
      `SELECT fila_id FROM box_filas WHERE box_id = ?`,
    );
    return boxes.map((b) => ({
      ...b,
      filaIds: (link.all(b.id) as Array<{ fila_id: string }>).map((r) => r.fila_id),
    }));
  }

  listBoxesAdmin(): Array<{
    id: string;
    nombre: string;
    token: string;
    tipo: BoxTipo;
    activo: boolean;
    filaIds: string[];
  }> {
    const boxes = this.db
      .prepare(
        `SELECT id, nombre, token, tipo, activo FROM boxes
         ORDER BY tipo ASC, activo DESC, nombre ASC`,
      )
      .all() as Array<{
      id: string;
      nombre: string;
      token: string;
      tipo: BoxTipo;
      activo: number;
    }>;
    const link = this.db.prepare(
      `SELECT fila_id FROM box_filas WHERE box_id = ?`,
    );
    return boxes.map((b) => ({
      id: b.id,
      nombre: b.nombre,
      token: b.token,
      tipo: b.tipo,
      activo: Boolean(b.activo),
      filaIds: (link.all(b.id) as Array<{ fila_id: string }>).map(
        (r) => r.fila_id,
      ),
    }));
  }

  updateBox(
    boxId: string,
    input: {
      nombre?: string;
      tipo?: BoxTipo;
      activo?: boolean;
      filaIds?: string[];
    },
  ): void {
    const row = this.db
      .prepare(`SELECT id FROM boxes WHERE id = ?`)
      .get(boxId) as { id: string } | undefined;
    if (!row) throw new Error(`box_inexistente:${boxId}`);
    const tx = this.db.transaction(() => {
      if (input.nombre !== undefined) {
        this.db
          .prepare(`UPDATE boxes SET nombre = ? WHERE id = ?`)
          .run(input.nombre, boxId);
      }
      if (input.tipo !== undefined) {
        this.db
          .prepare(`UPDATE boxes SET tipo = ? WHERE id = ?`)
          .run(input.tipo, boxId);
      }
      if (input.activo !== undefined) {
        this.db
          .prepare(`UPDATE boxes SET activo = ? WHERE id = ?`)
          .run(input.activo ? 1 : 0, boxId);
      }
      if (input.filaIds !== undefined) {
        this.db.prepare(`DELETE FROM box_filas WHERE box_id = ?`).run(boxId);
        const link = this.db.prepare(
          `INSERT INTO box_filas (box_id, fila_id) VALUES (?, ?)`,
        );
        for (const filaId of input.filaIds) link.run(boxId, filaId);
      }
    });
    tx();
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
        `SELECT ${TURNO_COLS}
         FROM turnos
         WHERE box_id = ? AND estado = 'llamado'
         ORDER BY llamado_en DESC
         LIMIT 1`,
      )
      .get(boxId) as TurnoDbRow | undefined;
    return row ? mapTurno(row) : null;
  }

  getTurno(turnoId: string): Turno | null {
    const row = this.db
      .prepare(`SELECT ${TURNO_COLS} FROM turnos WHERE id = ?`)
      .get(turnoId) as TurnoDbRow | undefined;
    return row ? mapTurno(row) : null;
  }

  estadoBox(boxId: string): {
    box: { id: string; nombre: string; tipo: BoxTipo };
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
      box: { id: box.id, nombre: box.nombre, tipo: box.tipo },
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
         RETURNING ${TURNO_COLS}`,
      )
      .get(llamadoEn, actual.id) as TurnoDbRow | undefined;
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
         RETURNING ${TURNO_COLS}`,
      )
      .get(estado, cerradoEn, actual.id) as TurnoDbRow | undefined;
    if (!row) throw new Error("sin_turno_llamado");
    return mapTurno(row);
  }

  derivarTurnoActual(boxId: string, filaDestinoId: string): Turno {
    const actual = this.getTurnoActualBox(boxId);
    if (!actual) throw new Error("sin_turno_llamado");
    return this.derivar(actual.id, filaDestinoId);
  }

  getSalaEstado(opts?: { tipo?: BoxTipo }): {
    actual: {
      numeroPublico: string;
      apellido: string | null;
      boxNombre: string;
      boxTipo: BoxTipo;
    } | null;
    recientes: Array<{
      numeroPublico: string;
      apellido: string | null;
      boxNombre: string;
      boxTipo: BoxTipo;
    }>;
  } {
    const fecha = fechaDiaEn(this.clock.now());
    const tipo = opts?.tipo;
    const tipoClause = tipo ? " AND b.tipo = ?" : "";
    const actualParams = tipo ? [fecha, tipo] : [fecha];
    const actualRow = this.db
      .prepare(
        `SELECT t.numero_publico AS numeroPublico,
                t.apellido AS apellido,
                b.nombre AS boxNombre,
                b.tipo AS boxTipo
         FROM turnos t
         JOIN boxes b ON b.id = t.box_id
         WHERE t.estado = 'llamado' AND t.fecha_dia = ?${tipoClause}
         ORDER BY t.llamado_en DESC
         LIMIT 1`,
      )
      .get(...actualParams) as
      | {
          numeroPublico: string;
          apellido: string | null;
          boxNombre: string;
          boxTipo: BoxTipo;
        }
      | undefined;

    // Sin filtro: más filas para que /sala/secretaria|extraccion/ filtren en cliente vía WS.
    const limit = tipo ? 9 : 30;
    const recientes = this.db
      .prepare(
        `SELECT t.numero_publico AS numeroPublico,
                t.apellido AS apellido,
                b.nombre AS boxNombre,
                b.tipo AS boxTipo
         FROM turnos t
         JOIN boxes b ON b.id = t.box_id
         WHERE t.llamado_en IS NOT NULL
           AND t.fecha_dia = ?
           AND t.estado != 'llamado'${tipoClause}
         ORDER BY t.llamado_en DESC
         LIMIT ${limit}`,
      )
      .all(...actualParams) as Array<{
      numeroPublico: string;
      apellido: string | null;
      boxNombre: string;
      boxTipo: BoxTipo;
    }>;

    return {
      actual: actualRow
        ? {
            numeroPublico: actualRow.numeroPublico,
            apellido: actualRow.apellido,
            boxNombre: actualRow.boxNombre,
            boxTipo: actualRow.boxTipo,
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
        .prepare(`SELECT ${TURNO_COLS} FROM turnos WHERE id = ?`)
        .get(turnoId) as TurnoDbRow | undefined;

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
