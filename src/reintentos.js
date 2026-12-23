import { CONFIG } from "./config.js";

const ESTADOS_HTTP_REINTENTABLES = new Set([429, 500, 502, 503, 504]);
const CODIGOS_RED_TRANSITORIOS = new Set([
  "ECONNRESET",
  "ETIMEDOUT",
  "EAI_AGAIN",
  "UND_ERR_CONNECT_TIMEOUT",
  "ECONNREFUSED",
  "EPIPE",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "ENOTFOUND",
]);

function esperarPorDefecto(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Recorre el error y su cadena de cause evitando ciclos.
function recopilarCadenaErrores(errorInicial) {
  const cadena = [];
  const visitados = new Set();
  let actual = errorInicial;

  while (actual && typeof actual === "object" && !visitados.has(actual)) {
    visitados.add(actual);
    cadena.push(actual);
    actual = actual.cause;
  }

  return cadena;
}

function obtenerEstadoHttp(error) {
  for (const err of recopilarCadenaErrores(error)) {
    const candidato = err.status ?? err.statusCode ?? err.httpStatus ?? err.response?.status;
    if (typeof candidato === "number" && Number.isFinite(candidato)) {
      return candidato;
    }
  }
  return null;
}

// Determina si un error es temporal y seguro para reintentar.
export function esErrorTemporal(error) {
  if (!error || typeof error !== "object") {
    return false;
  }

  const cadena = recopilarCadenaErrores(error);

  // Nunca reintentar cancelaciones intencionales.
  if (
    cadena.some(
      (err) => err.name === "AbortError" || err.code === "ABORT_ERR"
    )
  ) {
    return false;
  }

  const status = obtenerEstadoHttp(error);
  if (status !== null) {
    return ESTADOS_HTTP_REINTENTABLES.has(status);
  }

  for (const err of cadena) {
    if (typeof err.code === "string" && CODIGOS_RED_TRANSITORIOS.has(err.code)) {
      return true;
    }

    if (
      err.name === "APIConnectionError" ||
      err.name === "APIConnectionTimeoutError"
    ) {
      return true;
    }

    if (typeof err.message === "string") {
      const msg = err.message.toLowerCase();
      if (
        msg.includes("fetch failed") ||
        msg.includes("socket hang up") ||
        msg.includes("timed out") ||
        msg.includes("timeout") ||
        msg.includes("network error")
      ) {
        return true;
      }
    }
  }

  return false;
}

function leerCabecera(headers, nombre) {
  if (!headers || typeof headers !== "object") {
    return null;
  }

  if (typeof headers.get === "function") {
    return headers.get(nombre) ?? null;
  }

  const clave = Object.keys(headers).find(
    (k) => k.toLowerCase() === nombre.toLowerCase()
  );
  return clave ? headers[clave] : null;
}

function parsearRetryAfter(valor) {
  if (typeof valor === "number" && Number.isFinite(valor) && valor > 0) {
    return Math.round(valor * 1000);
  }

  if (typeof valor !== "string" || !valor.trim()) {
    return null;
  }

  const texto = valor.trim();
  const segundos = Number(texto);
  if (Number.isFinite(segundos) && segundos > 0) {
    return Math.round(segundos * 1000);
  }

  const fechaMs = Date.parse(texto);
  if (!Number.isNaN(fechaMs)) {
    const delta = fechaMs - Date.now();
    return delta > 0 ? delta : null;
  }

  return null;
}

// Extrae el tiempo de espera sugerido por el proveedor en milisegundos, si existe.
export function obtenerEsperaProveedorMs(error) {
  for (const err of recopilarCadenaErrores(error)) {
    if (
      typeof err.retryAfterMs === "number" &&
      Number.isFinite(err.retryAfterMs) &&
      err.retryAfterMs > 0
    ) {
      return err.retryAfterMs;
    }

    const headerVal =
      leerCabecera(err.headers, "retry-after") ??
      leerCabecera(err.response?.headers, "retry-after");
    const desdeHeader = parsearRetryAfter(headerVal);
    if (desdeHeader !== null) {
      return desdeHeader;
    }

    const detalles = err.error?.details ?? err.details;
    if (Array.isArray(detalles)) {
      for (const detalle of detalles) {
        if (typeof detalle?.retryDelay === "string") {
          const match = detalle.retryDelay.trim().match(/^(\d+(?:\.\d+)?)s$/);
          if (match) {
            const ms = Math.round(Number(match[1]) * 1000);
            if (ms > 0) {
              return ms;
            }
          }
        }
      }
    }
  }

  return null;
}

// Calcula la espera exponencial con jitter aleatorio y respeta Retry-After si es mayor.
export function calcularEsperaMs(
  intentoFallido,
  error,
  {
    esperaBaseMs = CONFIG.reintentos.esperaBaseMs,
    factorExponencial = CONFIG.reintentos.factorExponencial,
    jitterMaxMs = CONFIG.reintentos.jitterMaxMs,
    randomFn = Math.random,
  } = {}
) {
  const backoff = esperaBaseMs * Math.pow(factorExponencial, intentoFallido - 1);
  const jitter = Math.min(
    jitterMaxMs,
    Math.max(0, Math.floor(randomFn() * (jitterMaxMs + 1)))
  );
  const calculada = backoff + jitter;

  const esperaProveedor = obtenerEsperaProveedorMs(error);
  if (esperaProveedor !== null && esperaProveedor > calculada) {
    return esperaProveedor;
  }

  return calculada;
}

// Ejecuta una operación asíncrona con hasta maxIntentos totales ante errores temporales.
export async function ejecutarConReintentos(
  fn,
  {
    maxIntentos = CONFIG.reintentos.maxIntentos,
    esperaBaseMs = CONFIG.reintentos.esperaBaseMs,
    factorExponencial = CONFIG.reintentos.factorExponencial,
    jitterMaxMs = CONFIG.reintentos.jitterMaxMs,
    esperar = esperarPorDefecto,
    randomFn = Math.random,
  } = {}
) {
  let ultimoError;

  for (let intento = 1; intento <= maxIntentos; intento++) {
    try {
      return await fn(intento);
    } catch (error) {
      ultimoError = error;

      if (intento >= maxIntentos || !esErrorTemporal(error)) {
        throw error;
      }

      const esperaMs = calcularEsperaMs(intento, error, {
        esperaBaseMs,
        factorExponencial,
        jitterMaxMs,
        randomFn,
      });

      await esperar(esperaMs);
    }
  }

  throw ultimoError;
}
