
# Especificación del extractor de pedidos — Green Gold

## 1. Objetivo

Convertir mensajes informales de clientes en datos estructurados
para registrar pedidos de Green Gold.

## 2. Datos que debe extraer

Cada pedido debe contener:

- cliente: nombre del cliente, si aparece.
- fecha_entrega: fecha solicitada para recibir el pedido, exclusivamente en formato YYYY-MM-DD (ejemplo: "2026-12-19"). No incluir hora ni zona horaria.
- hora_entrega: hora solicitada, si aparece.
- direccion: dirección de entrega, si corresponde.
- modalidad_entrega: "domicilio", "recoger" o "no_especificado".
- metodo_pago: "efectivo", "transferencia", "tarjeta" o "no_especificado".
- items: lista de productos solicitados.
  - producto: nombre del producto.
  - cantidad: cantidad solicitada.
  - unidad: unidad de medida, si aparece.
  - sku: código del producto, si se conoce.
- notas: instrucciones adicionales del cliente.
- requiere_revision: true o false.
- Las horas deben expresarse exclusivamente en formato HH:mm. No incluir segundos. Ejemplo: 10:00, no 10:00:00.

### Unidades comerciales permitidas

Los productos pueden venderse en:

- kilogramos
- piezas
- paquetes
- unidades
- cajas

## 3. Reglas importantes

1. No inventar información que el cliente no haya proporcionado.
2. Si un dato no aparece, utilizar null o "no_especificado",
   según corresponda.
3. Si la cantidad es ambigua, marcar el pedido para revisión.
4. Si no se identifica claramente un producto, marcar para revisión.
5. No asumir que la fecha mencionada corresponde a la fecha de entrega
   si el contexto no lo confirma.
6. Si hay contradicciones en el mensaje, marcar para revisión.
7. Conservar las instrucciones especiales en notas.

## 4. Ejemplo de entrada

"Hola, soy Ana. Me mandas 3 cajas de mango para mañana
a las 10, a mi casa en la calle Reforma 123.
Te transfiero."

## 5. Ejemplo de salida esperada

{
  "cliente": "Ana",
  "fecha_entrega": "FECHA_CALCULADA",
  "hora_entrega": "10:00",
  "direccion": "calle Reforma 123",
  "modalidad_entrega": "domicilio",
  "metodo_pago": "transferencia",
  "items": [
    {
      "producto": "mango",
      "cantidad": 3,
      "unidad": "cajas",
      "sku": null
    }
  ],
  "notas": null,
  "requiere_revision": false
}

## 6. Reglas sobre cantidades y unidades

Utilizar únicamente las unidades comerciales permitidas definidas en la sección 2.

Reglas:

1. Extraer la cantidad numérica indicada por el cliente.
2. No convertir una unidad en otra.
3. No asumir una unidad si no existe información suficiente.
4. Si la cantidad es ambigua, utilizar null y marcar para revisión.
5. Si el cliente menciona varios productos, crear un elemento
   independiente para cada producto.
6. Si el cliente solicita un producto en diferentes unidades,
   registrarlo como elementos separados.
7. No inventar cantidades ni presentaciones comerciales.
8. Reconocer cajas como una unidad comercial válida.