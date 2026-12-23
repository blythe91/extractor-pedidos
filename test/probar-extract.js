import assert from "node:assert/strict";
import { extraerPedido } from "../src/extract.js";

async function main() {
  const mensaje = `PRM-001
Buenos dias, tengo un pedido de Ana Perez, necesita 3 cajas de salchicha tradicional para el 23 de diciembre por favor.`;

  console.log("MENSAJE ORIGINAL:");
  console.log(mensaje);

  console.log("\nPROCESANDO PEDIDO...\n");

  try {
    const resultado = await extraerPedido(mensaje, {
      fechaReferencia: "2026-12-19",
    });

    console.log("RESULTADO EXTRAÍDO:");
    console.log(JSON.stringify(resultado, null, 2));

    assert.equal(
      resultado.promotor_codigo,
      "PRM-001",
      "Campo inválido 'promotor_codigo': se esperaba 'PRM-001'."
    );
    assert.ok(
      Array.isArray(resultado.pedidos) && resultado.pedidos.length === 1,
      "Campo inválido 'pedidos': se esperaba exactamente 1 pedido."
    );

    const [pedido] = resultado.pedidos;

    assert.equal(
      pedido.cliente,
      "Ana Perez",
      "Campo inválido 'cliente': se esperaba 'Ana Perez'."
    );
    assert.ok(
      Array.isArray(pedido.items) && pedido.items.length === 1,
      "Campo inválido 'items': se esperaba exactamente 1 producto identificado."
    );

    const [item] = pedido.items;
    assert.equal(
      item.producto?.toLowerCase(),
      "salchicha tradicional",
      "Campo inválido 'items[0].producto': se esperaba 'salchicha tradicional'."
    );
    assert.ok(
      Object.hasOwn(item, "sku"),
      "Campo faltante 'items[0].sku': la propiedad sku es obligatoria."
    );
    assert.equal(
      item.cantidad,
      3,
      "Campo inválido 'items[0].cantidad': se esperaba 3."
    );
    assert.equal(
      item.unidad,
      "cajas",
      "Campo inválido 'items[0].unidad': se esperaba 'cajas'."
    );
    assert.equal(
      Array.isArray(pedido.ambiguedades),
      true,
      "Campo inválido 'ambiguedades': debe ser un arreglo."
    );
    assert.equal(
      Array.isArray(pedido.faltantes),
      true,
      "Campo inválido 'faltantes': debe ser un arreglo."
    );
    assert.equal(
      typeof pedido.requiere_revision,
      "boolean",
      "Campo inválido 'requiere_revision': debe ser booleano."
    );

    console.log("\nCOMPROBACIONES V1.1 EXITOSAS");
  } catch (error) {
    console.error("No se pudo procesar o validar el pedido.");
    console.error("Mensaje:", error.message);

    if (error.code) {
      console.error("Código:", error.code);
    }

    if (error.issues) {
      console.error("Detalles de validación:", JSON.stringify(error.issues, null, 2));
    }

    process.exitCode = 1;
  }
}

main();
