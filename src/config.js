import "dotenv/config";

export const CONFIG = {
  modelo: "gemini-3.5-flash-lite",
  pais: "Venezuela",
  ciudad: "San Cristóbal",
  estado: "Táchira",
  zonaHoraria: "America/Caracas",
  idioma: "es",
  unidadesPermitidas: [
    "kilogramos",
    "piezas",
    "paquetes",
    "unidades",
    "cajas",
    ],
};

if (!process.env.GEMINI_API_KEY) {
  throw new Error(
    "Falta configurar GEMINI_API_KEY en el archivo .env"
  );
}