import { verificarSaludBaseDatos } from "../servicios/base-datos.js";

/**
 * Controlador de salud para verificar disponibilidad de la API y de SQLite.
 */
export function crearControladorSalud(config, { db } = {}) {
  return function obtenerSalud(req, res) {
    const conexion = db !== undefined ? db : req.app?.locals?.db;

    if (conexion === undefined) {
      return res.status(200).json({
        ok: true,
        servicio: config.nombre,
        estado: "disponible",
        entorno: config.entorno,
        timestamp: new Date().toISOString(),
      });
    }

    const estadoDb = verificarSaludBaseDatos(conexion);

    if (!estadoDb.disponible) {
      console.error(
        "[api] Error al verificar SQLite en /api/health:",
        estadoDb.error?.message || "conexión no disponible"
      );

      return res.status(503).json({
        ok: false,
        servicio: config.nombre,
        estado: "degradado",
        entorno: config.entorno,
        baseDatos: {
          estado: "no_disponible",
        },
        timestamp: new Date().toISOString(),
      });
    }

    return res.status(200).json({
      ok: true,
      servicio: config.nombre,
      estado: "disponible",
      entorno: config.entorno,
      baseDatos: {
        estado: "disponible",
      },
      timestamp: new Date().toISOString(),
    });
  };
}
