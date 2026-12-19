import "dotenv/config";
import { GoogleGenAI } from "@google/genai";

let clienteGemini = null;

export function obtenerApiKey() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey) {
    throw new Error(
      "Falta configurar GEMINI_API_KEY en el archivo .env"
    );
  }

  return apiKey;
}

export function obtenerClienteGemini() {
  if (!clienteGemini) {
    clienteGemini = new GoogleGenAI({
      apiKey: obtenerApiKey(),
    });
  }

  return clienteGemini;
}
