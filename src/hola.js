
import { GoogleGenAI } from "@google/genai";
import { CONFIG } from "./config.js";

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
});

async function main() {
  try {
    console.log("Conectando con Gemini...");
    console.log(`Modelo: ${CONFIG.modelo}`);

    const response = await ai.models.generateContent({
      model: CONFIG.modelo,
      contents: "Di hola en una frase en español.",
    });

    console.log("\nRespuesta de Gemini:");
    console.log(response.text);

  } catch (error) {
    console.error("Error al comunicarse con Gemini:");
    console.error(error.message);
    process.exitCode = 1;
  }
}

main();
