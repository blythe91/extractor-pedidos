export class ErrorApi extends Error {
  constructor(mensaje, { status = 500, codigo = "ERROR_API", retryAfter } = {}) {
    super(mensaje);
    this.name = "ErrorApi";
    this.status = status;
    this.codigo = codigo;
    this.retryAfter = retryAfter;
  }
}

export async function solicitarApi(ruta, { method = "GET", body, headers = {} } = {}) {
  const opciones = {
    method,
    credentials: "include",
    headers: { ...headers },
  };

  if (body !== undefined) {
    opciones.headers["Content-Type"] = "application/json";
    opciones.body = JSON.stringify(body);
  }

  const respuesta = await fetch(ruta, opciones);
  let datos = null;
  try {
    datos = await respuesta.json();
  } catch {
    datos = null;
  }

  if (!respuesta.ok || datos?.ok === false) {
    const codigo = datos?.error?.codigo ?? "ERROR_API";
    const mensaje =
      datos?.error?.mensaje ?? `Error HTTP ${respuesta.status} al consultar ${ruta}.`;
    const retryAfter = respuesta.headers.get("retry-after");
    throw new ErrorApi(mensaje, {
      status: respuesta.status,
      codigo,
      retryAfter: retryAfter ? Number(retryAfter) : undefined,
    });
  }

  return datos;
}

export function generarClaveIdempotencia() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `gg-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
