const METODOS_MUTABLES = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function extraerOrigenDesdeReferer(referer) {
  if (typeof referer !== "string" || referer.trim() === "") {
    return null;
  }
  try {
    return new URL(referer).origin;
  } catch {
    return "__INVALIDO__";
  }
}

function tieneCuerpoHttp(req) {
  const contentLength = req.headers["content-length"];
  const transferEncoding = req.headers["transfer-encoding"];
  if (transferEncoding !== undefined) {
    return true;
  }
  if (contentLength !== undefined && Number(contentLength) > 0) {
    return true;
  }
  return false;
}

function esContentTypeJson(req) {
  const contentType = req.headers["content-type"];
  if (typeof contentType !== "string") {
    return false;
  }
  const mediaType = contentType.split(";")[0].trim().toLowerCase();
  return mediaType === "application/json";
}

/**
 * Middleware de protección CSRF para métodos mutables (POST, PUT, PATCH, DELETE).
 * Exige Origin o Referer permitido y Content-Type: application/json cuando hay cuerpo.
 */
export function crearMiddlewareCsrf(
  config,
  { permitirSinOrigenEnTest = true } = {}
) {
  const origenesPermitidos = new Set(config.origenesPermitidos ?? []);
  const esEntornoTest = config.entorno === "test";

  return function validarCsrf(req, res, next) {
    if (!METODOS_MUTABLES.has(req.method)) {
      return next();
    }

    if (tieneCuerpoHttp(req) && !esContentTypeJson(req)) {
      return res.status(415).json({
        ok: false,
        error: {
          codigo: "CONTENT_TYPE_NO_SOPORTADO",
          mensaje: "Las solicitudes con cuerpo deben enviarse como application/json.",
        },
      });
    }

    const origin =
      typeof req.headers.origin === "string" ? req.headers.origin.trim() : null;
    const refererOrigen = extraerOrigenDesdeReferer(req.headers.referer);

    if (origin) {
      if (!origenesPermitidos.has(origin)) {
        return res.status(403).json({
          ok: false,
          error: {
            codigo: "CSRF_ORIGEN_INVALIDO",
            mensaje: "Origen de solicitud no permitido.",
          },
        });
      }
      return next();
    }

    if (refererOrigen) {
      if (
        refererOrigen === "__INVALIDO__" ||
        !origenesPermitidos.has(refererOrigen)
      ) {
        return res.status(403).json({
          ok: false,
          error: {
            codigo: "CSRF_ORIGEN_INVALIDO",
            mensaje: "Referencia de origen no permitida.",
          },
        });
      }
      return next();
    }

    if (esEntornoTest && permitirSinOrigenEnTest) {
      return next();
    }

    return res.status(403).json({
      ok: false,
      error: {
        codigo: "CSRF_ORIGEN_REQUERIDO",
        mensaje: "Se requiere cabecera Origin o Referer válida para esta operación.",
      },
    });
  };
}

/**
 * Limitador de intentos para /api/auth/login combinando IP y username normalizado.
 */
export function crearRateLimiterLogin({
  maxIntentos = 10,
  ventanaMs = 15 * 60 * 1000,
  ahora = () => Date.now(),
} = {}) {
  const registros = new Map();

  function construirClave(req) {
    const ip = req.ip || req.socket?.remoteAddress || "desconocida";
    const username =
      typeof req.body?.username === "string"
        ? req.body.username.trim().toLowerCase()
        : "";
    return `${ip}::${username}`;
  }

  function limpiarExpirados(lista, timestampActual) {
    const limite = timestampActual - ventanaMs;
    return lista.filter((ts) => ts > limite);
  }

  function middleware(req, res, next) {
    const clave = construirClave(req);
    const ahoraMs = ahora();
    const previos = limpiarExpirados(registros.get(clave) ?? [], ahoraMs);

    if (previos.length === 0) {
      registros.delete(clave);
    } else {
      registros.set(clave, previos);
    }

    if (previos.length >= maxIntentos) {
      return res.status(429).json({
        ok: false,
        error: {
          codigo: "RATE_LIMIT_EXCEDIDO",
          mensaje: "Demasiados intentos de inicio de sesión. Intenta más tarde.",
        },
      });
    }

    req._rateLimitLoginClave = clave;
    return next();
  }

  function registrarFallo(req) {
    const clave = req._rateLimitLoginClave ?? construirClave(req);
    const ahoraMs = ahora();
    const previos = limpiarExpirados(registros.get(clave) ?? [], ahoraMs);
    previos.push(ahoraMs);
    registros.set(clave, previos);
  }

  function limpiarExito(req) {
    const clave = req._rateLimitLoginClave ?? construirClave(req);
    registros.delete(clave);
  }

  return {
    middleware,
    registrarFallo,
    limpiarExito,
  };
}
