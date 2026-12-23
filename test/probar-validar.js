import assert from "node:assert/strict";
import {
  respuestaJsonSchema,
  validarRespuestaGemini,
  validarRespuestaFinal,
} from "../src/validar.js";
import {
  calcularRequiereRevision,
  extraerCodigoPromotor,
} from "../src/extract.js";

const FECHA_REFERENCIA_PRUEBA = "2026-12-19";

const respuestaGeminiValida = {
  promotor_codigo: "PRM-001",
  pedidos: [
    {
      cliente: "Ana Perez",
      fecha_entrega: "2026-12-23",
      hora_entrega: null,
      direccion: null,
      modalidad_entrega: null,
      metodo_pago: null,
      items: [
        {
          producto: "salchicha tradicional",
          sku: "GG-SAL-001",
          cantidad: 3,
          unidad: "cajas",
          notas: null,
        },
      ],
      notas: null,
      ambiguedades: [],
      faltantes: [],
    },
  ],
};

// 1. Respuesta válida de Gemini (sin requiere_revision y con sku).
const resValida = validarRespuestaGemini(respuestaGeminiValida);
assert.equal(resValida.success, true, "La respuesta válida de Gemini debe pasar");

// 2. respuestaJsonSchema no debe incluir requiere_revision, y sí debe incluir sku en items.
const propsPedidoSchema = respuestaJsonSchema.properties?.pedidos?.items?.properties ?? {};
const propsItemSchema = propsPedidoSchema.items?.items?.properties ?? {};
assert.equal(
  "requiere_revision" in propsPedidoSchema,
  false,
  "respuestaJsonSchema no debe incluir requiere_revision"
);
assert.equal(
  "sku" in propsItemSchema,
  true,
  "respuestaJsonSchema debe incluir sku en cada ítem"
);

// 3. Gemini no debe enviar requiere_revision ni propiedades extra.
const resConRequiereRevision = validarRespuestaGemini({
  ...respuestaGeminiValida,
  pedidos: [{ ...respuestaGeminiValida.pedidos[0], requiere_revision: false }],
});
assert.equal(
  resConRequiereRevision.success,
  false,
  "Debe rechazar requiere_revision en la respuesta de Gemini"
);

const resPropiedadExtra = validarRespuestaGemini({
  ...respuestaGeminiValida,
  campo_inventado: "x",
});
assert.equal(resPropiedadExtra.success, false, "Debe rechazar propiedades extra");

// 4. Validación de promotor_codigo (3 o más dígitos), fecha, hora, unidad, cantidad y sku obligatorio.
assert.equal(
  validarRespuestaGemini({ ...respuestaGeminiValida, promotor_codigo: "PRM-12" }).success,
  false,
  "Debe rechazar promotor_codigo con menos de 3 dígitos"
);
assert.equal(
  validarRespuestaGemini({ ...respuestaGeminiValida, promotor_codigo: "PRM-1234" }).success,
  true,
  "Debe aceptar promotor_codigo con 4 o más dígitos"
);
assert.equal(
  validarRespuestaGemini({ promotor_codigo: null, pedidos: [] }).success,
  true,
  "Debe aceptar promotor_codigo null con pedidos vacío"
);
assert.equal(
  validarRespuestaGemini({
    ...respuestaGeminiValida,
    pedidos: [{ ...respuestaGeminiValida.pedidos[0], fecha_entrega: "2026-02-30" }],
  }).success,
  false,
  "Debe rechazar fecha inválida"
);
assert.equal(
  validarRespuestaGemini({
    ...respuestaGeminiValida,
    pedidos: [{ ...respuestaGeminiValida.pedidos[0], hora_entrega: "25:00" }],
  }).success,
  false,
  "Debe rechazar hora inválida"
);
assert.equal(
  validarRespuestaGemini({
    ...respuestaGeminiValida,
    pedidos: [{
      ...respuestaGeminiValida.pedidos[0],
      items: [{ producto: "jamon", sku: null, cantidad: 2, unidad: "litros", notas: null }],
    }],
  }).success,
  false,
  "Debe rechazar unidad no permitida por CONFIG"
);
assert.equal(
  validarRespuestaGemini({
    ...respuestaGeminiValida,
    pedidos: [{
      ...respuestaGeminiValida.pedidos[0],
      items: [{ producto: "jamon", sku: null, cantidad: 0, unidad: "kilogramos", notas: null }],
    }],
  }).success,
  false,
  "Debe rechazar cantidad no positiva"
);
assert.equal(
  validarRespuestaGemini({
    ...respuestaGeminiValida,
    pedidos: [{
      ...respuestaGeminiValida.pedidos[0],
      items: [{ producto: "jamon", cantidad: 2, unidad: "kilogramos", notas: null }],
    }],
  }).success,
  false,
  "Debe rechazar ítem sin propiedad sku"
);
assert.equal(
  validarRespuestaGemini({
    ...respuestaGeminiValida,
    pedidos: [{
      ...respuestaGeminiValida.pedidos[0],
      items: [{ producto: "jamon", sku: null, cantidad: 2, unidad: "kilogramos", notas: null }],
    }],
  }).success,
  true,
  "Debe aceptar ítem con sku: null"
);

// 5. Extracción de promotor y cálculo de requiere_revision en la aplicación.
assert.equal(extraerCodigoPromotor("PRM-002\nHola, pedido para Luis"), "PRM-002");
assert.equal(extraerCodigoPromotor("PRM-1234\nHola, pedido para Luis"), "PRM-1234");
assert.equal(extraerCodigoPromotor("Hola, pedido sin código"), null);

const pedidoBase = respuestaGeminiValida.pedidos[0];

assert.equal(
  calcularRequiereRevision(pedidoBase, {
    fechaReferencia: FECHA_REFERENCIA_PRUEBA,
    promotorCoincide: true,
  }),
  false,
  "Pedido completo con plazo suficiente y SKU identificado no requiere revisión"
);
assert.equal(
  calcularRequiereRevision(
    {
      ...pedidoBase,
      items: [{ ...pedidoBase.items[0], sku: null }],
    },
    { fechaReferencia: FECHA_REFERENCIA_PRUEBA, promotorCoincide: true }
  ),
  true,
  "Pedido con sku: null debe requerir revisión"
);
assert.equal(
  calcularRequiereRevision(
    { ...pedidoBase, fecha_entrega: "2026-12-22" },
    { fechaReferencia: FECHA_REFERENCIA_PRUEBA, promotorCoincide: true }
  ),
  true,
  "Pedido con menos de 3 días hábiles debe requerir revisión"
);
assert.equal(
  calcularRequiereRevision(
    { ...pedidoBase, items: [] },
    { fechaReferencia: FECHA_REFERENCIA_PRUEBA, promotorCoincide: true }
  ),
  true,
  "Pedido sin ítems debe requerir revisión"
);
assert.equal(
  calcularRequiereRevision(pedidoBase, {
    fechaReferencia: FECHA_REFERENCIA_PRUEBA,
    promotorCoincide: false,
  }),
  true,
  "Pedido con promotor no coincidente debe requerir revisión"
);

// 6. Contrato final de la aplicación (incluye requiere_revision por pedido).
const resFinal = validarRespuestaFinal({
  promotor_codigo: resValida.data.promotor_codigo,
  pedidos: resValida.data.pedidos.map((pedido) => ({
    ...pedido,
    requiere_revision: false,
  })),
});
assert.equal(resFinal.success, true, "El JSON final válido debe pasar");

console.log("TODAS LAS VALIDACIONES V1.1 (SPEC.md v3.1) PASARON");
console.log(JSON.stringify(resFinal.data, null, 2));
