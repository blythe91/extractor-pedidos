# Especificación técnica del extractor de pedidos — Green Gold

**Versión:** 3.1  
**Contrato del extractor:** v1.1  
**Proyecto:** Green Gold - Sistema Inteligente de Gestión de Pedidos  
**Documento relacionado:** `CONTEXT.md` v2.0  
**Estado:** Especificación técnica para implementación y pruebas

---

## 1. Objetivo

Adaptar el extractor de pedidos para interpretar mensajes informales enviados por promotores de venta en nombre de sus respectivos clientes.

El extractor utilizará Google Gemini para interpretar el mensaje y producir información estructurada en JSON. La salida será validada mediante Zod antes de que el sistema la utilice.

El objetivo es facilitar la recepción y estructuración de pedidos, sin sustituir la revisión ni la aprobación humana.

## 2. Alcance

### 2.1 Funcionalidades incluidas

- Recibir mensajes informales de promotores.
- Identificar el código del promotor.
- Identificar al cliente mencionado en la solicitud.
- Interpretar uno o varios pedidos dentro de un mismo mensaje.
- Separar pedidos que correspondan a entregas independientes.
- Interpretar productos, SKU y cantidades solicitadas.
- Extraer información de entrega y condiciones comerciales cuando aparezca.
- Interpretar fechas relativas utilizando una fecha de referencia explícita.
- Identificar ambigüedades, contradicciones y datos faltantes.
- Generar una respuesta estructurada en JSON.
- Validar la respuesta mediante Zod.
- Calcular si cada pedido requiere revisión humana.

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

### 3.1 Identificación del promotor

Cada mensaje que se procese como posible pedido debe comenzar con un código de promotor obligatorio.

Formato:

- Prefijo: `PRM-`.
- Seguido de tres o más dígitos.
- Expresión regular: `^PRM-\d{3,}$`.

Ejemplos válidos:

- `PRM-001`
- `PRM-002`
- `PRM-1234`

El código debe aparecer al inicio del mensaje. No se debe deducir ni inventar la identidad del promotor.

Gemini debe extraer el código que aparece en el mensaje. Node.js y Zod deben validar que cumpla el formato establecido.

Si el código está ausente o no cumple el formato, el resultado del extractor debe representar esta situación con:

- `promotor_codigo: null`
- `pedidos: []`

Node.js debe identificarla como un error de código de promotor inválido.

### 3.2 Identificación del cliente

El cliente debe extraerse del mensaje cuando aparezca.

Si no puede identificarse, debe registrarse como `null` y explicarse en `faltantes`.

No se debe asumir que quien envía el mensaje es el cliente.

## 4. Mensajes y pedidos múltiples

Un mensaje puede contener:

- Un pedido para un cliente.
- Varios productos dentro de un mismo pedido.
- Dos o más pedidos independientes para un mismo cliente, con fechas de entrega diferentes.

Cada pedido independiente debe representarse como un objeto separado dentro del arreglo `pedidos`.

No se deben combinar entregas con fechas diferentes en un único pedido.

Cada pedido debe conservar su propia información de cliente, fecha, hora, productos, notas, ambigüedades y datos faltantes.

La revisión se calcula individualmente para cada pedido.

## 5. Contrato de salida del extractor

El extractor debe producir un objeto JSON con esta estructura:

```json
{
  "promotor_codigo": "PRM-003",
  "pedidos": [
    {
      "cliente": "Miguel",
      "fecha_entrega": "2026-12-23",
      "hora_entrega": null,
      "direccion": null,
      "modalidad_entrega": null,
      "metodo_pago": null,
      "items": [
        {
          "producto": "jamon cocido",
          "sku": null,
          "cantidad": 3,
          "unidad": "kilogramos",
          "notas": null
        }
      ],
      "notas": null,
      "ambiguedades": [],
      "faltantes": []
    }
  ]
}
```

### 5.1 Estructura general

| Campo | Tipo | Descripción |
|---|---|---|
| `promotor_codigo` | string o null | Código del promotor que envía el mensaje |
| `pedidos` | array | Pedidos independientes identificados en el mensaje |

### 5.2 Campos de cada pedido

| Campo | Tipo | Descripción |
|---|---|---|
| `cliente` | string o null | Nombre del cliente |
| `fecha_entrega` | string o null | Fecha en formato `YYYY-MM-DD` |
| `hora_entrega` | string o null | Hora en formato `HH:mm` |
| `direccion` | string o null | Dirección de entrega |
| `modalidad_entrega` | string o null | Modalidad de entrega, si se menciona |
| `metodo_pago` | string o null | Método de pago, si se menciona |
| `items` | array | Productos solicitados |
| `notas` | string o null | Información adicional relevante |
| `ambiguedades` | array | Información ambigua o contradictoria |
| `faltantes` | array | Información necesaria que no aparece o no puede determinarse |

### 5.3 Campos de cada producto

Cada elemento de `items` debe tener esta estructura:

| Campo | Tipo | Descripción |
|---|---|---|
| `producto` | string o null | Nombre del producto |
| `sku` | string o null | Código único del producto en el catálogo de Green Gold |
| `cantidad` | number o null | Cantidad numérica solicitada |
| `unidad` | string o null | Unidad comercial identificada |
| `notas` | string o null | Presentación u otra descripción adicional |

**Regla permanente del SKU:**

- `sku` es una propiedad obligatoria en todos los elementos de `items`.
- El campo debe conservarse en todas las versiones futuras del contrato.
- El SKU debe corresponder al producto real del catálogo de Green Gold.
- No se debe inventar, deducir ni generar un SKU.
- Si no existe información suficiente para identificarlo, se debe utilizar `sku: null`.
- Un SKU desconocido debe registrarse como faltante o ambigüedad.
- Un producto sin SKU identificado debe requerir revisión humana.
- Cuando exista un catálogo oficial de productos, la identificación del SKU deberá contrastarse con dicho catálogo.

Los campos opcionales de información pueden utilizar `null` cuando el dato no esté disponible.

Los arreglos `pedidos`, `items`, `ambiguedades` y `faltantes` deben existir en la estructura, aunque no contengan elementos.

### 5.4 Campo calculado por Node.js

La aplicación agregará a cada pedido:

`requiere_revision: boolean`

Este campo no forma parte de la respuesta generada por Gemini. Node.js lo calcula después de validar y procesar la extracción.

### 5.5 Permanencia del SKU

El SKU forma parte de la estructura permanente de los productos de Green Gold.

No debe eliminarse de:

- El prompt de Gemini.
- El esquema de validación Zod.
- El resultado normalizado del extractor.
- Los casos de prueba.
- Los resultados esperados de las pruebas.
- Las estructuras de almacenamiento futuras.
- Las interfaces y reportes que utilicen la identificación de productos.

La implementación debe conservar el campo incluso cuando su valor sea `null`.

## 6. Reglas generales de extracción

1. No inventar productos, cantidades, fechas, nombres, SKU ni condiciones comerciales.
2. Distinguir al promotor del cliente.
3. Extraer el código del promotor del inicio del mensaje.
4. No asumir que quien envía el mensaje es el cliente.
5. Si un dato no aparece, utilizar `null` cuando corresponda y registrarlo en `faltantes` si es necesario.
6. Si la cantidad es ambigua, utilizar `null` y registrar la ambigüedad.
7. Si no se identifica claramente un producto, señalarlo para revisión.
8. Si existen contradicciones, registrarlas en `ambiguedades`.
9. No asumir que una fecha mencionada corresponde a la fecha de entrega si el contexto no lo confirma.
10. Conservar instrucciones especiales en `notas`.
11. No convertir unidades comerciales.
12. No inventar unidades.
13. No inventar SKU.
14. No asignar SKU por similitud de nombres sin una correspondencia verificada.
15. No confirmar disponibilidad de mercancía.
16. No aprobar pedidos ni modificar estados operativos.
17. No combinar entregas independientes en un solo pedido.
18. No agregar al JSON campos que no estén definidos en el contrato.

## 7. Reglas para fechas y horas

### 7.1 Fecha de referencia

Las expresiones relativas como «mañana», «el lunes» o «el viernes» deben interpretarse utilizando una fecha de referencia explícita y la zona horaria del proyecto.

La zona horaria es:

`America/Caracas`

En producción, Node.js debe proporcionar la fecha local de Venezuela correspondiente al momento de procesar el mensaje.

En las pruebas automatizadas se utilizará una fecha fija:

`2026-12-19`

La fecha de referencia debe proporcionarse explícitamente al proceso de extracción. No debe depender de que Gemini suponga la fecha actual.

### 7.2 Formato de fecha

- Formato obligatorio: `YYYY-MM-DD`.
- Si no aparece o no puede determinarse con seguridad, utilizar `null`.
- No incluir hora ni zona horaria dentro del campo.
- Conservar la fecha solicitada por el cliente; no cambiarla automáticamente.

### 7.3 Formato de hora

- Formato obligatorio: `HH:mm`.
- No incluir segundos.
- Si no aparece, utilizar `null`.
- No inventar una hora cuando el mensaje no la indique.

### 7.4 Antelación mínima de entrega

La fecha de entrega es obligatoria para que un pedido pueda continuar al proceso de despacho.

La entrega debe programarse con al menos tres días hábiles de anticipación, contados después de la fecha en que se realiza el pedido.

Reglas de cómputo:

- Lunes a sábado: días hábiles.
- Domingo: día no hábil.
- Los feriados no se excluyen por ahora, porque todavía no existe un calendario de feriados definido.

Ejemplo con fecha de pedido `2026-12-19`:

| Fecha | Día | Cómputo |
|---|---|---|
| 2026-12-19 | Sábado | Fecha del pedido; no se cuenta |
| 2026-12-20 | Domingo | No hábil |
| 2026-12-21 | Lunes | Día hábil 1 |
| 2026-12-22 | Martes | Día hábil 2 |
| 2026-12-23 | Miércoles | Día hábil 3 |

La primera fecha de entrega permitida es `2026-12-23`.

Si la fecha solicitada no cumple la antelación mínima:

- Se conserva la fecha solicitada.
- No se cambia automáticamente.
- El pedido queda marcado para revisión.

Esta regla no establece una prohibición general de entregar los domingos; únicamente excluye el domingo del cómputo de días hábiles.

## 8. Reglas para productos, cantidades, unidades y SKU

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
8. Si una presentación no corresponde a una unidad comercial permitida, conservarla en `notas` y utilizar `unidad: null` cuando no sea posible identificar una unidad válida.
9. Cada producto debe incluir la propiedad `sku`.
10. El SKU debe proceder de una correspondencia verificada con el catálogo de productos.
11. Si no se conoce el SKU, utilizar `sku: null` y registrar el faltante o ambigüedad.
12. No asignar un SKU aproximado ni utilizar el SKU de otro producto.

## 9. Ambigüedades, faltantes y revisión humana

El extractor debe diferenciar:

- **Ambigüedad:** existe información, pero puede interpretarse de varias maneras.
- **Faltante:** no existe información necesaria para completar correctamente el pedido.

Ejemplos:

- «Mándame varias cajas»: cantidad ambigua.
- «Mándame lo de siempre»: producto no identificado.
- «Entrega mañana»: fecha que requiere interpretación contextual.
- Dos cantidades diferentes para el mismo producto: contradicción.
- Una cantidad sin unidad identificable: unidad faltante o ambigua.
- Un producto sin SKU verificable: SKU faltante.

### 9.1 Cálculo de requiere_revision

Gemini no debe generar el campo `requiere_revision`.

Node.js debe calcularlo individualmente para cada pedido.

Un pedido debe requerir revisión cuando se presente al menos una de estas condiciones:

- No se identifica el cliente.
- No se identifica la fecha de entrega.
- No se identifican productos válidos.
- La cantidad es desconocida, incompleta o contradictoria.
- La unidad comercial no está identificada.
- El SKU de uno o más productos no está identificado.
- Existen ambigüedades relevantes.
- Existen datos obligatorios faltantes.
- La fecha de entrega incumple la antelación mínima de tres días hábiles.

El pedido solamente podrá quedar con `requiere_revision: false` cuando se hayan cumplido las condiciones necesarias y no existan ambigüedades pendientes.

La revisión se calcula por pedido, no por mensaje completo. Por tanto, un mensaje con varias entregas puede producir pedidos con diferentes resultados de revisión.

La salida de Gemini no constituye una aprobación del pedido.

## 10. Mensajes que no contienen pedidos y errores de extracción

### 10.1 Código de promotor inválido o ausente

Si el código no aparece al inicio del mensaje o no cumple el formato establecido, Gemini debe devolver:

```json
{
  "promotor_codigo": null,
  "pedidos": []
}
```

Node.js debe identificar esta situación como un error de código de promotor inválido.

### 10.2 Mensaje sin pedido

Si el código del promotor es válido, pero el mensaje no contiene una solicitud de pedido, el extractor debe devolver:

```json
{
  "promotor_codigo": "PRM-001",
  "pedidos": []
}
```

Node.js debe identificar esta situación como un error de clasificación: el mensaje no corresponde a un pedido.

Las consultas generales sobre disponibilidad, horarios o información comercial no deben convertirse en pedidos.

### 10.3 Errores de formato o validación

Si la respuesta de Gemini no es JSON válido o no cumple el contrato, Node.js debe manejar el error de extracción o validación sin utilizar una respuesta incompleta como pedido válido.

## 11. Responsabilidades de cada componente

### 11.1 Gemini

- Interpretar el mensaje del promotor.
- Extraer el código del promotor.
- Reconocer si el mensaje contiene uno o varios pedidos.
- Separar pedidos con entregas independientes.
- Extraer clientes, fechas, horas, productos, cantidades y demás datos disponibles.
- Identificar SKU únicamente cuando exista información verificable.
- No inventar SKU.
- Identificar ambigüedades, contradicciones y datos faltantes.
- Interpretar fechas relativas utilizando la fecha de referencia proporcionada.
- Generar JSON conforme al contrato definido.
- Incluir siempre la propiedad `sku` en cada producto.
- No generar `requiere_revision`.
- No aprobar ni rechazar pedidos.

### 11.2 Zod

- Validar la estructura del JSON.
- Validar tipos de datos.
- Validar el código del promotor.
- Validar formatos de fechas y horas.
- Validar unidades comerciales.
- Validar que cada producto incluya la propiedad `sku`.
- Permitir `sku: null` cuando no esté identificado.
- Validar los arreglos y objetos de pedidos y productos.
- Rechazar campos no permitidos.
- Aplicar las reglas de validación definidas en el proyecto.

### 11.3 Sistema Node.js

- Proporcionar la fecha de referencia y la zona horaria para interpretar fechas.
- Invocar Gemini.
- Procesar y validar su respuesta.
- Identificar códigos de promotor inválidos.
- Identificar mensajes que no contienen pedidos.
- Calcular la fecha mínima de entrega permitida.
- Calcular `requiere_revision` para cada pedido.
- Marcar para revisión los pedidos con SKU desconocidos.
- Manejar errores de extracción y validación.

### 11.4 Persona autorizada

- Revisar la información extraída.
- Solicitar aclaraciones cuando corresponda.
- Confirmar que el pedido corresponde a la solicitud original.
- Verificar los SKU desconocidos mediante el catálogo oficial.
- Aprobar o rechazar según las reglas que defina Green Gold.

## 12. Ejemplos de entrada y salida

### 12.1 Ejemplo de un pedido

**Fecha de referencia:** `2026-12-19`  
**Zona horaria:** `America/Caracas`

Mensaje sintético:

`PRM-001`

«Hola, tengo un pedido para Ana Pérez. Necesita 3 cajas de salchicha tradicional y 5 kilos de jamón ahumado. Se lo llevan el 23 de diciembre a las 10 de la mañana a su casa y pagará por transferencia».

Salida esperada de Gemini, suponiendo que todavía no se dispone de un catálogo para verificar los SKU:

```json
{
  "promotor_codigo": "PRM-001",
  "pedidos": [
    {
      "cliente": "Ana Pérez",
      "fecha_entrega": "2026-12-23",
      "hora_entrega": "10:00",
      "direccion": null,
      "modalidad_entrega": "domicilio",
      "metodo_pago": "transferencia",
      "items": [
        {
          "producto": "salchicha tradicional",
          "sku": null,
          "cantidad": 3,
          "unidad": "cajas",
          "notas": null
        },
        {
          "producto": "jamón ahumado",
          "sku": null,
          "cantidad": 5,
          "unidad": "kilogramos",
          "notas": null
        }
      ],
      "notas": null,
      "ambiguedades": [],
      "faltantes": [
        "SKU de los productos no identificado"
      ]
    }
  ]
}
```

Node.js agregará `requiere_revision: true` a ese pedido mientras los SKU permanezcan sin identificar.

### 12.2 Ejemplo de dos entregas independientes

**Fecha de referencia:** `2026-12-19`  
**Zona horaria:** `America/Caracas`

Mensaje sintético:

`PRM-003`

«Miguel necesita 3 kilos de jamón cocido para el miércoles y también quiere 2 kilos de mortadela para el viernes. Son dos entregas distintas».

La salida debe contener dos objetos separados dentro de `pedidos`. No se deben combinar los productos en una sola entrega.

Cada producto debe contener su propiedad `sku`, incluso si su valor es `null`.

## 13. Criterios de aceptación

La implementación se considerará conforme con esta especificación cuando:

1. El extractor interprete mensajes enviados por promotores.
2. Identifique y valide el código del promotor.
3. Distinga al promotor del cliente.
4. No atribuya al promotor una identidad inventada por Gemini.
5. Genere JSON conforme al contrato v1.1.
6. Permita cero, uno o varios pedidos según el resultado de la clasificación.
7. Separe entregas independientes.
8. Identifique productos y cantidades.
9. Incluya la propiedad `sku` en todos los productos.
10. No invente SKU.
11. Respete las unidades comerciales permitidas.
12. No invente ni convierta unidades.
13. Identifique ambigüedades y faltantes.
14. Interprete fechas relativas con una fecha de referencia explícita.
15. Aplique la regla de tres días hábiles.
16. Calcule `requiere_revision` en Node.js para cada pedido.
17. Marque para revisión los productos sin SKU identificado.
18. Distinga los errores de código inválido y mensaje sin pedido.
19. Valide la salida mediante Zod.
20. Mantenga la separación entre extracción, validación y aprobación.

La calidad de extracción se medirá mediante casos de prueba sintéticos y una evaluación automatizada por campo y por pedido.

## 14. Relación con el desarrollo del proyecto

Esta especificación corresponde principalmente a las sesiones S1, S2 y S3 del plan de aprendizaje.

- **S1:** preparar el entorno y definir la especificación técnica.
- **S2:** adaptar el prompt, la extracción y la validación; preparar mensajes sintéticos.
- **S3:** automatizar pruebas, medir precisión por campo y por pedido, implementar caché y reintentos.

Las funcionalidades de persistencia, interfaz, preparación, despacho y Business Intelligence se desarrollarán en las sesiones posteriores, de acuerdo con `CONTEXT.md`.

## 15. Principios de implementación

- No integrar código que no se pueda explicar.
- Mantener separadas las responsabilidades de extracción, validación y reglas de negocio.
- Utilizar datos sintéticos para las pruebas con Gemini.
- No exponer claves API ni secretos.
- No incorporar funcionalidades fuera del alcance de la sesión en curso.
- Verificar los cambios y las pruebas antes de integrarlos a la rama principal.
- Mantener el campo `sku` en todas las versiones futuras de los contratos y estructuras de productos.

---

**Regla final:** Gemini interpreta; Zod valida; Node.js aplica las reglas y calcula la necesidad de revisión; las personas verifican y autorizan.