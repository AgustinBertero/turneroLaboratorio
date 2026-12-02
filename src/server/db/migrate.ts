import type Database from "better-sqlite3";

export function migrate(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS filas (
      id TEXT PRIMARY KEY,
      letra TEXT NOT NULL UNIQUE,
      nombre TEXT NOT NULL,
      preferencial INTEGER NOT NULL DEFAULT 0,
      activa INTEGER NOT NULL DEFAULT 1,
      orden INTEGER NOT NULL DEFAULT 0,
      sede_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS boxes (
      id TEXT PRIMARY KEY,
      nombre TEXT NOT NULL,
      token TEXT NOT NULL UNIQUE,
      activo INTEGER NOT NULL DEFAULT 1,
      sede_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS box_filas (
      box_id TEXT NOT NULL REFERENCES boxes(id),
      fila_id TEXT NOT NULL REFERENCES filas(id),
      PRIMARY KEY (box_id, fila_id)
    );

    CREATE TABLE IF NOT EXISTS contadores_dia (
      fecha TEXT NOT NULL,
      fila_id TEXT NOT NULL REFERENCES filas(id),
      ultimo INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (fecha, fila_id)
    );

    CREATE TABLE IF NOT EXISTS turnos (
      id TEXT PRIMARY KEY,
      fila_id TEXT NOT NULL REFERENCES filas(id),
      numero INTEGER NOT NULL,
      numero_publico TEXT NOT NULL,
      estado TEXT NOT NULL CHECK (estado IN ('esperando', 'llamado', 'atendido', 'ausente')),
      box_id TEXT REFERENCES boxes(id),
      impreso INTEGER NOT NULL DEFAULT 0,
      derivado_desde_turno_id TEXT REFERENCES turnos(id),
      fecha_dia TEXT NOT NULL,
      emitido_en TEXT NOT NULL,
      llamado_en TEXT,
      cerrado_en TEXT,
      sede_id TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_turnos_espera
      ON turnos (fecha_dia, estado, emitido_en);

    CREATE TABLE IF NOT EXISTS config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
}
