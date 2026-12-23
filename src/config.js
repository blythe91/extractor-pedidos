export const CONFIG = Object.freeze({
  modelo: "gemini-3.5-flash-lite",
  temperatura: 0,
  pais: "Venezuela",
  ciudad: "San Cristóbal",
  estado: "Táchira",
  zonaHoraria: "America/Caracas",
  idioma: "es",
  locale: "es-VE",
  unidadesPermitidas: Object.freeze([
    "kilogramos",
    "piezas",
    "paquetes",
    "unidades",
    "cajas",
  ]),
  cache: Object.freeze({
    habilitada: true,
    directorio: ".cache",
  }),
  reintentos: Object.freeze({
    maxIntentos: 3,
    esperaBaseMs: 1000,
    factorExponencial: 2,
    jitterMaxMs: 300,
  }),
  db: Object.freeze({
    ruta: "data/green_gold.sqlite",
  }),
});
