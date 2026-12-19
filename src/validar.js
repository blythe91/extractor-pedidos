import { z } from "zod";
import { CONFIG } from "./config.js";

// Unidades comerciales permitidas por Green Gold (fuente única: CONFIG).
const unidadSchema = z.enum(CONFIG.unidadesPermitidas);

// Código de promotor con formato obligatorio PRM-001, PRM-002, etc.
export const promotorCodigoSchema = z
  .string()
  .trim()
  .regex(/^PRM-\d{3}$/, "El código del promotor debe tener formato PRM-000")
  .nullable();

// Campos de texto opcionales: si vienen presentes, no pueden estar vacíos.
const textoOpcionalSchema = z
  .string()
  .trim()
  .min(1, "El campo no puede estar vacío; utiliza null si no existe dato.")
  .nullable();

// Elementos de listas de ambigüedades y faltantes.
const textoListaSchema = z
  .string()
  .trim()
  .min(1, "Los elementos de la lista no pueden estar vacíos.");

// Esquema de cada producto.
const itemSchema = z.object({
  producto: z.string().trim().min(1, "El producto no puede estar vacío"),

  cantidad: z.number().positive().nullable(),

  unidad: unidadSchema.nullable(),

  sku: textoOpcionalSchema,
}).strict();

// Esquema de respuesta esperada de Gemini (sin requiere_revision).
export const pedidoSchema = z.object({
  promotor_codigo: promotorCodigoSchema,

  cliente: textoOpcionalSchema,

  fecha_entrega: z.string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha debe tener formato YYYY-MM-DD")
    .refine((fecha) => {
      const date = new Date(`${fecha}T00:00:00.000Z`);
      return !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === fecha;
    }, "La fecha no es válida")
    .nullable(),

  hora_entrega: z.string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "La hora debe tener formato HH:mm")
    .nullable(),

  direccion: textoOpcionalSchema,

  modalidad_entrega: z.enum([
    "domicilio",
    "recoger",
    "no_especificado",
  ]),

  metodo_pago: z.enum([
    "efectivo",
    "transferencia",
    "tarjeta",
    "no_especificado",
  ]),

  items: z.array(itemSchema),

  notas: textoOpcionalSchema,

  ambiguedades: z.array(textoListaSchema),

  faltantes: z.array(textoListaSchema),
}).strict();

// Esquema del JSON final devuelto por la aplicación (incluye requiere_revision).
export const pedidoFinalSchema = pedidoSchema.extend({
  requiere_revision: z.boolean(),
}).strict();

// Propiedades de JSON Schema admitidas por responseJsonSchema en @google/genai.
const CLAVES_JSON_SCHEMA_SOPORTADAS = new Set([
  "$id",
  "$defs",
  "$ref",
  "$anchor",
  "type",
  "format",
  "title",
  "description",
  "enum",
  "items",
  "prefixItems",
  "minItems",
  "maxItems",
  "minimum",
  "maximum",
  "anyOf",
  "oneOf",
  "properties",
  "additionalProperties",
  "required",
]);

function limpiarJsonSchemaParaGemini(nodo) {
  if (Array.isArray(nodo)) {
    return nodo.map(limpiarJsonSchemaParaGemini);
  }

  if (!nodo || typeof nodo !== "object") {
    return nodo;
  }

  const limpio = {};

  for (const [clave, valor] of Object.entries(nodo)) {
    if (!CLAVES_JSON_SCHEMA_SOPORTADAS.has(clave)) {
      continue;
    }

    if (clave === "properties" && valor && typeof valor === "object") {
      limpio.properties = Object.fromEntries(
        Object.entries(valor).map(([prop, sub]) => [
          prop,
          limpiarJsonSchemaParaGemini(sub),
        ])
      );
      continue;
    }

    if (clave === "$defs" && valor && typeof valor === "object") {
      limpio.$defs = Object.fromEntries(
        Object.entries(valor).map(([def, sub]) => [
          def,
          limpiarJsonSchemaParaGemini(sub),
        ])
      );
      continue;
    }

    limpio[clave] = limpiarJsonSchemaParaGemini(valor);
  }

  return limpio;
}

export const pedidoJsonSchema = limpiarJsonSchemaParaGemini(
  z.toJSONSchema(pedidoSchema)
);

// Función pública para validar la respuesta de Gemini.
export function validarPedido(pedido) {
  return pedidoSchema.safeParse(pedido);
}

// Función pública para validar el pedido final de la aplicación.
export function validarPedidoFinal(pedido) {
  return pedidoFinalSchema.safeParse(pedido);
}
