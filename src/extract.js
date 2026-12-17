
import { GoogleGenAI } from "@google/genai";
import { CONFIG } from "./config.js";
import { crearPrompt } from "./prompt.js";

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

  // Obtener la fecha actual.
  const fechaHoraActual = obtenerFechaHoraActual();

  // Construir las instrucciones para Gemini.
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

    // Obtener la respuesta de Gemini.
    const textoRespuesta = response.text;

    if (!textoRespuesta) {
      throw new Error("Gemini devolvió una respuesta vacía.");
    }

    // Convertir el texto JSON en un objeto JavaScript.
    let pedido;

    try {
      pedido = JSON.parse(textoRespuesta);
    } catch {
      throw new Error(
        "Gemini devolvió una respuesta que no es JSON válido."
      );
    }

    return pedido;

  } catch (error) {
    console.error("Error al extraer el pedido:");
    console.error(error.message);
    throw error;
  }
}
