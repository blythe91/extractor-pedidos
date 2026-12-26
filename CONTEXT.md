# CONTEXT.md — Green Gold: Sistema Inteligente de Gestión de Pedidos

> **Versión 5.0** · Proyecto técnico: `extractor-pedidos` · Idioma: español · Zona horaria: `America/Caracas`.
>
> Leer completo antes de proponer cambios. Las secciones están marcadas como **[IMPLEMENTADO]**, **[PROPUESTO]** o **[PENDIENTE DE DECISIÓN]**. No tratar lo propuesto como existente.
>
> **Estado general:** S1–S5 en `main`; S6.1–S6.4 integradas; **S6.5 implementada en rama `S6.5`** (arranque unificado `npm run dev:demo` sobre `data/visualizacion-s64.sqlite`, módulos de administración en SPA y API, migración `1.3.2` con `correo_electronico` y `telefono_celular` en `USUARIOS` y `PROMOTORES`, y controles cerrados para `unidad_inventario` y familias activas en `PRODUCTOS`). Conectores reales de WhatsApp y Telegram siguen diferidos. **PENDIENTE PARA LA FASE FINAL: auditoría y corrección integral del diseño responsive.**

---

## 1. Propósito y naturaleza del proyecto

- Es un **prototipo de aprendizaje**, no un sistema en producción. El objetivo del estudiante es aprender a construir, comprender, probar y ampliar un sistema con agentes de IA, manteniendo el control técnico.
- Caso de uso: gestionar pedidos de Green Gold (venta mayorista de productos propios y productos de proveedores aliados), desde el mensaje de un promotor hasta la verificación del despacho y el registro económico, con trazabilidad.
- Cada sesión debe dejar un entregable pequeño, probado y que el estudiante pueda explicar.

## 2. Restricciones no negociables

| Restricción | Detalle |
|---|---|
| **Costo 0** | Solo herramientas y tiers gratuitos. No activar facturación ni planes de pago. Si un servicio pide tarjeta, detenerse y proponer alternativa gratuita. |
| **Sin despliegue** | Todo corre en `localhost`. En S1–S5 no existía autenticación; a partir de S6 se incorpora autenticación local real (contraseñas con hash seguro, sesiones persistidas en SQLite, cookies `HttpOnly` y validación de permisos en servidor). |
| **Datos sintéticos** | El tier gratuito de Gemini puede usar el contenido para mejorar productos de Google. Nunca enviar datos reales de clientes, promotores o pedidos. |
| **Secretos** | `.env`, `secrets/` y `.cache/` fuera de Git. No pedir ni mostrar API keys. |
| **Dedicación** | Aproximadamente 4 h/semana (2 sesiones de 2 h). Preferir alcance pequeño y terminado. |
| **Cuota de Gemini** | Recurso limitado: caché de respuestas en pruebas (`.cache/`), reintentos con espera exponencial y jitter, set de pruebas sintéticas y modelo estable gratuito. Evitar modelos preview. |

## 3. Filosofía de desarrollo (vibe coding con control humano)

- La IA propone y escribe; **el estudiante lee, entiende y aprueba**. No se integra código que no pueda explicarse en una frase.
- **No modificar archivos sin autorización explícita.** Explicar cada cambio antes de implementarlo.
- No inventar reglas comerciales. Separar lo implementado de lo propuesto y de lo pendiente.
- Trabajar una sesión y un entregable a la vez; esperar confirmación antes de avanzar.
- No declarar terminado un módulo sin pruebas.
- Principio central: **la IA interpreta; el sistema aplica reglas y registra; las personas verifican y autorizan.**

### Flujo de trabajo con VS Code + Antigravity

1. Partir de un estado de Git revisado. Crear o utilizar la rama de la sesión correspondiente.
2. **Antigravity escribe** (único agente escritor). **VS Code** se usa para leer, ejecutar pruebas, revisar cambios y hacer commit.
3. Nunca dos editores modificando el mismo archivo. Guardado automático y recarga de cambios externos activos.
4. Un solo servidor de desarrollo activo (un puerto, una conexión de escritura a SQLite).
5. Revisar todos los archivos modificados y sin seguimiento, ejecutar pruebas, revisar el diff, hacer commit y merge únicamente con autorización.
6. No asumir que `git diff` incluye archivos sin seguimiento: inspeccionar también los archivos untracked.

## 4. Actores y roles

| Actor | Descripción |
|---|---|
| **Promotor** | Solicita pedidos enviando mensajes informales en nombre de sus clientes usando código obligatorio `^PRM-\d{3,}$` al inicio del mensaje. Puede aclarar información faltante. |
| **Cliente** | Comprador o destinatario del pedido. No es necesariamente quien envía el mensaje. Tiene un registro permanente y un código único cuando queda identificado. |
| **Operador de operaciones** | Persona que interviene en preparación, verificación, despacho, incidencias y determinadas autorizaciones. Cada operador tiene identidad individual. |
| **Administrador** | Rol encargado de gestionar usuarios, catálogos, reglas comerciales y autorizaciones. Puede autorizar excepciones junto con el operador de operaciones, según las reglas aprobadas. |

**Identificadores de rol utilizados en el modelo:**

- `ADMINISTRADOR`
- `OPERADOR_OPERACIONES`
- `PROMOTOR`

No confundir identidad individual con rol. Varios usuarios pueden compartir el mismo rol de operador.

### Separación de identidades y matriz de permisos [APROBADO S6.0 — PROPUESTO PARA IMPLEMENTACIÓN]

El sistema distingue tres conceptos no intercambiables:

1. **Usuario del sistema:** persona que inicia sesión (`USUARIOS`).
2. **Promotor comercial:** persona identificada mediante código `PRM-XXX` a la que se atribuye el pedido.
3. **Cuenta externa:** cuenta independiente de WhatsApp o Telegram vinculada a un promotor mediante proceso verificable.

Reglas de permisos aprobadas para S6 (actualizadas con cierre de arquitectura S6.3 D2–D6):

- **Recepción en SPA:** `PROMOTOR` envía mensajes atribuidos únicamente a su propia identidad de promotor resuelta desde la sesión; `ADMINISTRADOR` y `OPERADOR_OPERACIONES` pueden realizar recepción asistida seleccionando explícitamente el promotor (registrando tanto el usuario autenticado como el promotor seleccionado, sin confundirse con él). El promotor se valida antes de llamar a Gemini.
- **Consultas de `PROMOTOR` [PROPUESTO — PENDIENTE DE IMPLEMENTACIÓN]:** puede consultar `CLIENTES` y `PRODUCTOS` (solo lectura de registros **activos**, mediante proyección explícita de columnas permitidas por rol en el servidor: en `CLIENTES` solo `cliente_id`, `codigo_cliente`, `nombre`, `activo`; en `PRODUCTOS` solo `producto_id`, `sku`, `familia_id`, `nombre_comercial`, `descripcion`, `unidad_inventario`, `cantidad_minima`, `activo`, ocultando `tipo_producto`, proveedores, precios/costos, descuentos e inventario; sin crear, editar ni desactivar), sus propios `PEDIDOS` y su propio historial (`MENSAJES_RECIBIDOS`, `EXTRACCIONES`, `PEDIDOS` relacionados con su promotor), siempre filtrado en el servidor. No puede consultar pedidos ni historial de otros promotores.
- **Reprocesamiento:** `ADMINISTRADOR` y `OPERADOR_OPERACIONES` pueden reprocesar cualquier mensaje; `PROMOTOR` solo sus propios mensajes. Genera una nueva extracción inmutable y nunca crea pedidos automáticamente.
- **Selección de extracción vigente:** únicamente un usuario autenticado, **activo** (`activo = 1`) y con rol `ADMINISTRADOR` u `OPERADOR_OPERACIONES` (`PROMOTOR` no puede). El backend/servicio debe validar tanto el rol como el estado activo antes de efectuar la selección (un usuario desactivado no puede seleccionar extracciones aunque conserve el rol). Los cambios se registran en `HISTORIAL` y no modifican pedidos ya registrados.
- **Registro de pedidos:** únicamente `ADMINISTRADOR` y `OPERADOR_OPERACIONES` desde la extracción seleccionada vigente, conservando `promotor_codigo` del mensaje original, con protección contra duplicados e idempotencia, y usando exclusivamente estados definidos en el modelo (`BORRADOR`, `PENDIENTE_REVISION`, `APROBADO`, `EN_PREPARACION`, `PARCIALMENTE_DESPACHADO`, `DESPACHADO`, `CANCELADO`).
- **Permisos `OPERADOR_OPERACIONES`:** realiza recepción asistida; consulta `CLIENTES` y `PRODUCTOS` (sin crear, editar ni desactivar); consulta el historial completo de operaciones del sistema (`HISTORIAL`); reprocesa mensajes; selecciona/cambia extracciones; registra pedidos; gestiona vinculaciones externas (WhatsApp/Telegram); autoriza excepciones. No gestiona usuarios, roles, sesiones ajenas ni configuración del sistema.
- **Permisos `ADMINISTRADOR`:** gestiona usuarios y roles, promotores, sesiones activas (puede cerrar cualquier sesión de cualquier usuario), clientes y productos, configuración del sistema (incluidos días de revalidación), vinculaciones externas, recepción asistida, selección de extracciones, registro de pedidos e historial completo.
- **Sesión propia:** todo usuario autenticado puede cerrar su propia sesión.
- **Vinculaciones y revalidación externa:** WhatsApp y Telegram requieren vinculaciones independientes; la primera interacción sin vinculación solicita `PRM-XXX` y valida existencia/estado activo; revalidación cada **30 días** (configurable por `ADMINISTRADOR`); al vencer o fallar, se bloquean nuevas extracciones y pedidos hasta revalidar. Mientras esté vigente, no se solicita el código en cada mensaje.

**Trazabilidad obligatoria:**

- Cada operador tiene identidad individual.
- Cada acción registra el usuario responsable, fecha y hora.
- El historial se conserva y es de solo adición: los eventos anteriores no se sobrescriben.
- Las excepciones autorizadas deben identificar a quien autorizó y el motivo.

## 5. Agente de IA (Gemini)

- Proveedor: Google Gemini (tier gratuito), vía `@google/genai`.
- El modelo es configurable en `src/config.js` (`gemini-3.5-flash-lite`).

### Responsabilidades de Gemini

- Interpretar mensajes de promotores.
- Identificar el código del promotor.
- Separar pedidos múltiples independientes.
- Extraer clientes, productos, SKU cuando sean verificables, cantidades, unidades y presentaciones solicitadas.
- Señalar ambigüedades y faltantes en JSON conforme al contrato de `SPEC.md`.
- No inventar SKU: si no puede verificarse, devolver `null`.

### Responsabilidades que NO corresponden a Gemini

Gemini no debe:

- Inventar productos, cantidades, SKU, precios, porcentajes de descuento ni tasas de cambio.
- Confirmar inventario, despachos o pagos.
- Modificar cantidades automáticamente.
- Decidir excepciones comerciales.
- Confirmar la elegibilidad de combos sin validación del sistema.
- Calcular precios ni descuentos.
- Cambiar estados operativos.
- Generar `requiere_revision`.

### Validación y reglas de negocio

- Node.js valida el código de promotor (`^PRM-\d{3,}$`) antes de invocar a Gemini; si falta o es inválido, lanza `PROMOTOR_INVALIDO` sin consumir cuota.
- Si Gemini devuelve un código de promotor distinto al extraído del mensaje original, Node.js conserva el código original, no asigna el pedido al código devuelto por Gemini, registra una ambigüedad y marca `requiere_revision: true`.
- Toda salida se valida con Zod antes de utilizarse.
- Node.js calcula `requiere_revision` por cada pedido.
- Node.js valida productos, SKU, unidades, modalidades permitidas, cantidades mínimas y condiciones comerciales.
- El motor de precios calcula precios y descuentos de manera determinista.
- Los descuentos se calculan individualmente por línea de producto, mediante suma directa, con un máximo acumulado del 8%.
- Las excepciones comerciales requieren autorización humana y registro en el historial.

### Evaluación y confiabilidad

- Se dispone de un conjunto de 15 mensajes sintéticos.
- Existe un evaluador que compara resultados esperados con resultados obtenidos.
- La evaluación sintética controlada alcanzó 100% de coincidencia en sus fixtures; esto no representa una medición de precisión real de Gemini.
- Existe caché para evitar llamadas repetidas y reintentos con espera exponencial y jitter.
- Las pruebas automatizadas no deben consumir cuota real de Gemini.

## 6. Ciclo de vida del pedido

Etapas conceptuales:

1. **Solicitud:** el promotor envía el pedido.
2. **Estructuración y validación:** Gemini interpreta; Zod y Node.js validan.
3. **Revisión y aprobación:** personal autorizado revisa pedidos y excepciones.
4. **Verificación comercial e inventario:** el sistema consulta productos, precios, modalidades y disponibilidad.
5. **Preparación:** uno o varios operadores preparan mercancía.
6. **Verificación y despacho:** uno o varios operadores registran cantidades despachadas. Se permite despacho parcial.
7. **Seguimiento de entrega:** posterior.
8. **Cierre administrativo y pagos:** posterior, con precios de referencia en COP y posibilidad de recibir pagos en COP, USD y VES.

Reglas fundamentales:

- Aprobado no significa despachado.
- Despachado no significa pagado.
- Solicitado no significa preparado.
- Preparado no significa despachado.
- Catálogo no significa inventario.
- Una excepción autorizada no modifica la solicitud original; queda registrada como una autorización independiente.
- Las reservas de inventario no representan salidas físicas de mercancía.
- La mercancía despachada solo reduce la existencia física al registrarse el movimiento correspondiente.

## 7. Modelo de datos Green Gold v1.2

**[IMPLEMENTADO — esquema SQLite]**

El modelo ER v1.2 fue diseñado, documentado e implementado en SQLite. La fuente estructurada oficial del modelo es:

`data/modelo_er_green_gold.json`

Documentación complementaria en `docs/`:
- Diccionario de datos y relaciones.
- Diagrama Mermaid (`.mmd`).
- Diagrama en PNG.
- Diagrama en SVG.

El modelo contiene 21 entidades.

### 7.1 Usuarios

`USUARIOS`

- Identidad individual.
- Nombre.
- Código o identificador.
- Rol.
- Estado activo/inactivo.

Los roles utilizados en las restricciones actuales incluyen `ADMINISTRADOR`, `OPERADOR_OPERACIONES` y `PROMOTOR`.

Las excepciones comerciales de inventario o cantidades mínimas solo pueden ser autorizadas por usuarios con rol `ADMINISTRADOR` u `OPERADOR_OPERACIONES`, según las restricciones actuales del esquema.

### 7.2 Clientes

`CLIENTES`

- Cada cliente tiene un registro permanente.
- Cada cliente tiene un código único propio.
- Los datos de contacto y dirección se conservan en su registro.
- Un pedido puede tener `cliente_id = NULL` mientras el cliente no esté confirmado.
- El pedido conserva una fotografía de los datos originales del cliente para mantener trazabilidad.

No crear registros duplicados de clientes sin una política de identificación y consolidación aprobada.

### 7.3 Proveedores

`PROVEEDORES`

- Los proveedores registrados suministran exclusivamente productos aliados.
- No se consideran proveedores de materias primas ni de insumos para productos propios en este modelo.
- Cada SKU aliado puede tener como máximo un proveedor activo a la vez.
- Se conserva el historial de asignaciones y cambios de proveedor mediante `PRODUCTO_PROVEEDOR`.

### 7.4 Familias de productos

`FAMILIAS_PRODUCTO`

- Agrupan productos relacionados.
- Una familia puede tener varios SKU.
- Cada SKU pertenece a una sola familia.
- Compartir familia no implica compartir inventario, precio ni modalidades de venta.

### 7.5 Productos y SKU

`PRODUCTOS`

Cada registro representa un SKU único y permanente, asignado por Green Gold.

Campos conceptuales:
- SKU único.
- Familia.
- Nombre comercial.
- Tipo de producto: `PROPIO` o `ALIADO`.
- Unidad de inventario.
- Cantidad mínima.
- Estado.

Reglas:

- No inventar ni deducir SKU.
- No generar SKU automáticamente a partir del nombre.
- Cada variante comercial que necesite inventario independiente debe tener su propio SKU.
- Los productos propios y aliados pueden pertenecer a la misma familia.
- Cada SKU mantiene su inventario independiente.

Ejemplo conceptual: panceta entera y tocineta rebanada pueden ser SKU diferentes si Green Gold así los define.

### 7.6 Modalidades de venta

`MODALIDADES_VENTA`

- Cada SKU tiene sus propias modalidades de venta permitidas.
- La unidad de inventario se mantiene separada de las unidades de venta.
- No se realizan conversiones automáticas.
- No se inventan equivalencias.
- Si una modalidad de venta no puede convertirse de forma segura a la unidad de inventario, la línea requiere revisión operativa antes de comprometer inventario.
- El operador puede documentar procesamiento o aclaraciones en observaciones.

No existe un proceso automático de transformación de un SKU en otro. Las operaciones de procesamiento no generan movimientos automáticos entre productos.

### 7.7 Condiciones de precio

`CONDICIONES_PRECIO`

El modelo permite registrar condiciones de precio por producto, incluyendo:

- Tipo de condición: mayorista, público o combo.
- Precio en COP.
- Vigencia inicial.
- Vigencia final.
- Estado.

Los cambios de precio deben conservar el historial.

Los productos aliados pueden tener:
- Precio público cuando se venden independientemente.
- Precio asociado cuando forman parte de un combo elegible.

Los precios asociados requieren una relación comercial explícita. No cualquier producto propio habilita el precio de combo.

### 7.8 Reglas de descuento

`REGLAS_DESCUENTO`

Cada SKU puede tener tres reglas independientes:

1. `ETIQUETA_EMPAQUE`
2. `PIEZA_COMPLETA`
3. `VOLUMEN`

Cada regla permite configurar:
- Habilitación.
- Porcentaje.
- Condiciones de elegibilidad.
- Umbrales de volumen cuando corresponda.
- Vigencia.

Reglas comerciales:

- Los descuentos se suman directamente.
- Se aplican por línea de producto.
- El máximo acumulado permitido es 8%.
- Los porcentajes y condiciones varían por SKU.
- No todos los productos admiten todos los descuentos.
- El servidor valida elegibilidad y calcula los descuentos.
- Nunca confiar en porcentajes enviados por Gemini ni por formularios.

**Estado técnico:** SQLite limita cada porcentaje individual a un máximo de 8%. La suma acumulada de las tres reglas y su elegibilidad conjunta todavía deben validarse en el futuro motor de precios. La restricción individual no equivale a garantizar el límite acumulado.

### 7.9 Combos

`REGLAS_COMBO` y `DETALLE_COMBO`

El modelo permite definir explícitamente:
- Producto aliado.
- Productos propios requeridos.
- Cantidades o condiciones de elegibilidad.
- Vigencia.
- Estado.
- Precio asociado mediante las condiciones de precio correspondientes.

No se han inventado composiciones ni cantidades mínimas de combos.

Las restricciones SQLite y triggers verifican que:
- El producto asociado como aliado sea realmente `ALIADO`.
- Los productos requeridos en el combo sean `PROPIO`.
- No se pueda cambiar el tipo de un producto si queda referenciado en esas relaciones de combo.

### 7.10 Almacenes e inventario

`ALMACENES` e `INVENTARIO`

- El modelo permite registrar uno o varios almacenes.
- El inventario se identifica por producto y almacén.
- La clave primaria de `INVENTARIO` es compuesta: `(producto_id, almacen_id)`.
- Cada SKU mantiene existencia independiente.

Campos principales:
- Existencia física.
- Cantidad reservada.

Disponibilidad:

`disponible = existencia_fisica - cantidad_reservada`

Restricciones actuales:
- Existencia física no negativa.
- Cantidad reservada no negativa.
- Cantidad reservada no superior a existencia física.

No confundir existencia física, reserva, compromiso pendiente de reposición y despacho.

### 7.11 Pedidos

`PEDIDOS`

Información general:
- ID.
- Cliente opcional hasta confirmar.
- Datos originales del cliente en fotografía histórica.
- Promotor.
- Fecha de pedido.
- Fecha de entrega.
- Dirección.
- Modalidad de entrega.
- Método de pago.
- Estado.
- Notas.

Los estados definitivos y sus transiciones deben validarse con Green Gold.

La moneda de referencia comercial es COP. Los pagos podrán realizarse en COP, USD o VES.

### 7.12 Detalle de pedido

`DETALLE_PEDIDO`

Cada producto del pedido tiene una línea propia.

Contempla:
- Pedido.
- Producto y SKU.
- Cantidad solicitada.
- Unidad solicitada.
- Cantidad preparada y despachada.
- Información de modalidad y presentación.
- Cantidad aprobada para inventario, cuando sea posible determinarla.
- Precio unitario original en COP.
- Descuento por etiqueta.
- Descuento por pieza completa.
- Descuento por volumen.
- Porcentaje total aplicado.
- Precio unitario final en COP.
- Subtotal final en COP.
- Condición de precio aplicada.

**Fotografía económica histórica:**

Al confirmar el pedido se deben conservar las condiciones económicas utilizadas. Los cambios posteriores en catálogo, precios o descuentos no deben modificar pedidos históricos.

### 7.13 Excepciones

`EXCEPCIONES_PEDIDO`

Registra excepciones como:
- Cantidad inferior al mínimo comercial.
- Inventario insuficiente.
- Otras excepciones autorizadas.

Contempla:
- Cantidad solicitada.
- Cantidad disponible.
- Cantidad autorizada.
- Cantidad faltante.
- Motivo.
- Usuario que autoriza.
- Fecha y hora.

Las restricciones actuales impiden que un usuario con rol `PROMOTOR` autorice excepciones.

La excepción no modifica la cantidad originalmente solicitada.

### 7.14 Compromisos de inventario

`COMPROMISOS_INVENTARIO`

Cada línea de pedido puede tener como máximo un compromiso.

Se distinguen:
- Cantidad aprobada.
- Cantidad reservada.
- Cantidad pendiente de reposición.
- Cantidad despachada.
- Estado.

Las cantidades reservadas corresponden a inventario físico. Las cantidades pendientes de reposición no son reservas físicas.

La consistencia agregada entre compromisos y saldos de inventario debe garantizarse mediante el futuro servicio transaccional de inventario.

### 7.15 Movimientos de inventario

`MOVIMIENTOS_INVENTARIO`

Registro de movimientos de inventario, entre ellos:
- `ENTRADA`
- `RESERVA_PEDIDO`
- `LIBERACION_RESERVA`
- `ASIGNACION_REPOSICION`
- `DESPACHO`
- `DEVOLUCION_FISICA`
- `AJUSTE_AUTORIZADO`
- `REVERSO_RESERVA_CANCELACION`

Los movimientos son append-only: no se actualizan ni eliminan.

Una reserva no reduce la existencia física. El despacho sí representa una salida física.

No implementar transformaciones automáticas entre SKU.

### 7.16 Tasas de cambio

`TASAS_CAMBIO`

- Tasas ingresadas manualmente.
- Monedas extranjeras contempladas: USD y VES.
- Moneda de referencia: COP.
- Se conserva la tasa utilizada en cada pago.

La convención de cotización, precisión, redondeo y vigencia todavía debe confirmarse.

### 7.17 Pagos

`PAGOS`

El modelo permite:
- Varios pagos por pedido.
- Pagos parciales.
- Pagos en distintas monedas.
- Importe recibido.
- Moneda.
- Tasa de cambio aplicada.
- Equivalente en COP.
- Fecha y hora.
- Referencia histórica de la tasa.

No implementar cálculos monetarios definitivos hasta aprobar la precisión, el redondeo y la convención de tasas.

### 7.18 Historial

`HISTORIAL`

Registro de solo adición.

Debe registrar:
- Usuario responsable.
- Entidad afectada.
- Acción.
- Fecha y hora.
- Nota.

Los eventos anteriores no se sobrescriben ni eliminan.

### 7.19 Reglas técnicas del modelo

- IDs únicos.
- Relaciones mediante claves foráneas.
- Integridad referencial activada por conexión.
- SKU único y permanente.
- Inventario con clave primaria compuesta.
- Pedido y detalle deberán guardarse en una sola transacción.
- Evitar pedidos duplicados.
- Los cambios económicos no deben modificar pedidos históricos.
- No inventar conversiones entre unidades.
- No realizar transformaciones automáticas entre SKU.
- Mantener separados inventario físico, reservas, reposición pendiente y despacho.

### 7.20 Evolución planificada a v1.3.0 [APROBADO S6.0 — NO IMPLEMENTADO]

Para S6 se aprobó consolidar en una **única migración `1.3.0`** (sin implementar en S6.0):

- **Mensajería y extracciones:** `MENSAJES_RECIBIDOS` (conservando `texto_original` inmutable y selección vigente) y `EXTRACCIONES` (inmutables, append-only), más `PEDIDOS.extraccion_id` (`NULL` para pedidos históricos).
- **Identidad, autenticación y vinculaciones:** `PROMOTORES`, ampliación de `USUARIOS` (credenciales con hash seguro y asociación opcional a promotor, nunca contraseñas en texto plano), `SESIONES` persistidas en SQLite, `CUENTAS_EXTERNAS_PROMOTOR` (WhatsApp y Telegram independientes, con última validación y próxima revalidación) y configuración del sistema (días de revalidación).
- **Integridad y trazabilidad:** triggers para garantizar pertenencia de extracción al mensaje (FK compuesta + `BEFORE INSERT`/`BEFORE UPDATE`), terna coherente de selección (`extraccion_seleccionada_id`, `seleccionada_por_usuario_id`, `fecha_seleccion`), prohibición de seleccionar extracciones fallidas o por usuarios inactivos/no autorizados, distinción entre **extracción vigente del mensaje** (`MENSAJES_RECIBIDOS.extraccion_seleccionada_id`, cambiable al reprocesar) y **extracción de origen del pedido** (`PEDIDOS.extraccion_id`, permanente e inmutable tras el registro), registro de pedidos nuevos únicamente desde extracción vigente `EXITOSA` del mismo promotor dentro de transacción, protección en `PEDIDOS` ante `UPDATE OF extraccion_id, promotor_codigo` que prohíbe modificar/eliminar `extraccion_id` asignado y garantiza su correspondencia histórica con el promotor del mensaje de origen sin exigir que siga siendo la extracción vigente (preservando compatibilidad de pedidos históricos v1.2 con `extraccion_id = NULL`), inmutabilidad de `texto_original` y `EXTRACCIONES`, y registro obligatorio en `HISTORIAL`.
- **Pendiente de verificación/incorporación documental en v1.3:** actualizar los diagramas y diccionario de datos en `docs/` (actualmente en v1.2) y generar/actualizar `data/modelo_er_green_gold.json` (actualmente ausente en el repositorio).

## 8. Tecnología y estructura del proyecto

### [IMPLEMENTADO]

- Node.js v26.15.0.
- ES Modules.
- `@google/genai`.
- `dotenv`.
- Zod.
- `node:test` y `node:assert`.
- `node:sqlite` nativo de Node.js (`DatabaseSync`).
- Git.
- VS Code.
- Google Antigravity.
- SQLite en modo WAL para bases de datos en archivo.

No se instaló `better-sqlite3`: la persistencia utiliza el módulo nativo `node:sqlite`.

### Estructura conocida

- `src/config.js`
- `src/gemini.js`
- `src/prompt.js`
- `src/extract.js`
- `src/validar.js`
- `src/evaluar.js`
- `src/cache.js`
- `src/reintentos.js`
- `db/conexion.js`
- `db/esquema.js`
- `db/migraciones.js`
- `db/transacciones.js`
- `db/repositorios/` (`clientes.js`, `usuarios.js`, `familias.js`, `productos.js`, `modalidades.js`, `proveedores.js`, `precios.js`, `descuentos.js`, `combos.js`, `pedidos.js`, `excepciones.js`, `inventario.js`, `pagos.js`, `tasas-cambio.js`, `historial.js`)
- `data/cases.json`
- `data/modelo_er_green_gold.json`
- `test/cases.test.js`
- `test/evaluar.test.js`
- `test/integracion-evaluador.test.js`
- `test/cache.test.js`
- `test/reintentos.test.js`
- `test/db-esquema.test.js`
- `test/db-transacciones.test.js`
- `test/db-repositorios-maestros.test.js`
- `test/db-repositorios-operativos.test.js`
- `test/extract.test.js`
- `test/probar-prompt.js`
- `test/probar-validar.js`
- `test/probar-extract.js`
- `docs/` (documentación y diagramas del modelo)

### 8.1 Persistencia SQLite [IMPLEMENTADO]

Archivos:

- `db/conexion.js`: apertura de conexiones, `PRAGMA foreign_keys = ON`, `busy_timeout`, modo WAL e integridad.
- `db/esquema.js`: versión del esquema `1.2.0`, las 21 entidades, DDL, restricciones, índices y triggers.
- `db/migraciones.js`: inicialización y migraciones transaccionales.
- `db/transacciones.js`: `ejecutarTransaccion(db, fn)` síncrono con soporte de `SAVEPOINT` para anidamiento.
- `db/repositorios/`: 15 repositorios síncronos con conexión compartida inyectada (`crearRepositorio*(db)`), sin lógica comercial ni transacciones internas.
  - **Contrato de booleanos (`node:sqlite`):** los campos booleanos en SQLite (`activo`, `activa`, `habilitado`, `requiere_revision_operativa`) se almacenan y devuelven como `0` o `1` (`INTEGER`), por lo que el contrato de creación y actualización espera `0` o `1` (garantizando compatibilidad con `engines.node >= 22.0.0`). Los filtros de consulta en `listar(...)` admiten tanto `true`/`false` como `1`/`0`.
- `test/db-esquema.test.js`, `test/db-transacciones.test.js`, `test/db-repositorios-maestros.test.js`, `test/db-repositorios-operativos.test.js`: pruebas de integridad del modelo, transacciones y repositorios.

Configuración:
- Ruta prevista: `data/green_gold.sqlite`.
- Tabla auxiliar de control de versiones: `ESQUEMA_MIGRACIONES`.
- Las migraciones utilizan transacciones y rollback.
- No se sobrescriben ni eliminan datos existentes de forma destructiva.
- Las conexiones activan claves foráneas.
- Los archivos SQLite y auxiliares WAL/SHM están excluidos de Git mediante `.gitignore`.

### 8.2 Integridad implementada en SQLite

- Claves primarias y foráneas.
- Unicidad de SKU.
- Clave primaria compuesta de inventario.
- Un proveedor activo como máximo por SKU aliado.
- Restricciones para impedir proveedores en productos propios.
- Restricciones de tipos de producto en combos.
- Protección contra cambios de tipo que invaliden referencias de combos.
- Restricciones de rol para autorización de excepciones.
- Restricciones de inventario no negativo y reservas dentro de existencia física.
- Compromiso único por línea de pedido.
- Historial y movimientos append-only.
- Índices de consulta.
- Migraciones versionadas e idempotentes.

### 8.3 Reglas pendientes de implementar en servicios

El esquema de base de datos no constituye por sí solo toda la lógica de negocio.

Quedan para futuras sesiones:
- Motor de precios y descuentos.
- Validación acumulada del máximo del 8%.
- Elegibilidad y umbrales de descuentos.
- Validación de mínimos comerciales.
- Gestión transaccional de inventario y compromisos.
- Reserva y liberación de inventario.
- Despachos y movimientos físicos.
- Conversión monetaria y redondeos.
- Procesamiento de pagos.
- Gestión de pedidos y sus estados.

### 8.4 API Express e integración SQLite (S6.1–S6.2) [IMPLEMENTADO]

Archivos en `apps/api/src/`:

- `configuracion/index.js`: configuración centralizada con Zod (`NODE_ENV`, `PORT`, `API_HOST`, `API_JSON_LIMITE`, `DB_PATH` con valor por defecto `CONFIG.db.ruta`).
- `servicios/base-datos.js`: gestión del ciclo de vida de SQLite sobre `db/conexion.js` y `db/migraciones.js`:
  - `inicializarConexionBaseDatos`: abre la base de datos, ejecuta `inicializarBaseDatos(db)` y verifica integridad con `verificarIntegridad(db)`, cerrando el descriptor si falla algún paso.
  - `inicializarBaseDatosApi`, `obtenerConexionCompartida` y `cerrarBaseDatosApi`: mantienen una única instancia compartida por proceso con cierre idempotente.
  - `verificarSaludBaseDatos`: ejecuta `SELECT 1 AS ok;` para comprobar disponibilidad real sin invocar a Gemini.
- `app.js`: `crearApp({ config, db, configurarRutasExtra })` desacoplada del arranque HTTP, sin efectos secundarios al importar.
- `rutas/index.js` y `controladores/salud.js`: ruta `GET /api/health` que comprueba la conexión SQLite cuando está inyectada (`200` con `baseDatos.estado = "disponible"`, o `503` con `estado = "degradado"` y `baseDatos.estado = "no_disponible"` sin exponer rutas ni detalles internos).
- `middleware/errores.js`: manejo de rutas inexistentes (`404`) y errores centralizados (`400` JSON inválido, `500` genérico sin trazas).
- `servidor.js`: `iniciarServidor` inicializa SQLite antes de escuchar en HTTP, inyecta la conexión compartida en `crearApp`, cierra la conexión ante fallos de arranque del servidor y ejecuta cierre ordenado e idempotente ante `SIGINT` y `SIGTERM` esperando el cierre del servidor HTTP antes de cerrar SQLite.

Pruebas automatizadas de la API:

- `test/api.test.js`: estructura inicial de la API Express (6 pruebas).
- `test/api-sqlite.test.js`: integración Express + SQLite, reutilización de conexión compartida, `/api/health` disponible y no disponible, fallo de inicialización sin levantar HTTP y cierre ordenado con bases temporales aisladas (6 pruebas).

### Arquitectura prevista

Separar:
- Lógica de extracción.
- Validaciones.
- Motor de precios y descuentos.
- Reglas de combos.
- Servicio de inventario.
- Almacenamiento.
- Interfaz.

SQLite será la fuente de verdad transaccional del MVP. Google Sheets podrá servir para administración inicial y sincronización controlada de catálogo e inventario.

Google Docs no es un sistema transaccional.

### Arquitectura objetivo S6 [APROBADO S6.0 — NO IMPLEMENTADO]

- **Estructura de carpetas:** conservar `src/` (agente) y `db/` (persistencia) en la raíz, e incorporar `apps/api` (backend Express) y `apps/web` (frontend React + Vite).
- **Canales unificados:** la interfaz web SPA, WhatsApp y Telegram compartirán una única implementación del agente (`src/`), la misma API y la misma base de datos SQLite. Los conectores reales de WhatsApp y Telegram quedan diferidos para fases posteriores a S6 inicial.
- **Seguridad y despliegue local [PROPUESTO — PENDIENTE DE IMPLEMENTACIÓN EN S6.3] (D1, D7–D10, C1–C7):** contraseñas con `crypto.scrypt` asíncrono nativo de Node.js (`N=32768, r=8, p=1, keylen=64, maxmem=64MiB`) acotado por semáforo de concurrencia y cola máxima para evitar saturación de memoria; sesiones persistidas en SQLite guardando únicamente el hash SHA-256 del token opaco; cookies `HttpOnly`, `SameSite=Lax`, `Path=/` y `Secure` en producción; validación CSRF estricta (`Origin`/`Referer` obligatorio en toda mutación autenticada por cookie —`POST`, `PUT`, `PATCH`, `DELETE`, con o sin cuerpo—, sin bypass por ausencia de cabeceras en `development` ni `production`, manteniendo excepción controlada únicamente bajo `NODE_ENV=test` para pruebas automatizadas; y exigencia de `Content-Type: application/json` en toda mutación con cuerpo, incluido `DELETE`, o rechazo si la ruta `DELETE` define contrato sin cuerpo); conservación de usuarios existentes sin credenciales web; creación del primer administrador mediante `npm run crear-admin`; proxy de Vite en desarrollo hacia Express (sin CORS abierto, mismo origen lógico en producción); y política de proyección explícita de columnas para `PROMOTOR` en `CLIENTES` y `PRODUCTOS` (solo registros activos) pendiente de implementación en los endpoints del backend.

## 9. Plan de trabajo

Ritmo: dos sesiones de dos horas por semana.

| Sesión | Enfoque | Entregable | Estado |
|---|---|---|---|
| S1 | Entorno y SPEC inicial | SPEC aprobado | COMPLETADA |
| S2 | Prompt y extracción para promotores | Extractor y set sintético | COMPLETADA |
| S3 | Evaluación, caché y reintentos | Evaluador y pruebas | COMPLETADA |
| S4 | Modelo de datos ampliado e implementación SQLite | Modelo ER, diccionario, DDL, migraciones y pruebas | COMPLETADA (en `main`) |
| S5 | Capa de persistencia SQLite (repositorios y transacciones) | 15 repositorios, transacciones y pruebas aprobadas (`108/108`) | COMPLETADA (en `main`) |
| S6.0 | Auditoría final, arquitectura, contratos REST y cierre documental | Diseño S6 y actualización de `SPEC.md` y `CONTEXT.md` (sin código) | EN CIERRE |
| S6.1 | Esqueleto de `apps/api` (Express, Zod, `/api/health`, errores, cierre ordenado) | API base probada (`114/114`) | COMPLETADA (en `S6`) |
| S6.2 | Integración de Express con SQLite (ciclo de vida, conexión compartida, salud y cierre) | API integrada con SQLite (`120/120`) | COMPLETADA |
| S6.3 | Migración `1.3.0`, autenticación, sesiones, CSRF, roles y proyecciones | Auth y RBAC probados (`130/130`) | COMPLETADA |
| S6.4 | Integración extractor + idempotencia (`1.3.1`) + pedidos + SPA React/Vite | Flujo completo SPA → API → Extractor → Pedidos | COMPLETADA (en rama `S6.4`) |
| S6.5 | Arranque unificado (`npm run dev:demo`) y módulos de administración SPA/API | Usuarios, Promotores, Clientes y Productos | COMPLETADA (en rama `S6.4`) |
| S7 | Trazabilidad e historial operativo | Flujo con historial completo | PENDIENTE |
| S8 | Indicadores SQL y exportación CSV | Reporte y retrospectiva | PENDIENTE |
| S9 (opcional) | Interfaz sobre Sheets: Apps Script o AppSheet | Vista de pedidos y formulario | PENDIENTE |

### Estado de S4

- [x] Modelo ER v1.2 definido.
- [x] Diccionario de datos.
- [x] JSON estructurado del modelo en `data/modelo_er_green_gold.json`.
- [x] Diagrama Mermaid.
- [x] Diagrama PNG y SVG.
- [x] 21 tablas SQLite implementadas.
- [x] Tabla auxiliar de migraciones.
- [x] Claves foráneas y restricciones.
- [x] Índices y triggers.
- [x] Protección de historial y movimientos.
- [x] Protección de tipos de producto en combos.
- [x] Pruebas de integridad y migraciones.
- [x] Auditoría de implementación.
- [x] Correcciones posteriores a auditoría.
- [x] 89 pruebas automatizadas aprobadas.
- [ ] Commit de S4.
- [ ] Merge de S4 a `main`, si corresponde al flujo acordado.

**Estado Git al último informe:**
- Rama actual: `S4`.
- Modificados: `.gitignore`, `src/config.js`.
- Eliminación registrada: `docs/modelo_er_green_gold_v1_2.json` (el JSON oficial existe en `data/modelo_er_green_gold.json`; confirmar que el traslado fue intencional).
- Sin seguimiento: `src/db/` y `test/db-esquema.test.js`.
- No se ha creado commit ni realizado merge.

Antes del commit, inspeccionar tanto archivos modificados como archivos sin seguimiento. No asumir que `git diff` muestra estos últimos.

### Validación de S4

Último resultado informado por Antigravity:

- `npm test`: **89/89 pruebas aprobadas**.
- 7 suites.
- 0 fallidas.
- 0 omitidas.
- `node --check`: sin errores en los archivos modificados.
- Integridad SQLite verificada mediante `PRAGMA integrity_check` y `PRAGMA foreign_key_check`.
- Sin llamadas a Gemini durante las pruebas de SQLite.

El resultado de las pruebas debe volver a verificarse antes de realizar el commit.

### Indicadores previstos para S8

- Pedidos por promotor.
- Pendientes de preparación.
- Solicitado vs. despachado.
- Acciones por operador.
- Tiempo medio de preparación.

## 10. Fuera del alcance del MVP

- Reservas automáticas avanzadas de inventario.
- Morosidad.
- Autenticación real en S1–S5 (incorporada en S6 a nivel local con Express + SQLite; conectores reales de WhatsApp y Telegram quedan fuera de S6 inicial).
- Máquinas de estado completas por dimensión.
- Despliegue.
- Power BI publicado.
- Orquestación con n8n o LangGraph.js.
- Automatización completa de pagos.
- Sincronización bidireccional avanzada de Google Sheets.
- Producción y transformación automática entre SKU.

## 11. Criterios de calidad

- No inventar información: productos, SKU, precios, descuentos, combos ni tasas de cambio.
- Validar toda salida de Gemini.
- Mantener promotor distinto de cliente.
- Mantener identidades individuales y roles separados.
- Identificar a quien realiza cada acción.
- Registrar historial inmutable.
- Distinguir aprobado, despachado y pagado.
- Permitir despacho parcial.
- Calcular precios y descuentos exclusivamente en el servidor.
- No confiar en valores económicos enviados por Gemini o formularios.
- No superar el 8% de descuento acumulado por línea de producto.
- Mantener las condiciones económicas históricas de cada pedido.
- Proteger credenciales y datos personales.
- Enviar exclusivamente datos sintéticos a Gemini.
- Medir precisión con casos de prueba antes de afirmar que el extractor funciona correctamente.
- Mantener las reservas dentro de la existencia física.
- No convertir unidades sin equivalencia explícita aprobada.
- No generar movimientos automáticos entre SKU.
- No permitir que excepciones generen inventario físico ficticio.
- No permitir modificaciones ni eliminaciones de eventos históricos.

## 12. Decisiones pendientes con Green Gold

### 12.1 Comerciales

- Composición exacta y cantidades mínimas de los combos aliados.
- Fuente y convención de tasas de cambio COP/USD y COP/VES.
- Precisión y redondeo de importes monetarios.
- Momento de fijación de la tasa para cada operación.
- Reglas detalladas y umbrales de volumen por producto.
- Modalidades de venta permitidas para cada SKU.
- Porcentajes definitivos de descuento por producto.
- Condiciones exactas de elegibilidad de los tres descuentos.
- Política para sumar descuentos y validar el máximo del 8%.
- Tratamiento de cantidades inferiores al mínimo comercial.
- Tratamiento de pagos parciales y pagos en varias monedas.

### 12.2 Inventario y operación

- Procedimiento cuando la unidad de venta no tiene equivalencia segura con la unidad de inventario.
- Estructura de observaciones operativas para procesamiento o aclaraciones.
- Registro de entradas físicas y reposiciones.
- Tratamiento de cancelaciones parciales.
- Tratamiento de devoluciones físicas.
- Reglas para compromisos pendientes de reposición.
- Quién puede aprobar pedidos.
- Quién puede autorizar excepciones comerciales y operativas.
- Quién puede cancelar o corregir despachos.
- Qué significa exactamente "despachado" y qué evidencia se requiere.
- Estados definitivos de pedidos.

### 12.3 Datos maestros

- Procedimiento para identificar clientes duplicados.
- Procedimiento para fusionar registros de clientes.
- Catálogo definitivo de unidades.
- Catálogo definitivo de modalidades de venta.
- Catálogo inicial de productos y SKU.
- Asignación inicial de almacenes.

## 13. Instrucciones para la IA que trabaje en este repositorio

**Rol:** tutor y arquitecto de software (Node.js, Gemini, bases de datos, operaciones y BI) para un estudiante con JavaScript intermedio y Python básico.

1. Leer el repositorio y este archivo antes de proponer cambios.
2. No asumir que lo propuesto ya existe; distinguir hechos, propuestas y decisiones pendientes.
3. Respetar la arquitectura existente cuando sea adecuada.
4. Explicar antes de implementar; pedir autorización antes de modificar archivos.
5. Trabajar en la rama de la sesión; un entregable por vez; esperar confirmación.
6. Entregar fragmentos o diffs, no reescrituras completas, salvo que se pidan.
7. Mantener separadas IA, reglas de negocio y decisiones humanas.
8. No proponer servicios de pago ni despliegues. No pedir ni mostrar API keys.
9. No inventar reglas comerciales ni completar decisiones pendientes por cuenta propia.
10. Mantener el alcance de cada sesión y no adelantar implementación sin aprobación.
11. Utilizar `node:sqlite` nativo de Node.js v26.15.0 para la persistencia existente. No sustituirlo por `better-sqlite3` sin una razón técnica justificada y autorización.
12. No modificar el JSON oficial del modelo ni el diccionario de datos para resolver diferencias de implementación sin autorización.
13. Mantener pruebas automatizadas con `node:test`. No consumir cuota de Gemini en pruebas ordinarias.
14. No hacer commit, merge, cambio de rama ni operaciones destructivas sin autorización.
15. Revisar también los archivos sin seguimiento de Git, no solo el resultado de `git diff`.
16. No implementar conversiones de unidades, tasas, redondeos, reglas de combos ni excepciones comerciales que estén pendientes de decisión.

**Prioridad inmediata:** cerrar formalmente S6.0 mediante revisión y aprobación de la actualización documental (`SPEC.md` y `CONTEXT.md`), antes de iniciar la implementación de S6.1 (esqueleto de `apps/api`) y S6.2 (migración `1.3.0`).