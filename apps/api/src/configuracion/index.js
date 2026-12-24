import { z } from "zod";
import { CONFIG } from "../../../../src/config.js";

const esquemaConfiguracionApi = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.preprocess(
    (valor) => (valor === undefined || valor === "" ? 3000 : valor),
    z.coerce
      .number({ message: "PORT debe ser un número entero válido." })
      .int("PORT debe ser un número entero.")
      .min(1, "PORT debe estar entre 1 y 65535.")
      .max(65535, "PORT debe estar entre 1 y 65535.")
  ),
  API_HOST: z.preprocess(
    (valor) =>
      typeof valor === "string" && valor.trim() === "" ? undefined : valor,
    z
      .string()
      .trim()
      .min(1, "API_HOST no puede estar vacío.")
      .default("127.0.0.1")
  ),
  API_JSON_LIMITE: z.preprocess(
    (valor) =>
      typeof valor === "string" && valor.trim() === "" ? undefined : valor,
    z
      .string()
      .trim()
      .min(1, "API_JSON_LIMITE no puede estar vacío.")
      .default("100kb")
  ),
  DB_PATH: z.preprocess(
    (valor) =>
      typeof valor === "string" && valor.trim() === "" ? undefined : valor,
    z
      .string()
      .trim()
      .min(1, "DB_PATH no puede estar vacío.")
      .default(CONFIG.db.ruta)
  ),
  API_ORIGENES_PERMITIDOS: z.preprocess(
    (valor) =>
      typeof valor === "string" && valor.trim() === "" ? undefined : valor,
    z.string().trim().optional()
  ),
});

function calcularOrigenesPorDefecto(entorno, host, puerto) {
  if (entorno === "production") {
    return Object.freeze([`https://${host}:${puerto}`, `http://${host}:${puerto}`]);
  }
  return Object.freeze([
    `http://${host}:${puerto}`,
    `http://localhost:${puerto}`,
    `http://127.0.0.1:${puerto}`,
    "http://localhost:5173",
    "http://127.0.0.1:5173",
  ]);
}

/**
 * Carga y valida la configuración centralizada de la API Express.
 */
export function cargarConfiguracionApi(env = process.env) {
  const resultado = esquemaConfiguracionApi.safeParse({
    NODE_ENV: env.NODE_ENV || undefined,
    PORT: env.PORT,
    API_HOST: env.API_HOST,
    API_JSON_LIMITE: env.API_JSON_LIMITE,
    DB_PATH: env.DB_PATH,
    API_ORIGENES_PERMITIDOS: env.API_ORIGENES_PERMITIDOS,
  });

  if (!resultado.success) {
    const detalles = resultado.error.issues
      .map((issue) => `${issue.path.join(".") || "config"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Configuración inválida de la API: ${detalles}`);
  }

  const origenesPermitidos = resultado.data.API_ORIGENES_PERMITIDOS
    ? Object.freeze(
        resultado.data.API_ORIGENES_PERMITIDOS.split(",")
          .map((o) => o.trim())
          .filter(Boolean)
      )
    : calcularOrigenesPorDefecto(
        resultado.data.NODE_ENV,
        resultado.data.API_HOST,
        resultado.data.PORT
      );

  return Object.freeze({
    nombre: "extractor-pedidos-api",
    entorno: resultado.data.NODE_ENV,
    host: resultado.data.API_HOST,
    puerto: resultado.data.PORT,
    prefijoRutas: "/api",
    limiteJson: resultado.data.API_JSON_LIMITE,
    dbRuta: resultado.data.DB_PATH,
    origenesPermitidos,
    duracionSesionSegundos: 8 * 60 * 60,
    rateLimitLogin: Object.freeze({
      maxIntentos: 10,
      ventanaMs: 15 * 60 * 1000,
    }),
  });
}
