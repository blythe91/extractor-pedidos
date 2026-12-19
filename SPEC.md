# Especificación técnica del extractor de pedidos — Green Gold

**Versión:** 2.0  
**Proyecto:** Green Gold - Sistema Inteligente de Gestión de Pedidos  
**Documento relacionado:** `CONTEXT.md` v2.0  
**Estado:** Propuesta para revisión y aprobación

---

## 1. Objetivo

Adaptar el extractor de pedidos existente para interpretar mensajes informales enviados por promotores de venta en nombre de sus respectivos clientes.

El extractor utilizará Google Gemini para interpretar el mensaje y producir información estructurada en JSON. La salida será validada mediante Zod antes de que el sistema la utilice.

El objetivo es facilitar la recepción y estructuración de pedidos, sin sustituir la revisión ni la aprobación humana.

## 2. Alcance

### 2.1 Funcionalidades incluidas

- Recibir mensajes informales de promotores.
- Identificar al cliente mencionado en la solicitud.
- Interpretar productos y cantidades solicitadas.
- Extraer información de entrega y condiciones comerciales cuando aparezca.
- Identificar ambigüedades, contradicciones y datos faltantes.
- Generar una respuesta estructurada en JSON.
- Validar la respuesta mediante Zod.
- Marcar los pedidos que requieren revisión humana.

### 2.2 Funcionalidades excluidas

El extractor no será responsable de:

- Consultar o confirmar inventario.
- Reservar mercancía.
- Aprobar o rechazar pedidos.
- Registrar cantidades preparadas.
- Confirmar cantidades despachadas.
- Registrar entregas.
- Confirmar pagos.
- Modificar estados operativos.

Estas funcionalidades corresponden a otras etapas del sistema descritas en `CONTEXT.md`.

## 3. Origen del pedido e identificación de personas

Los pedidos son enviados por promotores de venta en nombre de sus clientes.

El sistema debe distinguir:

- **Promotor:** persona que envía la solicitud.
- **Cliente:** comprador o destinatario del pedido.

La identificación del promotor debe respetar el mecanismo definido previamente para el proyecto.

**Regla importante:** Gemini no debe inventar ni deducir la identidad del promotor. Esa identificación debe proceder del mecanismo de identificación del sistema.

El cliente debe extraerse del mensaje cuando aparezca. Si no puede identificarse, debe registrarse como dato faltante.

## 4. Contrato de salida del extractor

El extractor debe producir un objeto JSON con la siguiente estructura:

```json
{
  "cliente": "string o null",
  "fecha_entrega": "YYYY-MM-DD o null",
  "hora_entrega": "HH:mm o null",
  "direccion": "string o null",
  "modalidad_entrega": "domicilio | recoger | no_especificado",
  "metodo_pago": "efectivo | transferencia | tarjeta | no_especificado",
  "items": [
    {
      "producto": "string",
      "cantidad": "number o null",
      "unidad": "string o null",
      "sku": "string o null"
    }
  ],
  "notas": "string o null",
  "ambiguedades": [],
  "faltantes": []
}
```

### 4.1 Descripción de los campos

| Campo | Descripción |
|---|---|
| `cliente` | Nombre del cliente, si aparece en el mensaje. |
| `fecha_entrega` | Fecha solicitada para la entrega. |
| `hora_entrega` | Hora solicitada, si aparece. |
| `direccion` | Dirección de entrega, cuando corresponda. |
| `modalidad_entrega` | Domicilio, recoger o no especificado. |
| `metodo_pago` | Método de pago mencionado o no especificado. |
| `items` | Productos solicitados. |
| `producto` | Nombre del producto. |
| `cantidad` | Cantidad numérica solicitada. |
| `unidad` | Unidad comercial, si puede identificarse. |
| `sku` | Código del producto, únicamente si se conoce. |
| `notas` | Instrucciones adicionales relevantes. |
| `ambiguedades` | Información que admite más de una interpretación. |
| `faltantes` | Información necesaria que no aparece o no puede determinarse. |

La identidad del promotor no forma parte de este JSON generado por Gemini.

### 4.2 Campos complementarios

Los campos de entrega, pago, SKU y notas se conservan de la especificación anterior para no perder información comercial útil.

No obstante, su extracción depende exclusivamente de lo que indique el mensaje. No deben completarse mediante suposiciones.

## 5. Reglas de extracción

1. No inventar productos, cantidades, fechas, nombres ni condiciones.
2. Distinguir al promotor del cliente.
3. No asumir que quien envía el mensaje es el cliente.
4. Si un dato no aparece, utilizar `null` o `no_especificado`, según el tipo de campo.
5. Si la cantidad es ambigua, utilizar `null` y registrar la ambigüedad.
6. Si no se identifica claramente un producto, señalarlo para revisión.
7. Si existen contradicciones, registrarlas en `ambiguedades`.
8. No asumir que una fecha mencionada corresponde a la fecha de entrega si el contexto no lo confirma.
9. Conservar instrucciones especiales en `notas`.
10. No convertir unidades comerciales.
11. No inventar SKU ni códigos de productos.
12. No confirmar disponibilidad de mercancía.
13. No aprobar pedidos ni modificar estados operativos.

## 6. Reglas para fechas y horas

### Fecha

- Formato obligatorio: `YYYY-MM-DD`.
- Si no aparece o no puede determinarse con seguridad, utilizar `null`.
- Las expresiones relativas como "mañana" deben interpretarse utilizando la fecha y zona horaria proporcionadas por el sistema.
- No incluir hora ni zona horaria dentro del campo.

### Hora

- Formato obligatorio: `HH:mm`.
- No incluir segundos.
- Si no aparece, utilizar `null`.
- No inventar una hora cuando el mensaje no la indique.

La zona horaria del proyecto es `America/Caracas`.

## 7. Reglas para productos, cantidades y unidades

Las unidades comerciales permitidas son:

- `kilogramos`
- `piezas`
- `paquetes`
- `unidades`
- `cajas`

Reglas:

1. Extraer la cantidad numérica indicada.
2. No convertir una unidad en otra.
3. No asumir una unidad cuando no exista información suficiente.
4. Si la cantidad es ambigua, utilizar `null`.
5. Si se solicitan varios productos, crear un elemento independiente por producto.
6. Si un producto se solicita en diferentes unidades, registrarlo como elementos separados.
7. No inventar presentaciones comerciales.
8. No inventar SKU.
9. Si un producto no puede identificarse claramente, registrarlo en `ambiguedades`.

## 8. Ambigüedades, faltantes y revisión humana

El extractor debe diferenciar:

- **Ambigüedad:** existe información, pero puede interpretarse de varias maneras.
- **Faltante:** no existe información necesaria para completar correctamente el pedido.

Ejemplos:

- "Mándame varias cajas": cantidad ambigua.
- "Mándame lo de siempre": productos no identificados.
- "Entrega mañana": fecha que requiere interpretación contextual.
- Dos cantidades diferentes para el mismo producto: contradicción.

El sistema determinará si el pedido requiere revisión humana utilizando las ambigüedades, los faltantes y las reglas de validación.

La salida de Gemini no constituye una aprobación del pedido.

## 9. Responsabilidades de cada componente

### Gemini

- Interpretar el mensaje del promotor.
- Extraer los datos disponibles.
- Identificar ambigüedades y contradicciones.
- Señalar información faltante.
- Generar JSON conforme al contrato definido.

### Zod

- Validar la estructura del JSON.
- Validar tipos de datos.
- Validar formatos de fechas y horas.
- Validar unidades comerciales.
- Rechazar campos no permitidos.
- Aplicar las reglas de validación definidas en el proyecto.

### Sistema Node.js

- Obtener la identidad del promotor mediante el mecanismo establecido.
- Proporcionar el contexto temporal para interpretar fechas.
- Invocar Gemini.
- Procesar y validar su respuesta.
- Determinar si requiere revisión.
- Manejar errores de extracción.

### Persona autorizada

- Revisar la información extraída.
- Solicitar aclaraciones cuando corresponda.
- Confirmar que el pedido corresponde a la solicitud original.
- Aprobar o rechazar según las reglas que defina Green Gold.

## 10. Ejemplo de entrada

Mensaje sintético enviado por un promotor:

"Hola, tengo un pedido para Ana Pérez. Necesita 3 cajas de mango y 5 kilos de salchicha para mañana a las 10. Entregar en su domicilio, calle Reforma 123. Pagará por transferencia."

### 10.1 Tres ejemplos adicionales de estilo (sintéticos, sin datos personales)

*Ejemplos sintéticos de referencia creados para pruebas de redacción; no contienen datos reales ni provienen de clientes.*

1. **Claro, retiro en tienda y pago en efectivo:**
   > "Buenos días, anótale a Comercio Ejemplo Norte: 2 paquetes de queso y 4 unidades de mantequilla para pasado mañana a las 14:30. Pasan a recoger en tienda y pagan en efectivo. Favor enviar bien frío."

2. **Ambiguo y con datos faltantes:**
   > "Hola, mándale unas cajas de mango y lo de siempre al cliente de la zona centro, creo que para esta semana. Después te confirmo el pago."

3. **Contradictorio y sin modalidad definida:**
   > "Pedido para Tienda Demo Sur: 6 kilos de tomate, no perdón, mejor 8 kilos de tomate y 1 caja de limón para el próximo viernes. Avísame si se los mandamos o pasan."

## 11. Ejemplo de salida esperada

```json
{
  "cliente": "Ana Pérez",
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
    },
    {
      "producto": "salchicha",
      "cantidad": 5,
      "unidad": "kilogramos",
      "sku": null
    }
  ],
  "notas": null,
  "ambiguedades": [],
  "faltantes": []
}
```

`FECHA_CALCULADA` es un marcador ilustrativo. En una ejecución real debe sustituirse por una fecha válida calculada a partir del contexto temporal proporcionado al extractor.

## 12. Criterios de aceptación

La especificación se considerará implementable cuando:

1. El extractor interprete mensajes enviados por promotores.
2. Distinga al promotor del cliente.
3. No atribuya al promotor una identidad inventada por Gemini.
4. Genere JSON conforme al contrato.
5. Identifique productos y cantidades.
6. Respete las unidades comerciales permitidas.
7. Identifique ambigüedades y faltantes.
8. No invente información.
9. Valide la salida mediante Zod.
10. Permita identificar pedidos que requieren revisión humana.
11. Mantenga la separación entre extracción, validación y aprobación.

La calidad de extracción se medirá mediante casos de prueba sintéticos y una evaluación automatizada posterior.

## 13. Relación con el desarrollo del proyecto

Esta especificación corresponde principalmente a las sesiones S1, S2 y S3 del plan de aprendizaje.

- **S1:** aprobar esta especificación.
- **S2:** adaptar prompt, extracción y validación; preparar entre 10 y 15 mensajes sintéticos.
- **S3:** automatizar pruebas, medir precisión por campo y por pedido completo.

Las funcionalidades de persistencia, interfaz, preparación, despacho y Business Intelligence se desarrollarán en las sesiones posteriores, de acuerdo con `CONTEXT.md`.

---

**Regla final:** Gemini interpreta; Zod valida; el sistema aplica reglas y registra; las personas verifican y autorizan.