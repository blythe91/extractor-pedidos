
import { crearPrompt } from "../src/prompt.js";

const prompt = crearPrompt({
  fechaHoraActual: "2026-12-17 01:40 (America/Caracas)",
  mensaje: "PRM-001\nHola, soy Ana. Quiero 3 cajas de mango para mañana."
});

console.log("¿Se creó el prompt correctamente?");

console.log("--------------------------------");

console.log(prompt);

console.log("--------------------------------");

console.log("Longitud del prompt:", prompt.length, "caracteres");

console.log("¿Contiene la especificación?",
  prompt.includes("# Especificación técnica del extractor de pedidos — Green Gold")
);

console.log("¿Incluye el delimitador <mensaje_promotor>?",
  prompt.includes("<mensaje_promotor>")
);

console.log("¿Reconoce las cajas?",
  prompt.includes("cajas")
);
