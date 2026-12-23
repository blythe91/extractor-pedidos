import { DDL_ESQUEMA_V1_2, VERSION_ESQUEMA } from "./esquema.js";

const MIGRACIONES = [
  {
    version: VERSION_ESQUEMA,
    descripcion: "Esquema inicial Green Gold v1.2 (21 entidades, índices y triggers)",
    sql: DDL_ESQUEMA_V1_2,
  },
];

function asegurarTablaMigraciones(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ESQUEMA_MIGRACIONES (
      version TEXT PRIMARY KEY,
      descripcion TEXT NOT NULL,
      aplicada_en TEXT NOT NULL
    );
  `);
}

/**
 * Ejecuta migraciones pendientes de forma transaccional sin eliminar ni sobrescribir datos existentes.
 */
export function migrarBaseDatos(db) {
  db.exec("PRAGMA foreign_keys = ON;");
  asegurarTablaMigraciones(db);

  const aplicadas = new Set(
    db
      .prepare("SELECT version FROM ESQUEMA_MIGRACIONES;")
      .all()
      .map((fila) => fila.version)
  );

  const migracionesAplicadas = [];

  for (const migracion of MIGRACIONES) {
    if (aplicadas.has(migracion.version)) {
      continue;
    }

    db.exec("BEGIN IMMEDIATE;");
    try {
      db.exec(migracion.sql);
      db.prepare(
        "INSERT INTO ESQUEMA_MIGRACIONES (version, descripcion, aplicada_en) VALUES (?, ?, ?);"
      ).run(migracion.version, migracion.descripcion, new Date().toISOString());
      db.exec("COMMIT;");
      migracionesAplicadas.push(migracion.version);
    } catch (error) {
      db.exec("ROLLBACK;");
      throw error;
    }
  }

  return {
    versionActual: VERSION_ESQUEMA,
    migracionesAplicadas,
  };
}

/**
 * Alias de inicialización segura para la base de datos.
 */
export function inicializarBaseDatos(db) {
  return migrarBaseDatos(db);
}
