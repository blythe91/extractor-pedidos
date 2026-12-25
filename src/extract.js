import { CONFIG } from "./config.js";
import { escribirCache, generarClaveCache, leerCache } from "./cache.js";
import { obtenerClienteGemini } from "./gemini.js";
import {
  crearContenidoUsuario,
  crearInstruccionSistema,
} from "./prompt.js";
import { ejecutarConReintentos } from "./reintentos.js";
import {
  respuestaJsonSchema,
  validarRespuestaFinal,
  validarRespuestaGemini,
} from "./validar.js";

const DIAS_HABILES_MINIMOS = 3;
const MS_POR_DIA = 24 * 60 * 60 * 1000;
const REGEX_CODIGO_PROMOTOR = /^PRM-\d{3,}$/;
const REGEX_CODIGOS_PROMOTOR_EN_TEXTO = /\bPRM-\d{3,}\b/gi;

export class ErrorExtraccionPedido extends Error {
  constructor(message, { code = "ERROR_EXTRACCION", cause, issues = null } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = "ErrorExtraccionPedido";
    this.code = code;
    this.issues = issues;
  }
}

// Valida que una cadena tenga formato YYYY-MM-DD y represente una fecha real.
function esFechaIsoValida(fechaIso) {
  if (typeof fechaIso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(fechaIso)) {
    return false;
  }

  const date = new Date(`${fechaIso}T00:00:00.000Z`);
  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === fechaIso
  );
}

// Obtiene la fecha actual (YYYY-MM-DD) en la zona horaria del negocio.
export function obtenerFechaReferenciaActual(fecha = new Date()) {
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: CONFIG.zonaHoraria,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(fecha)
      .map(({ type, value }) => [type, value])
  );

  return `${partes.year}-${partes.month}-${partes.day}`;
}

// Construye la referencia temporal legible para el prompt a partir de una fecha explícita o actual.
function formatearReferenciaTemporal(fechaReferencia) {
  if (fechaReferencia !== undefined) {
    if (!esFechaIsoValida(fechaReferencia)) {
      throw new ErrorExtraccionPedido(
        "La fecha de referencia debe tener formato YYYY-MM-DD válido.",
        { code: "FECHA_REFERENCIA_INVALIDA" }
      );
    }

    const [year, month, day] = fechaReferencia.split("-").map(Number);
    // Usamos las 12:00 UTC para que en America/Caracas (-04:00) siga siendo exactamente el mismo día.
    const fechaMediodia = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
    const textoLocalizado = new Intl.DateTimeFormat(CONFIG.locale, {
      dateStyle: "full",
      timeZone: CONFIG.zonaHoraria,
    }).format(fechaMediodia);

    return {
      fechaReferencia,
      fechaHoraActual: `${textoLocalizado} (ISO: ${fechaReferencia}, zona horaria: ${CONFIG.zonaHoraria})`,
    };
  }

  const ahora = new Date();
  const fechaActual = obtenerFechaReferenciaActual(ahora);
  const textoLocalizado = new Intl.DateTimeFormat(CONFIG.locale, {
    dateStyle: "full",
    timeStyle: "short",
    timeZone: CONFIG.zonaHoraria,
  }).format(ahora);

  const partes = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: CONFIG.zonaHoraria,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    })
      .formatToParts(ahora)
      .map(({ type, value }) => [type, value])
  );

  const horaIso = partes.hour === "24" ? "00" : partes.hour;

  return {
    fechaReferencia: fechaActual,
    fechaHoraActual: `${textoLocalizado} (ISO: ${fechaActual} ${horaIso}:${partes.minute}, zona horaria: ${CONFIG.zonaHoraria})`,
  };
}

// Cuenta días hábiles posteriores a fechaInicioIso hasta fechaFinIso (sábado cuenta, domingo no).
export function contarDiasHabiles(fechaInicioIso, fechaFinIso) {
  if (!esFechaIsoValida(fechaInicioIso) || !esFechaIsoValida(fechaFinIso)) {
    return 0;
  }

  const [y1, m1, d1] = fechaInicioIso.split("-").map(Number);
  const [y2, m2, d2] = fechaFinIso.split("-").map(Number);

  const inicio = Date.UTC(y1, m1 - 1, d1);
  const fin = Date.UTC(y2, m2 - 1, d2);

  if (fin <= inicio) {
    return 0;
  }

  let diasHabiles = 0;

  for (let ts = inicio + MS_POR_DIA; ts <= fin; ts += MS_POR_DIA) {
    const diaSemana = new Date(ts).getUTCDay();
    if (diaSemana !== 0) {
      diasHabiles += 1;
    }
  }

  return diasHabiles;
}

// Verifica si la fecha de entrega cumple al menos 3 días hábiles posteriores a la fecha de referencia.
export function cumplePlazoEntrega(
  fechaEntrega,
  fechaReferencia,
  diasMinimos = DIAS_HABILES_MINIMOS
) {
  if (!esFechaIsoValida(fechaEntrega) || !esFechaIsoValida(fechaReferencia)) {
    return false;
  }

  return contarDiasHabiles(fechaReferencia, fechaEntrega) >= diasMinimos;
}

// Extrae el código obligatorio de promotor al inicio del mensaje original.
export function extraerCodigoPromotor(mensaje) {
  if (typeof mensaje !== "string") {
    return null;
  }

  const coincidencia = mensaje.trim().match(/^PRM-\d{3,}(?=\s|$)/);
  return coincidencia ? coincidencia[0] : null;
}

// Valida el formato de un código de promotor explícito (PRM- seguido de 3 o más dígitos).
function normalizarPromotorEsperado(promotorEsperado) {
  if (typeof promotorEsperado !== "string") {
    return null;
  }

  const limpio = promotorEsperado.trim();
  return REGEX_CODIGO_PROMOTOR.test(limpio) ? limpio : null;
}

// Detecta códigos PRM-XXX dentro del texto que difieran del promotor atribuido por el backend.
function detectarPromotorDiscrepanteEnMensaje(mensaje, promotorAtribuido) {
  const coincidencias = mensaje.match(REGEX_CODIGOS_PROMOTOR_EN_TEXTO);
  if (!coincidencias) {
    return null;
  }

  for (const codigo of coincidencias) {
    const normalizado = codigo.toUpperCase();
    if (normalizado !== promotorAtribuido) {
      return normalizado;
    }
  }

  return null;
}

// Calcula requiere_revision individualmente para cada pedido según las reglas de negocio.
export function calcularRequiereRevision(
  pedido,
  { fechaReferencia, promotorCoincide = true } = {}
) {
  if (!promotorCoincide) {
    return true;
  }

  if (!pedido.cliente) {
    return true;
  }

  if (!pedido.fecha_entrega) {
    return true;
  }

  if (!cumplePlazoEntrega(pedido.fecha_entrega, fechaReferencia)) {
    return true;
  }

  if (!Array.isArray(pedido.items) || pedido.items.length === 0) {
    return true;
  }

  const tieneItemIncompleto = pedido.items.some(
    (item) =>
      item.producto === null ||
      item.sku === null ||
      item.cantidad === null ||
      item.unidad === null
  );
  if (tieneItemIncompleto) {
    return true;
  }

  return pedido.ambiguedades.length > 0 || pedido.faltantes.length > 0;
}

// Función principal del extractor.
export async function extraerPedido(
  mensaje,
  {
    fechaReferencia,
    promotorEsperado: promotorEsperadoOpcion,
    usarCache = CONFIG.cache.habilitada,
    directorioCache = CONFIG.cache.directorio,
    clienteGemini = null,
    esperar,
    randomFn,
  } = {}
) {
  if (typeof mensaje !== "string" || !mensaje.trim()) {
    throw new ErrorExtraccionPedido("Debes proporcionar un mensaje válido.", {
      code: "ENTRADA_INVALIDA",
    });
  }

  let promotorEsperado;
  let mensajeParaPrompt = mensaje;

  if (promotorEsperadoOpcion !== undefined) {
    promotorEsperado = normalizarPromotorEsperado(promotorEsperadoOpcion);
    if (promotorEsperado === null) {
      throw new ErrorExtraccionPedido(
        "El código de promotor esperado es inválido (formato PRM- seguido de 3 o más dígitos).",
        { code: "PROMOTOR_INVALIDO" }
      );
    }

    const codigoDiscrepante = detectarPromotorDiscrepanteEnMensaje(
      mensaje,
      promotorEsperado
    );
    if (codigoDiscrepante !== null) {
      throw new ErrorExtraccionPedido(
        `El mensaje contiene un código de promotor (${codigoDiscrepante}) que no coincide con el promotor autorizado (${promotorEsperado}).`,
        { code: "PROMOTOR_DISCREPANTE" }
      );
    }

    if (extraerCodigoPromotor(mensaje) !== promotorEsperado) {
      mensajeParaPrompt = `${promotorEsperado}\n${mensaje.trim()}`;
    }
  } else {
    promotorEsperado = extraerCodigoPromotor(mensaje);
    if (promotorEsperado === null) {
      throw new ErrorExtraccionPedido(
        "El mensaje no comienza con un código de promotor válido (formato PRM- seguido de 3 o más dígitos).",
        { code: "PROMOTOR_INVALIDO" }
      );
    }
  }

  const referencia = formatearReferenciaTemporal(fechaReferencia);
  const systemInstruction = crearInstruccionSistema();
  const contents = crearContenidoUsuario({
    fechaHoraActual: referencia.fechaHoraActual,
    mensaje: mensajeParaPrompt,
  });

  const claveCache = generarClaveCache({
    modelo: CONFIG.modelo,
    temperatura: CONFIG.temperatura,
    systemInstruction,
    contents,
    responseJsonSchema: respuestaJsonSchema,
  });

  const resultadoEnCache = await leerCache(claveCache, {
    directorio: directorioCache,
    habilitada: usarCache,
    validar: validarRespuestaFinal,
  });

  if (resultadoEnCache) {
    if (resultadoEnCache.pedidos.length === 0) {
      throw new ErrorExtraccionPedido(
        "El mensaje tiene un código de promotor válido, pero no constituye un pedido.",
        { code: "MENSAJE_SIN_PEDIDO" }
      );
    }

    return resultadoEnCache;
  }

  const ai = clienteGemini ?? obtenerClienteGemini();

  let response;

  try {
    response = await ejecutarConReintentos(
      () =>
        ai.models.generateContent({
          model: CONFIG.modelo,
          contents,
          config: {
            systemInstruction,
            temperature: CONFIG.temperatura,
            responseMimeType: "application/json",
            responseJsonSchema: respuestaJsonSchema,
          },
        }),
      {
        ...(esperar ? { esperar } : {}),
        ...(randomFn ? { randomFn } : {}),
      }
    );
  } catch (error) {
    throw new ErrorExtraccionPedido(
      `Error al comunicarse con la API de Gemini: ${error.message}`,
      {
        code: "ERROR_API_GEMINI",
        cause: error,
      }
    );
  }

  const textoRespuesta = response.text;

  if (!textoRespuesta || !textoRespuesta.trim()) {
    throw new ErrorExtraccionPedido("Gemini devolvió una respuesta vacía.", {
      code: "RESPUESTA_VACIA",
    });
  }

  let datosCrudos;

  try {
    datosCrudos = JSON.parse(textoRespuesta);
  } catch (error) {
    throw new ErrorExtraccionPedido(
      "Gemini devolvió una respuesta que no es JSON válido.",
      {
        code: "JSON_INVALIDO",
        cause: error,
      }
    );
  }

  const resultado = validarRespuestaGemini(datosCrudos);

  if (!resultado.success) {
    throw new ErrorExtraccionPedido(
      "La respuesta de extracción contiene datos inválidos y no puede continuar.",
      {
        code: "VALIDACION_INVALIDA",
        issues: resultado.error.issues,
      }
    );
  }

  const datosGemini = resultado.data;

  if (datosGemini.pedidos.length === 0) {
    const respuestaSinPedido = {
      promotor_codigo: promotorEsperado,
      pedidos: [],
    };
    const validacionSinPedido = validarRespuestaFinal(respuestaSinPedido);

    if (!validacionSinPedido.success) {
      throw new ErrorExtraccionPedido(
        "La respuesta final no cumple con el contrato de salida v1.1.",
        {
          code: "VALIDACION_FINAL_INVALIDA",
          issues: validacionSinPedido.error.issues,
        }
      );
    }

    await escribirCache(claveCache, validacionSinPedido.data, {
      directorio: directorioCache,
      habilitada: usarCache,
    });

    throw new ErrorExtraccionPedido(
      "El mensaje tiene un código de promotor válido, pero no constituye un pedido.",
      { code: "MENSAJE_SIN_PEDIDO" }
    );
  }

  const promotorCoincide = datosGemini.promotor_codigo === promotorEsperado;

  const pedidosFinales = datosGemini.pedidos.map((pedido) => {
    const ambiguedades = [...pedido.ambiguedades];

    if (!promotorCoincide) {
      ambiguedades.push(
        `El código de promotor devuelto por Gemini (${datosGemini.promotor_codigo ?? "null"}) no coincide con el código del mensaje original (${promotorEsperado}).`
      );
    }

    const pedidoConReglas = {
      ...pedido,
      ambiguedades,
    };

    const requiere_revision = calcularRequiereRevision(pedidoConReglas, {
      fechaReferencia: referencia.fechaReferencia,
      promotorCoincide,
    });

    return {
      ...pedidoConReglas,
      requiere_revision,
    };
  });

  const respuestaFinal = {
    promotor_codigo: promotorEsperado,
    pedidos: pedidosFinales,
  };

  const validacionFinal = validarRespuestaFinal(respuestaFinal);

  if (!validacionFinal.success) {
    throw new ErrorExtraccionPedido(
      "La respuesta final no cumple con el contrato de salida v1.1.",
      {
        code: "VALIDACION_FINAL_INVALIDA",
        issues: validacionFinal.error.issues,
      }
    );
  }

  await escribirCache(claveCache, validacionFinal.data, {
    directorio: directorioCache,
    habilitada: usarCache,
  });

  return validacionFinal.data;
}
