/**
 * Middleware de autorización por roles y estado activo en el servidor.
 */
export function requerirRol(...rolesPermitidos) {
  const conjuntoRoles = new Set(rolesPermitidos);

  return function verificarRol(req, res, next) {
    if (!req.usuario || req.usuario.activo !== 1) {
      return res.status(401).json({
        ok: false,
        error: {
          codigo: "NO_AUTENTICADO",
          mensaje: "Usuario no autenticado o inactivo.",
        },
      });
    }

    if (!conjuntoRoles.has(req.usuario.rol)) {
      return res.status(403).json({
        ok: false,
        error: {
          codigo: "PERMISO_DENEGADO",
          mensaje: "No tienes permisos para realizar esta operación.",
        },
      });
    }

    return next();
  };
}
