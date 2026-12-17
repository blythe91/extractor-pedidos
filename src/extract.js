
import { GoogleGenAI } from "@google/genai";
import { CONFIG } from "./config.js";
import { crearPrompt } from "./prompt.js";
import { validarPedido } from "./validar.js";

// Inicializar Gemini.
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
});

// Obtener fecha y hora actuales de Venezuela.
function obtenerFechaHoraActual() {
  return new Intl.DateTimeFormat("es-VE", {
    dateStyle: "full",
    timeStyle: "short",
    timeZone: CONFIG.zonaHoraria,
  }).format(new Date());
}

// Función principal del extractor.
export async function extraerPedido(mensaje) {
  if (typeof mensaje !== "string" || !mensaje.trim()) {
    throw new Error("Debes proporcionar un mensaje válido.");
  }

  const fechaHoraActual = obtenerFechaHoraActual();

  const prompt = crearPrompt({
    fechaHoraActual,
    mensaje,
  });

  try {
    console.log("Enviando pedido a Gemini...");

    const response = await ai.models.generateContent({
      model: CONFIG.modelo,
      contents: prompt,
      config: {
        responseMimeType: "application/json",
      },
    });

    const textoRespuesta = response.text;

    if (!textoRespuesta) {
      throw new Error("Gemini devolvió una respuesta vacía.");
    }

    // Convertir la respuesta a objeto JavaScript.
    let pedido;

    try {
      pedido = JSON.parse(textoRespuesta);
    } catch {
      throw new Error(
        "Gemini devolvió una respuesta que no es JSON válido."
      );
    }

    // Validar el pedido con Zod.
    console.log("Validando pedido con Zod...");

    const resultado = validarPedido(pedido);

    if (!resultado.success) {
      console.error("El pedido no superó la validación:");

      console.error(
        JSON.stringify(resultado.error.issues, null, 2)
      );

      throw new Error(
        "El pedido contiene datos inválidos y no puede continuar."
      );
    }

    console.log("Pedido validado correctamente.");

    return resultado.data;

  } catch (error) {
    console.error("Error al procesar el pedido:");
    console.error(error.message);
    throw error;
  }
}
