import { randomBytes } from "node:crypto";
import type Database from "better-sqlite3";
import { fechaDiaEn, type BoxTipo, type Clock } from "./turnos.js";

export function listFilasAdminDb(db: Database.Database, clock: Clock) {
    const fecha = fechaDiaEn(clock.now());
    const rows = db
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
export function listBoxesAdminDb(db: Database.Database) {
    const boxes = db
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
    const link = db.prepare(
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
export function updateBoxDb(
  db: Database.Database,
  boxId: string,
  input: {
    nombre?: string;
    tipo?: BoxTipo;
    activo?: boolean;
    filaIds?: string[];
  },
): void {
    const row = db
      .prepare(`SELECT id FROM boxes WHERE id = ?`)
      .get(boxId) as { id: string } | undefined;
    if (!row) throw new Error(`box_inexistente:${boxId}`);
    const tx = db.transaction(() => {
      if (input.nombre !== undefined) {
        db
          .prepare(`UPDATE boxes SET nombre = ? WHERE id = ?`)
          .run(input.nombre, boxId);
      }
      if (input.tipo !== undefined) {
        db
          .prepare(`UPDATE boxes SET tipo = ? WHERE id = ?`)
          .run(input.tipo, boxId);
      }
      if (input.activo !== undefined) {
        db
          .prepare(`UPDATE boxes SET activo = ? WHERE id = ?`)
          .run(input.activo ? 1 : 0, boxId);
      }
      if (input.filaIds !== undefined) {
        db.prepare(`DELETE FROM box_filas WHERE box_id = ?`).run(boxId);
        const link = db.prepare(
          `INSERT INTO box_filas (box_id, fila_id) VALUES (?, ?)`,
        );
        for (const filaId of input.filaIds) link.run(boxId, filaId);
      }
    });
    tx();
  }
export function rotateBoxTokenDb(db: Database.Database, boxId: string): string {
  const row = db
    .prepare(`SELECT id FROM boxes WHERE id = ? AND activo = 1`)
    .get(boxId) as { id: string } | undefined;
  if (!row) throw new Error(`box_inexistente:${boxId}`);
  const token = randomBytes(24).toString("hex");
  db.prepare(`UPDATE boxes SET token = ? WHERE id = ?`).run(token, boxId);
  return token;
}
