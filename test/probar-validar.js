
import { validarPedido } from "../src/validar.js";

const pedidoCorrecto = {
  cliente: "Ana Pérez",
  fecha_entrega: "2026-12-18",
  hora_entrega: "10:00",
  direccion: "calle Reforma 123",
  modalidad_entrega: "domicilio",
  metodo_pago: "transferencia",
  items: [
    {
      producto: "mango",
      cantidad: 3,
      unidad: "cajas",
      sku: null,
    },
    {
      producto: "tomate",
      cantidad: 5,
      unidad: "kilogramos",
      sku: null,
    },
  ],
  notas: null,
  requiere_revision: false,
};

const resultado = validarPedido(pedidoCorrecto);

if (resultado.success) {
  console.log("PEDIDO VÁLIDO");
  console.log(JSON.stringify(resultado.data, null, 2));
} else {
  console.log("PEDIDO INVÁLIDO");
  console.log(resultado.error.issues);
}
