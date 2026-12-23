import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { CONFIG } from "../src/config.js";

/**
 * Abre una conexión SQLite activando claves foráneas y modo WAL.
 * Soporta rutas de archivo o ":memory:" para pruebas aisladas.
 */
export function abrirBaseDatos(rutaDb = CONFIG.db.ruta) {
  const esMemoria = rutaDb === ":memory:" || rutaDb.startsWith("file::memory:");
  const rutaFinal = esMemoria ? rutaDb : resolve(rutaDb);

  if (!esMemoria) {
    mkdirSync(dirname(rutaFinal), { recursive: true });
  }

  const db = new DatabaseSync(rutaFinal);
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec("PRAGMA busy_timeout = 5000;");

  if (!esMemoria) {
    db.exec("PRAGMA journal_mode = WAL;");
  }

  return db;
}

/**
 * Verifica integridad estructural y de claves foráneas en SQLite.
 */
export function verificarIntegridad(db) {
  const integridad = db.prepare("PRAGMA integrity_check;").all();
  const clavesForaneas = db.prepare("PRAGMA foreign_key_check;").all();

  const okIntegridad =
    integridad.length === 1 && integridad[0].integrity_check === "ok";
  const okForaneas = clavesForaneas.length === 0;

  return {
    ok: okIntegridad && okForaneas,
    integridad,
    clavesForaneas,
  };
}
