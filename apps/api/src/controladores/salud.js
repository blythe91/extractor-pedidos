/**
 * Controlador de salud para verificar disponibilidad básica de la API.
 */
export function crearControladorSalud(config) {
  return function obtenerSalud(_req, res) {
    res.status(200).json({
      ok: true,
      servicio: config.nombre,
      estado: "disponible",
      entorno: config.entorno,
      timestamp: new Date().toISOString(),
    });
  };
}
