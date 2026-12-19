import { CONFIG } from "./config.js";
import { obtenerClienteGemini } from "./gemini.js";
import {
  crearContenidoUsuario,
  crearInstruccionSistema,
} from "./prompt.js";
import { pedidoJsonSchema, validarPedido } from "./validar.js";

export class ErrorExtraccionPedido extends Error {
  constructor(message, { code = "ERROR_EXTRACCION", cause, issues = null } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = "ErrorExtraccionPedido";
    this.code = code;
    this.issues = issues;
  }
}

// Obtener fecha y hora actuales de referencia en la zona horaria del negocio,
// incluyendo explícitamente la fecha ISO (YYYY-MM-DD) y la hora (HH:mm).
function obtenerFechaHoraActual(fecha = new Date()) {
  const textoLocalizado = new Intl.DateTimeFormat(CONFIG.locale, {
    dateStyle: "full",
    timeStyle: "short",
    timeZone: CONFIG.zonaHoraria,
  }).format(fecha);

  const partes = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: CONFIG.zonaHoraria,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    })
      .formatToParts(fecha)
      .map(({ type, value }) => [type, value])
  );

  const horaIso = partes.hour === "24" ? "00" : partes.hour;
  const fechaIso = `${partes.year}-${partes.month}-${partes.day}`;
  const horaActual = `${horaIso}:${partes.minute}`;

  return `${textoLocalizado} (ISO: ${fechaIso} ${horaActual}, zona horaria: ${CONFIG.zonaHoraria})`;
}

// Función principal del extractor.
export async function extraerPedido(mensaje) {
  if (typeof mensaje !== "string" || !mensaje.trim()) {
    throw new ErrorExtraccionPedido("Debes proporcionar un mensaje válido.", {
      code: "ENTRADA_INVALIDA",
    });
  }

  const ai = obtenerClienteGemini();
  const fechaHoraActual = obtenerFechaHoraActual();
  const systemInstruction = crearInstruccionSistema();
  const contents = crearContenidoUsuario({
    fechaHoraActual,
    mensaje,
  });

  let response;

  try {
    response = await ai.models.generateContent({
      model: CONFIG.modelo,
      contents,
      config: {
        systemInstruction,
        temperature: CONFIG.temperatura,
        responseMimeType: "application/json",
        responseJsonSchema: pedidoJsonSchema,
      },
    });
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

  let pedido;

  try {
    pedido = JSON.parse(textoRespuesta);
  } catch (error) {
    throw new ErrorExtraccionPedido(
      "Gemini devolvió una respuesta que no es JSON válido.",
      {
        code: "JSON_INVALIDO",
        cause: error,
      }
    );
  }

  const resultado = validarPedido(pedido);

  if (!resultado.success) {
    throw new ErrorExtraccionPedido(
      "El pedido contiene datos inválidos y no puede continuar.",
      {
        code: "VALIDACION_INVALIDA",
        issues: resultado.error.issues,
      }
    );
  }

  return resultado.data;
}
