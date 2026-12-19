
import assert from "node:assert/strict";
import { extraerPedido } from "../src/extract.js";

async function main() {
  const mensaje = `PRM-001
Buenos dias, tengo un pedido de Ana Perez, necesita 3 cajas de salchicha tradicional para mañana por favor.`;

  console.log("MENSAJE ORIGINAL:");
  console.log(mensaje);

  console.log("\nPROCESANDO PEDIDO...\n");

  try {
    const pedido = await extraerPedido(mensaje);

    console.log("PEDIDO EXTRAÍDO:");
    console.log(JSON.stringify(pedido, null, 2));

    assert.equal(
      pedido.promotor_codigo,
      "PRM-001",
      "Campo inválido 'promotor_codigo': se esperaba 'PRM-001'."
    );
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
      item.producto.toLowerCase(),
      "salchicha tradicional",
      "Campo inválido 'items[0].producto': se esperaba 'salchicha tradicional'."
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

    const datosCompletosSinIncidencias =
      pedido.promotor_codigo === "PRM-001" &&
      Boolean(pedido.cliente) &&
      pedido.items.length > 0 &&
      pedido.items.every(
        (prod) => prod.cantidad !== null && prod.unidad !== null
      ) &&
      pedido.ambiguedades.length === 0 &&
      pedido.faltantes.length === 0;

    if (datosCompletosSinIncidencias) {
      assert.equal(
        pedido.requiere_revision,
        false,
        "Campo inválido 'requiere_revision': debe ser false cuando todos los datos necesarios están identificados y no hay ambigüedades ni faltantes."
      );
    } else {
      assert.equal(
        pedido.requiere_revision,
        true,
        "Campo inválido 'requiere_revision': debe ser true cuando existen ambigüedades, faltantes o datos sin determinar."
      );
    }

    console.log("\nCOMPROBACIONES S2 EXITOSAS");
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
