# Especificación técnica del extractor de pedidos — Green Gold

**Versión:** 3.4
**Contrato del extractor:** v1.1  
**Proyecto:** Green Gold - Sistema Inteligente de Gestión de Pedidos  
**Documento relacionado:** `CONTEXT.md` v5.0
**Estado:** Especificación técnica y comercial actualizada para S6.5 (migraciones `1.3.0`, `1.3.1` y `1.3.2`, autenticación, idempotencia durable, extracción, creación atómica de pedidos, arranque unificado `dev:demo`, catálogos cerrados de `unidad_inventario` y datos personales de contacto opcionales en `USUARIOS` y `PROMOTORES` implementados; conectores reales de WhatsApp y Telegram pendientes). **PENDIENTE PARA LA FASE FINAL: auditoría y corrección integral del diseño responsive.**

---

## 1. Objetivo

Adaptar el extractor de pedidos para interpretar mensajes informales enviados por promotores de venta en nombre de sus respectivos clientes.

El extractor utilizará Google Gemini para interpretar el mensaje y producir información estructurada en JSON. La salida será validada mediante Zod antes de que el sistema la utilice.

El objetivo es facilitar la recepción y estructuración de pedidos, sin sustituir la revisión ni la aprobación humana.

El extractor es el primer componente del sistema. No debe confundirse con el motor comercial, el sistema de inventario ni el proceso de aprobación y despacho.

## 2. Alcance

### 2.1 Funcionalidades incluidas

- Recibir mensajes informales de promotores.
- Identificar el código del promotor.
- Identificar al cliente mencionado en la solicitud.
- Interpretar uno o varios pedidos dentro de un mismo mensaje.
- Separar pedidos que correspondan a entregas independientes.
- Interpretar productos, cantidades, unidades y presentaciones solicitadas.
- Extraer SKU únicamente cuando exista una correspondencia verificable.
- Extraer información de entrega y condiciones comerciales cuando aparezca.
- Interpretar fechas relativas utilizando una fecha de referencia explícita.
- Identificar ambigüedades, contradicciones y datos faltantes.
- Generar una respuesta estructurada en JSON.
- Validar la respuesta mediante Zod.
- Calcular si cada pedido requiere revisión humana.

### 2.2 Funcionalidades excluidas del extractor

El extractor no será responsable de:

- Consultar o confirmar inventario.
- Reservar mercancía.
- Determinar precios.
- Calcular descuentos.
- Determinar la elegibilidad de combos.
- Calcular tasas de cambio.
- Aprobar o rechazar pedidos.
- Registrar cantidades preparadas.
- Confirmar cantidades despachadas.
- Registrar entregas.
- Confirmar pagos.
- Modificar estados operativos.

Estas funcionalidades corresponden a otros componentes del sistema descritos en `CONTEXT.md`.

## 3. Origen del pedido e identificación de personas

Los pedidos son enviados por promotores de venta en nombre de sus clientes.

El sistema debe distinguir:

- **Usuario autenticado:** persona que inicia sesión en el sistema web (`USUARIOS`).
- **Promotor comercial:** persona comercial identificada mediante un código `PRM-XXX` a la que se atribuye el pedido.
- **Cuenta externa:** cuenta de WhatsApp o Telegram vinculada a un promotor mediante un proceso verificable.
- **Cliente:** comprador o destinatario del pedido.

Estas identidades no son intercambiables. Nunca debe confundirse al administrador o al operador con el promotor, ni al promotor con el cliente.

### 3.1 Identificación del promotor

> **Nota de evolución (S1–S5 vs. S6):** En `src/extract.js` (S1–S5), el código `PRM-XXX` se exige al inicio del texto del mensaje cuando se invoca desde CLI. A partir de S6.4a/S6.4b (implementado), cuando se invoca desde la API, la identidad del promotor se resuelve y valida en el servidor según el canal antes de invocar a Gemini (mediante `promotorEsperado`), sin confiar en un código escrito libremente en el navegador.

Formato del código:

- Prefijo: `PRM-`.
- Seguido de tres o más dígitos.
- Expresión regular aplicada al código: `^PRM-\d{3,}$`.

Ejemplos válidos:

- `PRM-001`
- `PRM-002`
- `PRM-1234`

#### Reglas de resolución y validación por canal (S6.0)

1. **Interfaz web interna (SPA):**
   - Los usuarios con rol `PROMOTOR` envían mensajes atribuidos exclusivamente a su propia identidad de promotor resuelta desde su sesión autenticada.
   - Los usuarios con rol `ADMINISTRADOR` y `OPERADOR_OPERACIONES` pueden realizar **recepción asistida** (actualizado en cierre S6.3, D2), seleccionando explícitamente el promotor al que corresponde cada mensaje. La recepción asistida debe registrar tanto el usuario autenticado que la realizó como el promotor seleccionado.
2. **Canales externos (WhatsApp y Telegram — previstos arquitectónicamente, sin conectores reales en S6 inicial):**
   - WhatsApp y Telegram requieren vinculaciones independientes y verificables entre la cuenta externa y el promotor.
   - La primera interacción sin vinculación debe solicitar el código `PRM-XXX` y validar que exista y esté activo antes de vincular.
   - Mientras la vinculación esté vigente, no se solicita el código en cada mensaje.
   - Se requiere revalidación cada **30 días** (configurable posteriormente por `ADMINISTRADOR`). Al vencer la revalidación, se bloquean nuevas extracciones y nuevos pedidos hasta validar nuevamente el código; si la validación falla, se mantiene el bloqueo.
3. **Validación previa a Gemini (todos los canales):**
   - El código del promotor debe validarse en el servidor (que exista y esté activo) **antes** de llamar a Gemini.
   - Si el promotor no existe, está inactivo o la vinculación/revalidación externa es inválida, el sistema rechaza el procesamiento (`PROMOTOR_INVALIDO` o código de vinculación correspondiente) sin consumir cuota de API ni crear extracción.

Por su parte, `{ "promotor_codigo": null, "pedidos": [] }` es la respuesta contractual que Gemini debe producir si recibe un mensaje con código inválido o ausente en modo directo.

Si Gemini devuelve un `promotor_codigo` distinto al código resuelto o extraído originalmente, Node.js:

- Conserva el código de promotor resuelto/extraído originalmente.
- No asigna el pedido al código devuelto por Gemini.
- Registra una ambigüedad en cada pedido afectado.
- Marca `requiere_revision: true`.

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
| `producto` | string o null | Nombre o descripción del producto solicitado |
| `sku` | string o null | Código único del producto, solo si puede verificarse |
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

**Separación de responsabilidades:**

Gemini puede reconocer el nombre del producto, pero no debe inventar ni asignar un SKU por semejanza de nombres.

La resolución del SKU podrá realizarse mediante Node.js y el catálogo oficial, siempre que exista una correspondencia inequívoca y verificable.

Si no existe correspondencia segura, el SKU permanecerá en `null`.

### 5.4 Campos opcionales y arreglos

Los campos opcionales de información pueden utilizar `null` cuando el dato no esté disponible.

Los arreglos `pedidos`, `items`, `ambiguedades` y `faltantes` deben existir en la estructura, aunque no contengan elementos.

No se deben agregar al JSON campos económicos que no pertenecen al contrato del extractor.

### 5.5 Campo calculado por Node.js

La aplicación agregará a cada pedido:

`requiere_revision: boolean`

Este campo no forma parte de la respuesta generada por Gemini. Node.js lo calcula después de validar y procesar la extracción.

### 5.6 Permanencia del SKU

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
19. No calcular ni incluir precios o descuentos.
20. No interpretar una mención de precio como una condición comercial aprobada.
21. No decidir si un producto cumple un mínimo de venta.
22. No decidir si un producto es elegible para un combo.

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

### 8.1 Presentaciones no normalizadas

Cuando el cliente mencione una presentación que no corresponda a una unidad comercial definida, se debe conservar la expresión original en `notas`.

Ejemplo:

«2 bandejas de salchicha y una bolsa grande de mortadela».

La extracción debe conservar las presentaciones solicitadas. No debe convertirlas automáticamente en kilogramos, paquetes o unidades.

Si no puede determinarse una unidad comercial válida, se utilizará `unidad: null` y el pedido requerirá revisión.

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

- El código de promotor devuelto por Gemini no coincide con el código extraído del mensaje original.
- No se identifica el cliente.
- No se identifica la fecha de entrega.
- No se identifican productos válidos.
- La cantidad es desconocida, incompleta o contradictoria.
- La unidad comercial no está identificada.
- El SKU de uno o más productos no está identificado.
- Existen ambigüedades relevantes.
- Existen datos obligatorios faltantes.
- La fecha de entrega incumple la antelación mínima de tres días hábiles.
- Un producto no cumple su cantidad mínima de venta.
- La modalidad solicitada no está permitida para ese producto.
- Existe una condición comercial que requiere autorización.

El pedido solamente podrá quedar con `requiere_revision: false` cuando se hayan cumplido las condiciones necesarias y no existan ambigüedades pendientes.

La revisión se calcula por pedido, no por mensaje completo. Por tanto, un mensaje con varias entregas puede producir pedidos con diferentes resultados de revisión.

La salida de Gemini no constituye una aprobación del pedido.

### 9.2 Revisión de productos y revisión del pedido

Node.js debe poder identificar qué producto o línea originó la revisión, además de marcar el pedido correspondiente.

Esto permitirá que una persona autorizada revise el problema sin perder la información original de la solicitud.

La autorización de una excepción no debe eliminar ni sobrescribir la cantidad solicitada, la modalidad original ni el motivo de revisión.

## 10. Mensajes que no contienen pedidos y errores de extracción

### 10.1 Código de promotor inválido o ausente

Si el código no aparece al inicio del mensaje o no cumple el formato establecido, Gemini debe devolver:

```json
{
  "promotor_codigo": null,
  "pedidos": []
}
```

Node.js valida el código de promotor al inicio del mensaje antes de invocar a Gemini; si está ausente o no cumple el formato establecido, lanza el error `PROMOTOR_INVALIDO` sin llamar al modelo.

La estructura anterior (`{ "promotor_codigo": null, "pedidos": [] }`) corresponde a la respuesta contractual que Gemini debe producir ante un código inválido si recibe ese caso directamente.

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
- Extraer clientes, fechas, horas, productos, cantidades, unidades y presentaciones solicitadas.
- Identificar SKU únicamente cuando exista información verificable.
- No inventar SKU, precios, porcentajes de descuento ni tasas de cambio.
- Identificar ambigüedades, contradicciones y datos faltantes.
- Interpretar fechas relativas utilizando la fecha de referencia proporcionada.
- Generar JSON conforme al contrato definido.
- Incluir siempre la propiedad `sku` en cada producto.
- No generar `requiere_revision`.
- No aprobar ni rechazar pedidos.
- No calcular precios, descuentos ni elegibilidad de combos.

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

### 11.3 Sistema Node.js y motor comercial

**Extracción y validación:**

- Proporcionar la fecha de referencia y la zona horaria para interpretar fechas.
- Invocar Gemini con caché local y reintentos ante errores temporales.
- Procesar y validar su respuesta.
- Identificar códigos de promotor inválidos.
- Identificar mensajes que no contienen pedidos.
- Calcular la fecha mínima de entrega permitida.
- Calcular `requiere_revision` para cada pedido.
- Resolver SKU únicamente mediante correspondencias verificadas con el catálogo.
- Marcar para revisión los productos sin SKU identificado.

**Reglas comerciales:**

- Validar productos, modalidades de venta y cantidades mínimas.
- Consultar las condiciones de precio vigentes.
- Validar la elegibilidad de cada descuento.
- Calcular precios y descuentos en el servidor.
- Validar los combos de productos aliados.
- No confiar en precios ni descuentos enviados por Gemini o por formularios.
- No modificar automáticamente cantidades solicitadas para cumplir mínimos.
- Registrar las excepciones comerciales autorizadas.

**Persistencia:**

- Conservar las condiciones comerciales aplicadas al pedido confirmado.
- Guardar la fotografía económica histórica por línea.
- Conservar las tasas de cambio utilizadas en cada pago.
- Mantener el historial de acciones y autorizaciones.
- Manejar errores de extracción y validación.

El motor comercial es una responsabilidad de Node.js, pero debe mantenerse separado del módulo de extracción.

### 11.4 Persona autorizada, roles y administración (actualizado S6.0)

- **Separación de flujo:** Recepción -> Validación previa de promotor -> Extracción inmutable (el agente nunca crea pedidos automáticamente) -> Reprocesamiento opcional -> Selección de extracción vigente -> Registro explícito de pedidos.
- **Reprocesamiento de mensajes:**
  - `ADMINISTRADOR` y `OPERADOR_OPERACIONES` pueden reprocesar mensajes.
  - `PROMOTOR` puede reprocesar exclusivamente sus propios mensajes.
  - Cada reprocesamiento genera una nueva extracción inmutable y nunca registra pedidos automáticamente.
- **Selección de extracción vigente (implementado en S6.3/S6.4):**
  - **Extracción vigente del mensaje (`MENSAJES_RECIBIDOS.extraccion_seleccionada_id`):** es la extracción seleccionada actualmente por un usuario autenticado, **activo** (`activo = 1`) y con rol `ADMINISTRADOR` u `OPERADOR_OPERACIONES` (`PROMOTOR` no puede). El backend/servicio debe verificar el estado activo y el rol antes de ejecutar la selección (un usuario desactivado no puede seleccionar extracciones aunque conserve el rol). Debe pertenecer al mensaje, estar en estado `EXITOSA` y puede cambiar al reprocesar; cambiarla solo afecta a pedidos futuros y nunca modifica pedidos existentes.
  - Los cambios de selección deben registrarse en `HISTORIAL` y no modifican los pedidos ya registrados.
- **Registro explícito de pedidos y extracción de origen permanente (cierre C3 — implementado en S6.4):**
  - Solo `ADMINISTRADOR` y `OPERADOR_OPERACIONES` pueden registrar pedidos desde la extracción seleccionada vigente, con protección contra duplicados e idempotencia, dentro de una transacción.
  - **Extracción de origen del pedido (`PEDIDOS.extraccion_id`):** es la extracción vigente utilizada al momento de crear el pedido; representa su procedencia histórica, es **permanente e inmutable** una vez asignada, no requiere seguir siendo la extracción vigente del mensaje tras reprocesamientos posteriores y no puede sustituirse ni eliminarse.
  - El pedido conserva `promotor_codigo` del mensaje original (nunca tomado libremente del navegador) y utiliza exclusivamente los estados ya definidos en el modelo de datos (`BORRADOR`, `PENDIENTE_REVISION`, `APROBADO`, `EN_PREPARACION`, `PARCIALMENTE_DESPACHADO`, `DESPACHADO`, `CANCELADO`), sin introducir estados ni transiciones nuevas.
  - **Invariante de integridad `PEDIDOS`–`EXTRACCIONES`–`PROMOTORES` (C3, implementado en migración `1.3.0` y ampliado con `indice_extraccion` en `1.3.1`):** en `INSERT`, todo pedido nuevo debe tener `extraccion_id` no nulo correspondiente a la extracción vigente, seleccionada y `EXITOSA` del mismo promotor. En `UPDATE OF extraccion_id, promotor_codigo` sobre pedidos con `extraccion_id` asignado, se prohíbe cambiar o eliminar `extraccion_id` y se prohíbe cambiar `promotor_codigo` si rompe la correspondencia histórica con el promotor del mensaje de origen (sin exigir que esa extracción siga seleccionada actualmente). Los pedidos históricos v1.2 con `extraccion_id = NULL` conservan compatibilidad sin exigir extracción retroactiva ni asignación automática.
- **Gestión operativa y administrativa (actualizado con cierre S6.3 D2–D6):**
  - `PROMOTOR`: consulta `CLIENTES` y `PRODUCTOS` (implementado en el backend: solo lectura de registros **activos** con proyección explícita de columnas permitidas por rol en el servidor — en `CLIENTES` solo `cliente_id`, `codigo_cliente`, `nombre`, `activo`, ocultando `telefono`, `direccion_predeterminada` y `notas`; en `PRODUCTOS` solo `producto_id`, `sku`, `familia_id`, `nombre_comercial`, `descripcion`, `unidad_inventario`, `cantidad_minima`, `activo`, ocultando `tipo_producto`, proveedores, precios/costos, descuentos e inventario; verificado con pruebas HTTP), consulta sus propios pedidos (`PEDIDOS`) y su propio historial (`MENSAJES_RECIBIDOS`, `EXTRACCIONES` y `PEDIDOS` asociados a su promotor, filtrado en servidor). No consulta pedidos de otros promotores, no selecciona extracción vigente, no registra pedidos ni autoriza excepciones.
  - `OPERADOR_OPERACIONES`: realiza recepción asistida seleccionando promotor, consulta `CLIENTES` y `PRODUCTOS` (sin crear, editar ni desactivar), consulta el historial completo de operaciones del sistema (`HISTORIAL`), reprocesa mensajes, selecciona/cambia extracciones, registra pedidos, gestiona vinculaciones externas (WhatsApp/Telegram) y autoriza excepciones según reglas vigentes. No gestiona usuarios, roles ni configuración del sistema.
  - `ADMINISTRADOR`: gestiona usuarios, roles, sesiones activas (cierre de cualquier sesión), promotores, clientes, productos, configuración del sistema (incluidos días de revalidación), vinculaciones externas, recepción asistida, historial completo y autorizaciones.

## 12. Requerimientos comerciales de Green Gold

Los siguientes requerimientos amplían el alcance del sistema, pero no modifican el contrato JSON del extractor v1.1.

### 12.1 Catálogo de productos

El sistema debe manejar productos propios de Green Gold y productos de proveedores aliados.

Cada producto debe identificarse mediante:

- ID interno.
- SKU único.
- Nombre comercial.
- Tipo de producto: `propio` o `aliado`.
- Proveedor, cuando corresponda.
- Unidad comercial.
- Estado `activo` / `inactivo`.
- Modalidades de venta permitidas.
- Condiciones comerciales configurables.

Las modalidades deben configurarse individualmente por producto.

Ejemplos:

- Chorizos y salchichas: no admiten venta como pieza completa.
- Panceta: puede admitir venta entera o rebanada.
- Paleta de cerdo: puede estar configurada para venta exclusivamente como pieza completa.

Estos ejemplos no sustituyen la configuración definitiva del catálogo.

No todos los productos admiten todas las modalidades de venta ni todos los descuentos.

### 12.2 Precios de productos propios

Los precios de venta mayorista se administrarán en COP (peso colombiano), moneda principal del sistema.

Cada producto podrá tener:

- Precio de venta vigente.
- Unidad a la que corresponde el precio.
- Cantidad mínima de venta, configurable individualmente por producto.
- Fecha de inicio de vigencia.
- Fecha de fin de vigencia, cuando corresponda.
- Historial de modificaciones de precio.

Si un pedido incumple el mínimo de venta de un producto:

- No se debe modificar automáticamente la cantidad solicitada.
- Se debe marcar el producto y el pedido para revisión.
- Se permitirá una excepción autorizada por una persona con permisos suficientes.
- Se debe registrar quién autorizó, cuándo y por qué.
- Se debe conservar la cantidad original solicitada.

### 12.3 Descuentos por producto

Cada producto tendrá su propia configuración para tres tipos de descuento:

**A. Descuento por etiqueta**

Se aplica cuando el producto se solicita en una presentación conjunta con una sola etiqueta, en lugar de presentaciones individuales.

**B. Descuento por pieza completa**

Se aplica cuando el producto se vende como pieza entera, sin el procesamiento habitual.

**C. Descuento por volumen**

Se aplica cuando la cantidad alcanza los umbrales definidos para ese producto.

Cada descuento debe poder configurarse individualmente por producto:

- Habilitado o deshabilitado.
- Porcentaje de descuento.
- Condiciones de elegibilidad.
- Modalidades de venta compatibles.
- Umbrales de cantidad, cuando corresponda.
- Vigencia de la regla.

**Reglas de cálculo:**

- Los tres descuentos se suman directamente, no se aplican sucesivamente.
- Se calculan individualmente por cada línea de producto.
- La suma acumulada no puede superar el 8% por producto.
- Los descuentos no aplicables deben estar deshabilitados o no ser elegibles para ese producto.
- El servidor valida la elegibilidad y calcula los porcentajes.
- No se debe confiar en descuentos enviados por Gemini ni por formularios.
- Cada porcentaje debe poder modificarse en la configuración del producto o mediante la administración autorizada de las reglas comerciales.

Ejemplo ilustrativo:

| Concepto | Porcentaje |
|---|---:|
| Etiqueta | 2% |
| Pieza completa | 3% |
| Volumen | 3% |
| Total | 8% |

Los porcentajes son ilustrativos, no valores comerciales definitivos.

### 12.4 Historial de precios y descuentos: fotografía económica

Al confirmar un pedido, el sistema debe conservar una fotografía histórica de las condiciones económicas aplicadas a cada línea.

Como mínimo:

- Producto y SKU.
- Cantidad y unidad.
- Precio unitario original en COP.
- Descuento por etiqueta.
- Descuento por pieza completa.
- Descuento por volumen.
- Porcentaje total aplicado.
- Precio unitario final en COP.
- Subtotal final de la línea en COP.
- Identificación de la condición de precio utilizada, cuando corresponda.

Los cambios posteriores en el catálogo, precios o descuentos no deben modificar los pedidos históricos.

La fotografía económica debe conservar los valores aplicados al momento de confirmar el pedido.

### 12.5 Productos de proveedores aliados y combos

Los productos aliados tienen dos modalidades de precio:

**Precio asociado:**

Precio especial aplicable únicamente cuando el producto aliado se vende dentro de un combo elegible con uno o varios productos propios de Green Gold definidos explícitamente.

**Precio público:**

Precio aplicable cuando el producto aliado se vende de forma independiente, sin formar parte de un combo elegible.

Cada regla de combo debe contemplar conceptualmente:

- Producto aliado.
- Productos propios requeridos.
- Cantidades o condiciones de elegibilidad.
- Precio asociado.
- Vigencia.
- Estado activo/inactivo.

La relación entre un producto aliado y los productos propios que habilitan su precio asociado debe ser configurable y explícita.

No basta con incluir cualquier producto Green Gold en el pedido para obtener el precio asociado.

La composición exacta de los combos y sus cantidades mínimas están pendientes de definición.

### 12.6 Inventario

El inventario se administrará inicialmente en una hoja de Google Sheets independiente del catálogo de productos.

El modelo debe contemplar su futura sincronización con la base de datos local.

El inventario podrá contemplar:

- Producto.
- Existencia actual.
- Cantidad reservada, si se incorpora posteriormente.
- Fecha y hora de actualización.

No se debe confundir:

- Catálogo y precios.
- Inventario y existencias.
- Pedidos y cantidades solicitadas.
- Cantidades preparadas.
- Cantidades despachadas.

La reserva automática de inventario queda fuera del alcance inicial del MVP.

### 12.7 Monedas y pagos

La moneda principal de precios y registros comerciales es COP.

Se aceptarán pagos en:

- COP.
- USD.
- VES.

Los pagos en USD y VES se calcularán según la tasa de cambio aplicable a la operación.

El modelo futuro de pagos debe permitir:

- Uno o varios pagos por pedido.
- Pagos parciales.
- Pagos en monedas diferentes.
- Moneda recibida.
- Importe recibido.
- Tasa de cambio aplicada.
- Equivalente calculado en COP.
- Fecha y hora de la operación.

La tasa utilizada debe conservarse para mantener la trazabilidad histórica.

No se debe inventar una fuente de tasas ni asumir una tasa fija.

La fuente oficial de las tasas y la frecuencia de actualización están pendientes de definición.

## 13. Modelo de datos conceptual previsto para S4

Para la sesión S4 se contempla, como mínimo, el diseño conceptual de estas entidades:

- `usuarios`
- `productos`
- `condiciones_precio`
- `reglas_descuento`
- `reglas_combo`
- `inventario`
- `pedidos`
- `detalle_pedido`
- `pagos`
- `historial`

Esta lista es conceptual y no constituye todavía el diseño relacional definitivo.

Las relaciones, claves, restricciones y posibles tablas adicionales se resolverán durante S4.

La entidad `pagos` se incluye como necesidad futura para soportar pagos parciales y diferentes monedas; no implica que su implementación deba adelantarse a la sesión correspondiente.

## 14. Decisiones pendientes con Green Gold

### 14.1 Reglas comerciales

- Composición exacta y cantidades mínimas de los combos de productos aliados.
- Fuente oficial de las tasas de cambio COP/USD y COP/VES.
- Frecuencia de actualización de las tasas.
- Momento en que se fija la tasa para cada pago.
- Reglas detalladas y umbrales de volumen por producto.
- Porcentajes definitivos de descuento por producto.
- Modalidades de venta permitidas para cada SKU.
- Condiciones exactas de elegibilidad de cada descuento.

### 14.2 Operación y autorizaciones

- Quién puede aprobar pedidos.
- Quién puede autorizar excepciones a mínimos de venta.
- Qué evidencia se requiere para considerar un pedido despachado.
- Quién puede corregir o cancelar despachos.
- Reglas para pagos parciales y pagos en diferentes monedas.

Estas decisiones no deben ser inventadas durante la implementación.

## 15. Ejemplos de entrada y salida

### 15.1 Ejemplo de un pedido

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

Los precios y descuentos no forman parte de esta respuesta. Se resolverán posteriormente mediante el catálogo y el motor comercial.

### 15.2 Ejemplo de dos entregas independientes

**Fecha de referencia:** `2026-12-19`  
**Zona horaria:** `America/Caracas`

Mensaje sintético:

`PRM-003`

«Miguel necesita 3 kilos de jamón cocido para el miércoles y también quiere 2 kilos de mortadela para el viernes. Son dos entregas distintas».

La salida debe contener dos objetos separados dentro de `pedidos`.

No se deben combinar los productos en una sola entrega.

Cada producto debe contener su propiedad `sku`, incluso si su valor es `null`.

Cada pedido tendrá su propia fecha, sus propios productos y su propio resultado de revisión.

## 16. Criterios de aceptación

La implementación del extractor se considerará conforme con esta especificación cuando:

1. Interprete mensajes enviados por promotores.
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
21. No incluya precios, descuentos ni tasas de cambio en la respuesta de Gemini.
22. Mantenga separada la extracción del motor comercial.

La calidad de extracción se medirá mediante casos de prueba sintéticos y una evaluación automatizada por campo y por pedido.

Los criterios comerciales se verificarán en las sesiones correspondientes al motor de precios, persistencia y administración.

## 17. Relación con el desarrollo del proyecto

Esta especificación corresponde principalmente a las sesiones S1, S2 y S3 del plan de aprendizaje, y establece las reglas comerciales que se modelarán en S4.

- **S1:** preparar el entorno y definir la especificación técnica.
- **S2:** adaptar el prompt, la extracción y la validación; preparar mensajes sintéticos.
- **S3:** automatizar pruebas, medir precisión por campo y por pedido, implementar caché y reintentos.
- **S4:** diseñar e implementar el modelo de datos v1.2 en SQLite con los requerimientos comerciales ampliados.
- **S5:** implementar la capa de persistencia (15 repositorios, transacciones síncronas con `SAVEPOINT` y pruebas automatizadas).
- **S6.0:** auditoría final, arquitectura objetivo (`apps/api`, `apps/web`, conservando `src/` y `db/`), contratos REST, diseño de migración `1.3.0` y cierre documental (sin implementación de código).
- **S6 (S6.1–S6.9):** implementar backend Express, migración `1.3.0`, autenticación, recepción, pedidos y frontend React (portales de promotor y administración).
- **S7:** incorporar trazabilidad e historial operativo ampliado.
- **S8:** generar indicadores y exportaciones.

Las funcionalidades de persistencia, interfaz, preparación, despacho, pagos y Business Intelligence se desarrollarán en las sesiones posteriores, de acuerdo con `CONTEXT.md`.

## 18. Principios de implementación

- No integrar código que no se pueda explicar.
- Mantener separadas las responsabilidades de extracción, validación y reglas de negocio.
- Utilizar datos sintéticos para las pruebas con Gemini.
- No exponer claves API ni secretos.
- No incorporar funcionalidades fuera del alcance de la sesión en curso.
- Verificar los cambios y las pruebas antes de integrarlos a la rama principal.
- Mantener el campo `sku` en todas las versiones futuras de los contratos y estructuras de productos.
- No inventar reglas comerciales ni resolver decisiones pendientes sin autorización.
- Conservar la información original solicitada por el cliente.
- Mantener una fotografía económica histórica de cada pedido confirmado.
- Registrar las autorizaciones y excepciones comerciales.

---

**Regla final:** Gemini interpreta; Zod valida; Node.js aplica las reglas y calcula la necesidad de revisión; el motor comercial calcula precios y descuentos; la base de datos conserva la información y su historial; las personas verifican y autorizan.