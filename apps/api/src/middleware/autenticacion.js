import { extraerCookies, NOMBRE_COOKIE_SESION } from "../servicios/sesiones.js";

/**
 * Middleware de autenticación por cookie de sesión persistida en SQLite.
 * Verifica existencia de cookie, vigencia de sesión y usuario activo.
 */
export function crearMiddlewareAutenticacion(servicioSesiones) {
  return function requerirAutenticacion(req, res, next) {
    const cookies = extraerCookies(req.headers.cookie);
    const token = cookies[NOMBRE_COOKIE_SESION];

    if (!token) {
      return res.status(401).json({
        ok: false,
        error: {
          codigo: "NO_AUTENTICADO",
          mensaje: "Debes iniciar sesión para acceder a este recurso.",
        },
      });
    }

    const sesionActiva = servicioSesiones.validarToken(token);
    if (!sesionActiva) {
      return res.status(401).json({
        ok: false,
        error: {
          codigo: "SESION_INVALIDA",
          mensaje: "La sesión es inválida o ha expirado.",
        },
      });
    }

    if (
      sesionActiva.usuario.rol === "PROMOTOR" &&
      (sesionActiva.usuario.promotor_id === null ||
        sesionActiva.usuario.promotor_activo !== 1)
    ) {
      return res.status(401).json({
        ok: false,
        error: {
          codigo: "SESION_INVALIDA",
          mensaje: "La sesión es inválida o el promotor está inactivo.",
        },
      });
    }

    req.usuario = sesionActiva.usuario;
    req.sesion = sesionActiva.sesion;
    req.tokenSesion = token;
    return next();
  };
}
