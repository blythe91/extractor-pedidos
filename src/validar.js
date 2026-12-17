
import { z } from "zod";

// Unidades comerciales permitidas por Green Gold.
const unidadSchema = z.enum([
  "kilogramos",
  "piezas",
  "paquetes",
  "unidades",
  "cajas",
]);

// Esquema de cada producto.
const itemSchema = z.object({
  producto: z.string().trim().min(1, "El producto no puede estar vacío"),

  cantidad: z.number().positive().nullable(),

  unidad: unidadSchema.nullable(),

  sku: z.string().nullable(),
}).strict();

// Esquema completo del pedido.
export const pedidoSchema = z.object({
  cliente: z.string().nullable(),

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

  direccion: z.string().nullable(),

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

  notas: z.string().nullable(),

  requiere_revision: z.boolean(),
}).strict();

// Función pública para validar un pedido.
export function validarPedido(pedido) {
  return pedidoSchema.safeParse(pedido);
}
