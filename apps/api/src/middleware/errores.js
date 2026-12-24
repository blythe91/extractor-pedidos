/**
 * Responde con 404 JSON cuando ninguna ruta coincide con la solicitud.
 */
export function manejarRutaNoEncontrada(_req, res) {
  res.status(404).json({
    ok: false,
    error: {
      codigo: "RUTA_NO_ENCONTRADA",
      mensaje: "La ruta solicitada no existe.",
    },
  });
}

/**
 * Manejador centralizado de errores sin exponer detalles internos ni trazas.
 */
export function manejarErrorCentralizado(err, _req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    return res.status(400).json({
      ok: false,
      error: {
        codigo: "JSON_INVALIDO",
        mensaje: "El cuerpo de la solicitud no es un JSON válido.",
      },
    });
  }

  const status = Number.isInteger(err?.statusCode)
    ? err.statusCode
    : Number.isInteger(err?.status)
      ? err.status
      : 500;

  if (status >= 400 && status < 600 && err?.exponer === true) {
    if (err.retryAfter !== undefined) {
      res.set("Retry-After", String(err.retryAfter));
    }
    return res.status(status).json({
      ok: false,
      error: {
        codigo: typeof err.codigo === "string" ? err.codigo : "SOLICITUD_INVALIDA",
        mensaje: err.message || "La solicitud no es válida.",
      },
    });
  }

  console.error("[api] Error interno no controlado:", err?.message || err);

  return res.status(500).json({
    ok: false,
    error: {
      codigo: "ERROR_INTERNO",
      mensaje: "Error interno del servidor.",
    },
  });
}
