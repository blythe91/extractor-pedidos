
import { extraerPedido } from "../src/extract.js";

async function main() {
  const mensaje = `
    Hola, soy Ana Pérez.
    Quiero 3 cajas de mango y 5 kilos de tomate.
    Necesito que me lo entreguen mañana a las 10 de la mañana
    en mi casa, calle Reforma 123.
    Te pago por transferencia.
  `;

  console.log("MENSAJE ORIGINAL:");
  console.log(mensaje);

  console.log("\nPROCESANDO PEDIDO...\n");

  try {
    const pedido = await extraerPedido(mensaje);

    console.log("PEDIDO EXTRAÍDO:");
    console.log(JSON.stringify(pedido, null, 2));

  } catch (error) {
    console.error("No se pudo procesar el pedido.");
    console.error(error.message);
    process.exitCode = 1;
  }
}

main();
