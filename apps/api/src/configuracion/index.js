import { z } from "zod";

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
  });
}
