import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ESTADO_COMPARACION,
  cargarCasosPrueba,
  compararCampoOpcional,
  compararCantidad,
  compararCliente,
  compararFecha,
  compararListaSituaciones,
  compararProducto,
  compararSku,
  compararUnidad,
  evaluarCaso,
  evaluarResultados,
} from "../src/evaluar.js";

describe("Evaluador de precisión — Green Gold (S3)", () => {
  it("1. normaliza nombres de cliente con tildes", () => {
    const res = compararCliente("María Rodríguez", "Maria Rodriguez");
    assert.equal(res.estado, ESTADO_COMPARACION.CORRECTO);
  });

  it("2. normaliza mayúsculas y espacios repetidos en cliente", () => {
    const res = compararCliente("Ana Perez", "  ANA   perez  ");
    assert.equal(res.estado, ESTADO_COMPARACION.CORRECTO);
  });

  it("3. rechaza nombres abreviados no equivalentes", () => {
    const res = compararCliente("Ana Perez", "Ana");
    assert.equal(res.estado, ESTADO_COMPARACION.INCORRECTO);
  });

  it("4. normaliza productos sin aceptar equivalencias comerciales", () => {
    assert.equal(
      compararProducto("Jamón Cocido", "  jamon   cocido ").estado,
      ESTADO_COMPARACION.CORRECTO
    );
    assert.equal(
      compararProducto("jamon cocido", "jamon ahumado").estado,
      ESTADO_COMPARACION.INCORRECTO
    );
  });

  it("5. compara fechas equivalentes en distintos formatos", () => {
    assert.equal(
      compararFecha("2026-12-23", "23/12/2026", "2026-12-19").estado,
      ESTADO_COMPARACION.CORRECTO
    );
    assert.equal(
      compararFecha("2026-12-20", "mañana", "2026-12-19").estado,
      ESTADO_COMPARACION.CORRECTO
    );
  });

  it("6. rechaza fechas con un día de diferencia", () => {
    assert.equal(
      compararFecha("2026-12-23", "2026-12-24", "2026-12-19").estado,
      ESTADO_COMPARACION.INCORRECTO
    );
  });

  it("7. acepta cantidades dentro del 5% de tolerancia", () => {
    assert.equal(compararCantidad(5, 5).estado, ESTADO_COMPARACION.CORRECTO);
    assert.equal(compararCantidad(5, 5.2).estado, ESTADO_COMPARACION.CORRECTO);
    assert.equal(compararCantidad(10, 10.4).estado, ESTADO_COMPARACION.CORRECTO);
  });

  it("8. rechaza cantidades fuera del 5% o numéricas cuando se esperaba null", () => {
    assert.equal(compararCantidad(5, 5.26).estado, ESTADO_COMPARACION.INCORRECTO);
    assert.equal(compararCantidad(10, 10.6).estado, ESTADO_COMPARACION.INCORRECTO);
    assert.equal(compararCantidad(null, 5).estado, ESTADO_COMPARACION.INCORRECTO);
  });

  it("9. rechaza unidades comerciales diferentes", () => {
    assert.equal(
      compararUnidad("cajas", "paquetes").estado,
      ESTADO_COMPARACION.INCORRECTO
    );
    assert.equal(
      compararUnidad("kilogramos", "  KILOGRAMOS ").estado,
      ESTADO_COMPARACION.CORRECTO
    );
  });

  it("10. acepta SKU null frente a null", () => {
    assert.equal(
      compararSku(null, null, true).estado,
      ESTADO_COMPARACION.CORRECTO
    );
  });

  it("11. rechaza SKU inventado cuando se esperaba null", () => {
    assert.equal(
      compararSku(null, "GG-001", true).estado,
      ESTADO_COMPARACION.INCORRECTO
    );
    assert.equal(
      compararSku(null, null, false).estado,
      ESTADO_COMPARACION.INCORRECTO
    );
  });

  it("12. rechaza SKU diferente del esperado", () => {
    assert.equal(
      compararSku("GG-001", "GG-002", true).estado,
      ESTADO_COMPARACION.INCORRECTO
    );
    assert.equal(
      compararSku("GG-001", "GG-001", true).estado,
      ESTADO_COMPARACION.CORRECTO
    );
  });

  it("13. evalúa campos opcionales esperados null", () => {
    assert.equal(
      compararCampoOpcional(null, null).estado,
      ESTADO_COMPARACION.CORRECTO
    );
    assert.equal(
      compararCampoOpcional(null, "domicilio").estado,
      ESTADO_COMPARACION.INCORRECTO
    );
  });

  it("14. detecta ambigüedades semánticamente y marca no_resuelto si no es seguro", () => {
    const res = compararListaSituaciones(
      ["No se especifica la unidad de medida de la mortadela."],
      ["Falta la unidad comercial del producto mortadela."]
    );
    assert.equal(res.estado, ESTADO_COMPARACION.CORRECTO);

    const noResuelto = compararListaSituaciones(
      ["Observación comercial especial del cliente."],
      ["Comentario adicional del promotor."]
    );
    assert.equal(noResuelto.estado, ESTADO_COMPARACION.NO_RESUELTO);
  });

  it("15. detecta faltantes semánticamente", () => {
    const res = compararListaSituaciones(
      ["Fecha de entrega.", "Nombre del cliente."],
      ["Falta indicar el nombre del cliente", "No se indicó fecha de entrega"]
    );
    assert.equal(res.estado, ESTADO_COMPARACION.CORRECTO);
  });

  it("16. compara correctamente dos pedidos independientes (caso 13)", () => {
    const datos = cargarCasosPrueba();
    const caso13 = datos.casos.find((c) => c.id === 13);
    const simulado = structuredClone(caso13.esperado);

    const informe = evaluarResultados(
      { ...datos, casos: [caso13] },
      { 13: simulado },
      { modo: "prueba_local" }
    );

    assert.equal(informe.pedidos_completamente_correctos.correctos, 2);
    assert.equal(informe.pedidos_completamente_correctos.total_evaluados, 2);
    assert.equal(informe.pedidos_completamente_correctos.porcentaje, 100);
    assert.equal(informe.precision_global.porcentaje, 100);
  });

  it("17. rechaza dos pedidos agrupados en uno solo (caso 13)", () => {
    const datos = cargarCasosPrueba();
    const caso13 = datos.casos.find((c) => c.id === 13);
    const agrupado = {
      promotor_codigo: "PRM-003",
      pedidos: [
        {
          ...caso13.esperado.pedidos[0],
          items: [
            ...caso13.esperado.pedidos[0].items,
            ...caso13.esperado.pedidos[1].items,
          ],
        },
      ],
    };

    const evalCaso = evaluarCaso(caso13, agrupado, {
      fechaReferencia: datos.fecha_referencia,
    });
    assert.equal(evalCaso.cantidad_pedidos.estado, ESTADO_COMPARACION.INCORRECTO);

    const informe = evaluarResultados(
      { ...datos, casos: [caso13] },
      { 13: agrupado },
      { modo: "prueba_local" }
    );
    assert.equal(informe.pedidos_completamente_correctos.correctos, 0);
  });

  it("18. calcula correctamente la precisión global excluyendo no aplicables", () => {
    const datos = cargarCasosPrueba();
    const caso1 = datos.casos.find((c) => c.id === 1);
    const conErrorCliente = structuredClone(caso1.esperado);
    conErrorCliente.pedidos[0].cliente = "Otro Cliente";

    const informe = evaluarResultados(
      { ...datos, casos: [caso1] },
      { 1: conErrorCliente },
      { modo: "prueba_local" }
    );

    assert.equal(
      informe.precision_global.porcentaje,
      Number(
        (
          (informe.precision_global.campos_correctos /
            informe.precision_global.campos_evaluables) *
          100
        ).toFixed(2)
      )
    );
    assert.ok(informe.precision_global.porcentaje < 100);
  });

  it("19. calcula correctamente pedidos completamente correctos", () => {
    const datos = cargarCasosPrueba();
    const caso1 = datos.casos.find((c) => c.id === 1);
    const caso2 = datos.casos.find((c) => c.id === 2);

    const res1 = structuredClone(caso1.esperado);
    const res2 = structuredClone(caso2.esperado);
    res2.pedidos[0].items[0].unidad = "cajas"; // Error intencional

    const informe = evaluarResultados(
      { ...datos, casos: [caso1, caso2] },
      { 1: res1, 2: res2 },
      { modo: "prueba_local" }
    );

    assert.equal(informe.pedidos_completamente_correctos.correctos, 1);
    assert.equal(informe.pedidos_completamente_correctos.total_evaluados, 2);
    assert.equal(informe.pedidos_completamente_correctos.porcentaje, 50);
  });

  it("20. maneja ausencia de campos evaluables sin mostrar 100% artificial", () => {
    const informe = evaluarResultados(
      { fecha_referencia: "2026-12-19", casos: [] },
      {},
      { modo: "sin_ejecucion_real" }
    );

    assert.equal(informe.precision_global.campos_evaluables, 0);
    assert.equal(informe.precision_global.porcentaje, null);
    assert.ok(informe.precision_global.nota.includes("no puede calcularse"));
  });

  it("21. evalúa los 15 casos completos de data/cases.json con sus propios valores esperados", () => {
    const datos = cargarCasosPrueba();
    const simulados = Object.fromEntries(
      datos.casos.map((c) => [c.id, structuredClone(c.esperado)])
    );

    const informe = evaluarResultados(datos, simulados, {
      modo: "prueba_local",
    });

    assert.equal(informe.total_casos, 15);
    assert.equal(informe.total_pedidos_esperados, 15);
    assert.equal(informe.total_pedidos_evaluados, 15);
    assert.equal(informe.pedidos_completamente_correctos.correctos, 15);
    assert.equal(informe.precision_global.porcentaje, 100);
    assert.equal(informe.comparaciones_no_resueltas.length, 0);
  });

  it("22. igual cantidad de pedidos y contenido correcto (caso 13)", () => {
    const datos = cargarCasosPrueba();
    const caso13 = datos.casos.find((c) => c.id === 13);
    const simulado = structuredClone(caso13.esperado);

    const evalCaso = evaluarCaso(caso13, simulado, {
      fechaReferencia: datos.fecha_referencia,
    });
    assert.equal(evalCaso.cantidad_pedidos.estado, ESTADO_COMPARACION.CORRECTO);
    assert.equal(evalCaso.pedidos.length, 2);
    assert.equal(evalCaso.pedidos[0].resumen.pedido_completamente_correcto, true);
    assert.equal(evalCaso.pedidos[1].resumen.pedido_completamente_correcto, true);
  });

  it("23. detecta un pedido esperado que falta", () => {
    const datos = cargarCasosPrueba();
    const caso13 = datos.casos.find((c) => c.id === 13);
    const incompleto = {
      promotor_codigo: caso13.esperado.promotor_codigo,
      pedidos: [structuredClone(caso13.esperado.pedidos[0])],
    };

    const evalCaso = evaluarCaso(caso13, incompleto, {
      fechaReferencia: datos.fecha_referencia,
    });
    assert.equal(evalCaso.cantidad_pedidos.estado, ESTADO_COMPARACION.INCORRECTO);
    assert.equal(evalCaso.cantidad_pedidos.esperado, 2);
    assert.equal(evalCaso.cantidad_pedidos.obtenido, 1);
    assert.equal(evalCaso.pedidos.length, 2);
    assert.equal(evalCaso.pedidos[1].resumen.pedido_completamente_correcto, false);

    const informe = evaluarResultados(
      { ...datos, casos: [caso13] },
      { 13: incompleto },
      { modo: "prueba_local" }
    );
    assert.equal(informe.pedidos_completamente_correctos.correctos, 0);
    assert.ok(informe.precision_global.porcentaje < 100);
  });

  it("24. detecta e informa un pedido adicional no esperado", () => {
    const datos = cargarCasosPrueba();
    const caso1 = datos.casos.find((c) => c.id === 1);
    const conAdicional = structuredClone(caso1.esperado);
    conAdicional.pedidos.push(structuredClone(caso1.esperado.pedidos[0]));

    const evalCaso = evaluarCaso(caso1, conAdicional, {
      fechaReferencia: datos.fecha_referencia,
    });
    assert.equal(evalCaso.cantidad_pedidos.estado, ESTADO_COMPARACION.INCORRECTO);
    assert.equal(evalCaso.cantidad_pedidos.esperado, 1);
    assert.equal(evalCaso.cantidad_pedidos.obtenido, 2);
    assert.equal(evalCaso.pedidos.length, 2);
    assert.equal(evalCaso.pedidos[1].adicional_no_esperado, true);
    assert.equal(evalCaso.pedidos[1].resumen.pedido_completamente_correcto, false);

    const informe = evaluarResultados(
      { ...datos, casos: [caso1] },
      { 1: conAdicional },
      { modo: "prueba_local" }
    );
    assert.equal(informe.total_pedidos_evaluados, 2);
    assert.equal(informe.pedidos_completamente_correctos.correctos, 0);
    assert.ok(informe.precision_global.porcentaje < 100);
    assert.ok(
      informe.errores_encontrados.some((e) =>
        String(e.detalle).includes("pedido adicional no esperado")
      )
    );
  });

  it("25. detecta e informa varios pedidos adicionales no esperados", () => {
    const datos = cargarCasosPrueba();
    const caso1 = datos.casos.find((c) => c.id === 1);
    const conVariosAdicionales = structuredClone(caso1.esperado);
    conVariosAdicionales.pedidos.push(
      structuredClone(caso1.esperado.pedidos[0]),
      structuredClone(caso1.esperado.pedidos[0])
    );

    const evalCaso = evaluarCaso(caso1, conVariosAdicionales, {
      fechaReferencia: datos.fecha_referencia,
    });
    assert.equal(evalCaso.cantidad_pedidos.estado, ESTADO_COMPARACION.INCORRECTO);
    assert.equal(evalCaso.pedidos.length, 3);
    assert.equal(evalCaso.pedidos[1].adicional_no_esperado, true);
    assert.equal(evalCaso.pedidos[2].adicional_no_esperado, true);

    const informe = evaluarResultados(
      { ...datos, casos: [caso1] },
      { 1: conVariosAdicionales },
      { modo: "prueba_local" }
    );
    assert.equal(informe.total_pedidos_evaluados, 3);
    assert.equal(informe.pedidos_completamente_correctos.correctos, 0);
    assert.ok(informe.precision_global.porcentaje < 100);
  });

  it("26. cantidad correcta de pedidos pero con contenido incorrecto", () => {
    const datos = cargarCasosPrueba();
    const caso13 = datos.casos.find((c) => c.id === 13);
    const contenidoIncorrecto = structuredClone(caso13.esperado);
    contenidoIncorrecto.pedidos[1].items[0].cantidad = 99;

    const evalCaso = evaluarCaso(caso13, contenidoIncorrecto, {
      fechaReferencia: datos.fecha_referencia,
    });
    assert.equal(evalCaso.cantidad_pedidos.estado, ESTADO_COMPARACION.CORRECTO);
    assert.equal(evalCaso.pedidos[0].resumen.pedido_completamente_correcto, true);
    assert.equal(evalCaso.pedidos[1].resumen.pedido_completamente_correcto, false);

    const informe = evaluarResultados(
      { ...datos, casos: [caso13] },
      { 13: contenidoIncorrecto },
      { modo: "prueba_local" }
    );
    assert.equal(informe.pedidos_completamente_correctos.correctos, 1);
    assert.equal(informe.pedidos_completamente_correctos.total_evaluados, 2);
    assert.equal(informe.pedidos_completamente_correctos.porcentaje, 50);
  });
});
