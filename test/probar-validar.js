
import assert from "node:assert/strict";
import {
  pedidoJsonSchema,
  validarPedido,
  validarPedidoFinal,
} from "../src/validar.js";
import {
  calcularRequiereRevision,
  extraerCodigoPromotor,
} from "../src/extract.js";

const respuestaGeminiValida = {
  promotor_codigo: "PRM-001",
  cliente: "Ana Perez",
  fecha_entrega: "2026-12-20",
  hora_entrega: null,
  direccion: null,
  modalidad_entrega: "no_especificado",
  metodo_pago: "no_especificado",
  items: [
    {
      producto: "salchicha tradicional",
      cantidad: 3,
      unidad: "cajas",
      sku: null,
    },
  ],
  notas: null,
  ambiguedades: [],
  faltantes: [],
};

// 1. Respuesta válida de Gemini (sin requiere_revision).
const resValida = validarPedido(respuestaGeminiValida);
assert.equal(resValida.success, true, "La respuesta válida de Gemini debe pasar");

// 2. pedidoJsonSchema no debe incluir requiere_revision.
assert.equal(
  "requiere_revision" in (pedidoJsonSchema.properties ?? {}),
  false,
  "pedidoJsonSchema no debe incluir requiere_revision"
);

// 3. Gemini no debe enviar requiere_revision ni propiedades extra.
const resConRequiereRevision = validarPedido({
  ...respuestaGeminiValida,
  requiere_revision: false,
});
assert.equal(
  resConRequiereRevision.success,
  false,
  "Debe rechazar requiere_revision en la respuesta de Gemini"
);

const resPropiedadExtra = validarPedido({
  ...respuestaGeminiValida,
  campo_inventado: "x",
});
assert.equal(resPropiedadExtra.success, false, "Debe rechazar propiedades extra");

// 4. Validación de promotor_codigo, fecha, hora, unidad y cantidad.
assert.equal(
  validarPedido({ ...respuestaGeminiValida, promotor_codigo: "PRM-1" }).success,
  false,
  "Debe rechazar promotor_codigo con formato inválido"
);
assert.equal(
  validarPedido({ ...respuestaGeminiValida, promotor_codigo: null }).success,
  true,
  "Debe aceptar promotor_codigo null"
);
assert.equal(
  validarPedido({ ...respuestaGeminiValida, fecha_entrega: "2026-02-30" }).success,
  false,
  "Debe rechazar fecha inválida"
);
assert.equal(
  validarPedido({ ...respuestaGeminiValida, hora_entrega: "25:00" }).success,
  false,
  "Debe rechazar hora inválida"
);
assert.equal(
  validarPedido({
    ...respuestaGeminiValida,
    items: [{ producto: "jamon", cantidad: 2, unidad: "litros", sku: null }],
  }).success,
  false,
  "Debe rechazar unidad no permitida por CONFIG"
);
assert.equal(
  validarPedido({
    ...respuestaGeminiValida,
    items: [{ producto: "jamon", cantidad: 0, unidad: "kilogramos", sku: null }],
  }).success,
  false,
  "Debe rechazar cantidad no positiva"
);

// 5. Extracción de promotor y cálculo de requiere_revision en la aplicación.
assert.equal(extraerCodigoPromotor("PRM-002\nHola, pedido para Luis"), "PRM-002");
assert.equal(extraerCodigoPromotor("Hola, pedido sin código"), null);

assert.equal(
  calcularRequiereRevision(respuestaGeminiValida, {
    promotorEsperado: "PRM-001",
    promotorCoincide: true,
  }),
  false
);
assert.equal(
  calcularRequiereRevision(
    { ...respuestaGeminiValida, items: [] },
    { promotorEsperado: "PRM-001", promotorCoincide: true }
  ),
  true
);
assert.equal(
  calcularRequiereRevision(respuestaGeminiValida, {
    promotorEsperado: "PRM-001",
    promotorCoincide: false,
  }),
  true
);

// 6. Contrato final de la aplicación (incluye requiere_revision).
const resFinal = validarPedidoFinal({
  ...resValida.data,
  requiere_revision: false,
});
assert.equal(resFinal.success, true, "El JSON final válido debe pasar");

console.log("TODAS LAS VALIDACIONES S2 PASARON");
console.log(JSON.stringify(resFinal.data, null, 2));
