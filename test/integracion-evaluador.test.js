import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ESTADO_COMPARACION,
  cargarCasosPrueba,
  evaluarResultados,
} from "../src/evaluar.js";

function construirResultadosSinteticos(casos) {
  return Object.fromEntries(
    casos.map((caso) => [
      caso.id,
      {
        promotor_codigo: caso.esperado.promotor_codigo,
        pedidos: structuredClone(caso.esperado.pedidos),
      },
    ])
  );
}

describe("Integración del evaluador con data/cases.json (SPEC.md v3.1)", () => {
  const datos = cargarCasosPrueba();
  const resultadosSinteticos = construirResultadosSinteticos(datos.casos);
  const informe = evaluarResultados(datos, resultadosSinteticos, {
    modo: "integracion_local_sin_gemini",
    fechaEjecucion: "2026-12-23T00:00:00-04:00",
  });

  const totalIncorrectos = Object.values(informe.precision_por_campo).reduce(
    (acc, bucket) => acc + bucket.incorrectos,
    0
  );
  const totalNoEvaluables = Object.values(informe.precision_por_campo).reduce(
    (acc, bucket) => acc + bucket.no_evaluables,
    0
  );
  const totalNoResueltos = Object.values(informe.precision_por_campo).reduce(
    (acc, bucket) => acc + bucket.no_resueltos,
    0
  );

  console.log("RESUMEN DE INTEGRACIÓN DEL EVALUADOR (DATOS SINTÉTICOS):");
  console.log(
    JSON.stringify(
      {
        casos_procesados: informe.detalles_por_caso.length,
        pedidos_esperados: informe.total_pedidos_esperados,
        pedidos_evaluados: informe.total_pedidos_evaluados,
        campos_correctos: informe.precision_global.campos_correctos,
        campos_evaluables: informe.precision_global.campos_evaluables,
        campos_incorrectos: totalIncorrectos,
        campos_no_evaluables: totalNoEvaluables,
        campos_no_resueltos: totalNoResueltos,
        precision_global: informe.precision_global.porcentaje,
        pedidos_completamente_correctos:
          informe.pedidos_completamente_correctos.correctos,
      },
      null,
      2
    )
  );

  it("1. procesa los 15 casos de data/cases.json", () => {
    assert.equal(informe.total_casos, 15);
    assert.equal(informe.detalles_por_caso.length, 15);
  });

  it("2. reconoce y evalúa los 15 pedidos esperados", () => {
    assert.equal(informe.total_pedidos_esperados, 15);
    assert.equal(informe.total_pedidos_evaluados, 15);
    assert.equal(informe.pedidos_completamente_correctos.correctos, 15);
    assert.equal(informe.pedidos_completamente_correctos.porcentaje, 100);
  });

  it("3. mantiene separadas las dos entregas independientes del caso 13", () => {
    const detalle13 = informe.detalles_por_caso.find((d) => d.caso_id === 13);
    assert.ok(detalle13, "Debe existir el detalle del caso 13");
    assert.equal(
      detalle13.cantidad_pedidos.estado,
      ESTADO_COMPARACION.CORRECTO
    );
    assert.equal(detalle13.pedidos.length, 2);
    assert.equal(
      detalle13.pedidos[0].resumen.pedido_completamente_correcto,
      true
    );
    assert.equal(
      detalle13.pedidos[1].resumen.pedido_completamente_correcto,
      true
    );
  });

  it("4. no contabiliza el caso 15 (consulta sin pedido) como pedido", () => {
    const detalle15 = informe.detalles_por_caso.find((d) => d.caso_id === 15);
    assert.ok(detalle15, "Debe existir el detalle del caso 15");
    assert.equal(
      detalle15.cantidad_pedidos.estado,
      ESTADO_COMPARACION.CORRECTO
    );
    assert.equal(detalle15.cantidad_pedidos.esperado, 0);
    assert.equal(detalle15.cantidad_pedidos.obtenido, 0);
    assert.equal(detalle15.pedidos.length, 0);
  });

  it("5. considera coincidencia correcta sku: null esperado y obtenido", () => {
    const skuStats = informe.precision_por_campo.sku;
    assert.ok(skuStats, "Debe existir estadística para el campo sku");
    assert.ok(skuStats.evaluables > 0, "Debe haber ítems con sku evaluable");
    assert.equal(skuStats.incorrectos, 0);
    assert.equal(skuStats.correctos, skuStats.evaluables);
    assert.equal(skuStats.precision, 100);
  });

  it("6. no genera errores inesperados ni comparaciones no_resuelto", () => {
    assert.equal(informe.errores_encontrados.length, 0);
    assert.equal(informe.comparaciones_no_resueltas.length, 0);
    assert.equal(totalIncorrectos, 0);
    assert.equal(totalNoResueltos, 0);
  });
});
