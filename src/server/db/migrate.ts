import type Database from "better-sqlite3";

const SCHEMA_V2 = `
    CREATE TABLE IF NOT EXISTS filas (
      id TEXT PRIMARY KEY,
      letra TEXT NOT NULL,
      nombre TEXT NOT NULL,
      preferencial INTEGER NOT NULL DEFAULT 0,
      activa INTEGER NOT NULL DEFAULT 1,
      visible_turnero INTEGER NOT NULL DEFAULT 1,
      orden INTEGER NOT NULL DEFAULT 0,
      sede_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS boxes (
      id TEXT PRIMARY KEY,
      nombre TEXT NOT NULL,
      token TEXT NOT NULL UNIQUE,
      tipo TEXT NOT NULL DEFAULT 'secretaria'
        CHECK (tipo IN ('secretaria', 'extraccion')),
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
      letra TEXT NOT NULL,
      ultimo INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (fecha, letra)
    );

    CREATE TABLE IF NOT EXISTS turnos (
      id TEXT PRIMARY KEY,
      fila_id TEXT NOT NULL REFERENCES filas(id),
      numero INTEGER NOT NULL,
      numero_publico TEXT NOT NULL,
      apellido TEXT,
      estado TEXT NOT NULL CHECK (estado IN ('esperando', 'llamado', 'atendido', 'ausente')),
      box_id TEXT REFERENCES boxes(id),
      impreso INTEGER NOT NULL DEFAULT 0,
      derivado_desde_turno_id TEXT REFERENCES turnos(id),
      derivacion_tipo TEXT CHECK (derivacion_tipo IN ('fila', 'extraccion')),
      derivado_desde_box_id TEXT REFERENCES boxes(id),
      envio_extraccion_box_id TEXT REFERENCES boxes(id),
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

    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      at TEXT NOT NULL,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      detail TEXT NOT NULL DEFAULT ''
    );
`;

function tableExists(db: Database.Database, name: string): boolean {
  const row = db
    .prepare(
      `SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = ?`,
    )
    .get(name) as { ok: number } | undefined;
  return Boolean(row);
}

function columnExists(
  db: Database.Database,
  table: string,
  column: string,
): boolean {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{
    name: string;
  }>;
  return rows.some((r) => r.name === column);
}

/** Upgrade DBs creadas con letra UNIQUE / contador por fila. */
function upgradeToV2(db: Database.Database): void {
  if (tableExists(db, "filas") && !columnExists(db, "filas", "visible_turnero")) {
    db.exec(`ALTER TABLE filas ADD COLUMN visible_turnero INTEGER NOT NULL DEFAULT 1`);
  }
  if (tableExists(db, "boxes") && !columnExists(db, "boxes", "tipo")) {
    db.exec(
      `ALTER TABLE boxes ADD COLUMN tipo TEXT NOT NULL DEFAULT 'secretaria'`,
    );
  }
  if (tableExists(db, "turnos") && !columnExists(db, "turnos", "apellido")) {
    db.exec(`ALTER TABLE turnos ADD COLUMN apellido TEXT`);
  }

  // Recrear filas sin UNIQUE(letra) si el índice único sigue ahí.
  const letraUnique = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'filas'`)
    .get() as { sql: string } | undefined;
  if (letraUnique?.sql?.includes("letra TEXT NOT NULL UNIQUE")) {
    db.exec(`
      CREATE TABLE filas_v2 (
        id TEXT PRIMARY KEY,
        letra TEXT NOT NULL,
        nombre TEXT NOT NULL,
        preferencial INTEGER NOT NULL DEFAULT 0,
        activa INTEGER NOT NULL DEFAULT 1,
        visible_turnero INTEGER NOT NULL DEFAULT 1,
        orden INTEGER NOT NULL DEFAULT 0,
        sede_id TEXT,
        created_at TEXT NOT NULL
      );
      INSERT INTO filas_v2 (id, letra, nombre, preferencial, activa, visible_turnero, orden, sede_id, created_at)
      SELECT id, letra, nombre, preferencial, activa,
             COALESCE(visible_turnero, 1), orden, sede_id, created_at
      FROM filas;
      DROP TABLE filas;
      ALTER TABLE filas_v2 RENAME TO filas;
    `);
  }

  // Contadores por letra
  const contSql = db
    .prepare(
      `SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'contadores_dia'`,
    )
    .get() as { sql: string } | undefined;
  if (contSql?.sql?.includes("fila_id")) {
    db.exec(`
      CREATE TABLE contadores_dia_v2 (
        fecha TEXT NOT NULL,
        letra TEXT NOT NULL,
        ultimo INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (fecha, letra)
      );
      INSERT INTO contadores_dia_v2 (fecha, letra, ultimo)
      SELECT c.fecha, f.letra, MAX(c.ultimo)
      FROM contadores_dia c
      JOIN filas f ON f.id = c.fila_id
      GROUP BY c.fecha, f.letra;
      DROP TABLE contadores_dia;
      ALTER TABLE contadores_dia_v2 RENAME TO contadores_dia;
    `);
  }
}

function upgradeToV3(db: Database.Database): void {
  if (tableExists(db, "turnos") && !columnExists(db, "turnos", "derivacion_tipo")) {
    db.exec(`ALTER TABLE turnos ADD COLUMN derivacion_tipo TEXT`);
  }
  if (tableExists(db, "turnos") && !columnExists(db, "turnos", "derivado_desde_box_id")) {
    db.exec(`ALTER TABLE turnos ADD COLUMN derivado_desde_box_id TEXT`);
  }
  if (tableExists(db, "turnos") && !columnExists(db, "turnos", "envio_extraccion_box_id")) {
    db.exec(`ALTER TABLE turnos ADD COLUMN envio_extraccion_box_id TEXT`);
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      at TEXT NOT NULL,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      detail TEXT NOT NULL DEFAULT ''
    );
  `);
  // Backfill: derivados históricos según la fila actual (X = extracción).
  db.exec(`
    UPDATE turnos
    SET derivacion_tipo = CASE
      WHEN fila_id IN (SELECT id FROM filas WHERE letra = 'X' AND visible_turnero = 0)
      THEN 'extraccion' ELSE 'fila' END
    WHERE derivado_desde_turno_id IS NOT NULL AND derivacion_tipo IS NULL;
  `);
  db.exec(`
    UPDATE turnos
    SET envio_extraccion_box_id = derivado_desde_box_id
    WHERE derivacion_tipo = 'extraccion' AND envio_extraccion_box_id IS NULL;
  `);
}

export function migrate(db: Database.Database): void {
  const version = Number(db.pragma("user_version", { simple: true }) ?? 0);

  if (!tableExists(db, "filas")) {
    db.exec(SCHEMA_V2);
    db.pragma("user_version = 3");
    return;
  }

  if (version < 2) {
    upgradeToV2(db);
    db.pragma("user_version = 2");
  }
  if (version < 3) {
    upgradeToV3(db);
    db.pragma("user_version = 3");
  }
}
