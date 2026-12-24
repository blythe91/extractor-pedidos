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
});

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
  });

  if (!resultado.success) {
    const detalles = resultado.error.issues
      .map((issue) => `${issue.path.join(".") || "config"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Configuración inválida de la API: ${detalles}`);
  }

  return Object.freeze({
    nombre: "extractor-pedidos-api",
    entorno: resultado.data.NODE_ENV,
    host: resultado.data.API_HOST,
    puerto: resultado.data.PORT,
    prefijoRutas: "/api",
    limiteJson: resultado.data.API_JSON_LIMITE,
    dbRuta: resultado.data.DB_PATH,
  });
}
