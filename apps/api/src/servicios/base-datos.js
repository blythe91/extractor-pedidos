import { abrirBaseDatos, verificarIntegridad } from "../../../../db/conexion.js";
import { inicializarBaseDatos } from "../../../../db/migraciones.js";
import { CONFIG } from "../../../../src/config.js";

let conexionCompartida = null;

function validarInstanciaDb(db) {
  if (!db || typeof db.prepare !== "function" || typeof db.close !== "function") {
    throw new TypeError("Se requiere una instancia válida de DatabaseSync.");
  }
}

function cerrarSilenciosamente(db) {
  try {
    if (db && typeof db.close === "function") {
      db.close();
    }
  } catch {
    // Se ignora si la conexión ya estaba cerrada o falló al abrirse.
  }
}

/**
 * Crea un controlador de ciclo de vida sobre una instancia SQLite ya abierta o nueva.
 */
export function crearGestorConexion(db, { esCompartida = false } = {}) {
  validarInstanciaDb(db);
  let cerrada = false;

  return {
    db,
    esCompartida,
    estaCerrada() {
      return cerrada;
    },
    cerrar() {
      if (cerrada) {
        return false;
      }
      cerrada = true;
      if (esCompartida && conexionCompartida?.db === db) {
        conexionCompartida = null;
      }
      db.close();
      return true;
    },
  };
}

/**
 * Abre, migra y verifica la integridad de SQLite.
 * Si falla algún paso, cierra la conexión antes de propagar el error.
 */
export function inicializarConexionBaseDatos({
  rutaDb = CONFIG.db.ruta,
  esCompartida = false,
} = {}) {
  const db = abrirBaseDatos(rutaDb);

  try {
    const migracion = inicializarBaseDatos(db);
    const integridad = verificarIntegridad(db);

    if (!integridad.ok) {
      throw new Error(
        "La base de datos SQLite no superó la verificación de integridad."
      );
    }

    const gestor = crearGestorConexion(db, { esCompartida });
    return {
      ...gestor,
      versionEsquema: migracion.versionActual,
      migracionesAplicadas: migracion.migracionesAplicadas,
      integridad,
    };
  } catch (error) {
    cerrarSilenciosamente(db);
    throw error;
  }
}

/**
 * Inicializa o reutiliza la única conexión SQLite compartida del proceso.
 */
export function inicializarBaseDatosApi({ rutaDb = CONFIG.db.ruta } = {}) {
  if (conexionCompartida && !conexionCompartida.estaCerrada()) {
    return conexionCompartida;
  }

  conexionCompartida = inicializarConexionBaseDatos({
    rutaDb,
    esCompartida: true,
  });

  return conexionCompartida;
}

/**
 * Devuelve la instancia SQLite compartida activa o null si no está inicializada.
 */
export function obtenerConexionCompartida() {
  if (!conexionCompartida || conexionCompartida.estaCerrada()) {
    return null;
  }
  return conexionCompartida.db;
}

/**
 * Cierra la conexión SQLite compartida de forma idempotente.
 */
export function cerrarBaseDatosApi() {
  if (!conexionCompartida) {
    return false;
  }
  const gestor = conexionCompartida;
  return gestor.cerrar();
}

/**
 * Verifica mediante una consulta ligera si una conexión SQLite está operativa.
 */
export function verificarSaludBaseDatos(db) {
  if (!db || typeof db.prepare !== "function") {
    return { disponible: false, error: new Error("Conexión SQLite no disponible.") };
  }

  try {
    const fila = db.prepare("SELECT 1 AS ok;").get();
    if (!fila || fila.ok !== 1) {
      return {
        disponible: false,
        error: new Error("La consulta de verificación SQLite no devolvió el resultado esperado."),
      };
    }
    return { disponible: true };
  } catch (error) {
    return { disponible: false, error };
  }
}
