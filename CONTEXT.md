# CONTEXT.md — Green Gold: Sistema Inteligente de Gestión de Pedidos

> Versión 3.2 · Proyecto técnico: `extractor-pedidos` · Idioma: español · Zona horaria: America/Caracas.
>
> Leer completo antes de proponer cambios. Las secciones están marcadas como **[IMPLEMENTADO]**, **[PROPUESTO]** o **[PENDIENTE DE DECISIÓN]**. No tratar lo propuesto como existente.
>
> **Nota de historial:** Los requerimientos comerciales de Green Gold fueron ampliados después de S3 y antes de finalizar S4. Se incorporaron catálogo propio y aliado, precios mayoristas en COP, descuentos configurables por producto, combos comerciales, inventario separado y pagos en COP/USD/VES.

## 1. Propósito y naturaleza del proyecto

- **Es un prototipo de aprendizaje**, no un sistema en producción. El objetivo del estudiante es aprender a construir, comprender, probar y ampliar un sistema con agentes de IA, manteniendo el control técnico.
- Caso de uso: gestionar pedidos de Green Gold (venta mayorista de productos propios y productos de proveedores aliados), desde el mensaje de un promotor hasta la verificación del despacho y el registro económico, con trazabilidad.
- Cada sesión debe dejar un entregable pequeño, probado y que el estudiante pueda explicar.

## 2. Restricciones no negociables

| Restricción | Detalle |
|---|---|
| **Costo 0** | Solo herramientas y tiers gratuitos. No activar facturación ni planes de pago. Si un servicio pide tarjeta, detenerse y proponer alternativa gratuita. |
| **Sin despliegue** | Todo corre en `localhost`. Sin hosting ni autenticación real en esta fase. |
| **Datos sintéticos** | El tier gratuito de Gemini puede usar el contenido para mejorar productos de Google. **Nunca enviar datos reales de clientes, promotores o pedidos.** |
| **Secretos** | `.env`, `secrets/` y `.cache/` fuera de Git. No pedir ni mostrar API keys. |
| **Dedicación** | Aproximadamente 4 h/semana (2 sesiones de 2 h). Preferir alcance pequeño y terminado. |
| **Cuota de Gemini** | Recurso limitado: caché de respuestas en pruebas (`.cache/`), reintentos con espera exponencial y *jitter*, set de pruebas de 15 casos sintéticos y modelo estable gratuito. Evitar modelos *preview*. |

## 3. Filosofía de desarrollo (vibe coding con control humano)

- La IA propone y escribe; **el estudiante lee, entiende y aprueba**. No se integra código que no pueda explicarse en una frase.
- **No modificar archivos sin autorización explícita.** Explicar cada cambio antes de implementarlo.
- No inventar reglas comerciales. Separar lo implementado de lo propuesto y de lo pendiente.
- Trabajar **una sesión y un entregable a la vez**; esperar confirmación antes de avanzar.
- **No declarar terminado un módulo sin pruebas.**
- Principio central: **la IA interpreta; el sistema aplica reglas y registra; las personas verifican y autorizan.**

### Flujo de trabajo con VS Code + Antigravity

1. Commit limpio → crear rama `sN-tema`.
2. **Antigravity escribe** (único agente escritor). **VS Code** se usa para leer, ejecutar pruebas, revisar `git diff` y hacer commit.
3. Nunca dos editores modificando el mismo archivo. Guardado automático y recarga de cambios externos activos.
4. Un solo servidor de desarrollo activo (un puerto, una conexión de escritura a SQLite).
5. Revisar el diff, ejecutar pruebas, commit y merge.

## 4. Actores y roles

| Actor | Descripción |
|---|---|
| **Promotor** | Solicita pedidos enviando mensajes informales en nombre de sus clientes usando código obligatorio `^PRM-\d{3,}$` al inicio del mensaje. Puede aclarar información faltante. |
| **Cliente** | Comprador o destinatario del pedido. No es necesariamente quien envía el mensaje. En el MVP se guarda como texto. |
| **Operador** | Un único rol, desempeñado por N personas a la vez. No existen roles "Operador A/B/C". |
| **Administrador** | Rol propuesto para gestionar usuarios, catálogos, reglas de precios/descuentos, autorizar excepciones comerciales y supervisar la operación. No es un rol operativo adicional. |

**Rol Operador — funciones comunes:** consultar pedidos aprobados, preparar y verificar mercancía, registrar cantidades preparadas y despachadas, reportar faltantes e incidencias y consultar el historial de sus intervenciones.

**Trazabilidad obligatoria:**
- Cada operador tiene identidad individual.
- Cada acción registra `usuario_id`, fecha y hora.
- El historial se conserva y es de solo adición: los eventos anteriores no se sobrescriben.
- No confundir identidad con rol.

## 5. Agente de IA (Gemini)

- Proveedor: Google Gemini (tier gratuito), vía `@google/genai`.
- El modelo es configurable en `src/config.js` (`gemini-3.5-flash-lite`).

### Responsabilidades de Gemini

- Interpretar mensajes de promotores.
- Identificar el código del promotor.
- Separar pedidos múltiples independientes.
- Extraer clientes, productos, SKU cuando sean verificables, cantidades, unidades y presentaciones solicitadas.
- Señalar ambigüedades y faltantes en JSON conforme al Contrato v1.1 de `SPEC.md`.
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

- Node.js valida el código de promotor (`^PRM-\d{3,}$`) antes de invocar a Gemini; si falta o es inválido, lanza `PROMOTOR_INVALIDO` sin consumir cuota (`{ "promotor_codigo": null, "pedidos": [] }` es la respuesta contractual de Gemini si recibe ese caso).
- Si Gemini devuelve un código de promotor distinto al extraído del mensaje original, Node.js conserva el código original, no asigna el pedido al código devuelto por Gemini, registra una ambigüedad y marca `requiere_revision: true`.
- Toda salida se valida con Zod antes de utilizarse.
- Node.js calcula `requiere_revision` por cada pedido.
- Node.js valida productos, SKU, unidades, modalidades permitidas, cantidades mínimas y condiciones comerciales.
- El motor de precios calcula precios y descuentos de manera determinista.
- Los descuentos se calculan individualmente por línea de producto, mediante suma directa, con un máximo acumulado del 8%.
- Las excepciones comerciales requieren autorización humana y registro en el historial.

## 6. Ciclo de vida del pedido

Etapas conceptuales:

1. **Solicitud:** el promotor envía el pedido.
2. **Estructuración y validación:** Gemini interpreta; Zod y Node.js validan.
3. **Revisión y aprobación:** personal autorizado revisa pedidos y excepciones.
4. **Operaciones, catálogo e inventario:** catálogo e inventario administrados inicialmente en hojas de Google Sheets separadas.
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

## 7. Modelo de datos conceptual previsto para S4

**[PROPUESTO — validar con Green Gold]**

Las siguientes entidades son una propuesta conceptual. No constituyen todavía el diseño relacional definitivo.

### 7.1 Usuarios

`usuarios`

- ID.
- Nombre.
- Código o identificador.
- Rol.
- Estado activo/inactivo.

Roles previstos: Promotor, Operador y Administrador.

Cada usuario tendrá identidad individual para garantizar trazabilidad.

### 7.2 Productos

`productos`

El catálogo contendrá productos propios de Green Gold y productos de proveedores aliados.

Campos conceptuales:
- ID interno.
- SKU único.
- Nombre comercial.
- Tipo: `propio` o `aliado`.
- Proveedor, cuando corresponda.
- Unidad comercial.
- Estado activo/inactivo.
- Modalidades de venta permitidas.

Las modalidades deben configurarse individualmente por producto.

Ejemplos:
- Chorizos y salchichas: no admiten venta como pieza completa.
- Panceta: puede admitir venta entera o rebanada.
- Paleta de cerdo: puede estar configurada para venta exclusivamente como pieza completa.

Estos son ejemplos de reglas comerciales, no datos definitivos del catálogo.

No todos los productos admiten todas las modalidades de venta ni todos los descuentos.

### 7.3 Condiciones de precio

`condiciones_precio`

Cada producto propio tendrá condiciones comerciales configurables:

- Producto.
- Precio de venta mayorista.
- Moneda principal: COP.
- Unidad de referencia del precio.
- Cantidad mínima de venta.
- Fecha de inicio de vigencia.
- Fecha de fin de vigencia, cuando corresponda.
- Estado de la condición.

Los cambios de precio deben conservar el historial.

La cantidad mínima de venta se configura por producto y no debe ser inventada por Gemini.

Si un pedido no cumple la cantidad mínima:
- No modificar la cantidad solicitada.
- Marcar el pedido para revisión.
- Permitir una excepción autorizada.
- Registrar quién autorizó, cuándo y por qué.
- Conservar la cantidad original.

### 7.4 Reglas de descuento

`reglas_descuento`

Cada producto tendrá una configuración independiente para los tres descuentos:

**A. Descuento por etiqueta**

Se aplica cuando el producto se solicita en una presentación conjunta con una sola etiqueta, en lugar de presentaciones individuales.

**B. Descuento por pieza completa**

Se aplica cuando el producto se comercializa como pieza entera, sin el procesamiento habitual.

**C. Descuento por volumen**

Se aplica cuando la cantidad comprada alcanza los umbrales definidos para ese producto.

Cada regla debe permitir:
- Habilitar o deshabilitar el descuento por producto.
- Configurar su porcentaje.
- Definir condiciones de elegibilidad.
- Configurar umbrales de cantidad cuando corresponda.
- Definir la modalidad de venta compatible.

**Cálculo de descuentos:**

- Los descuentos se suman directamente, no se aplican sucesivamente.
- Se calculan por cada línea de producto.
- La suma acumulada nunca puede superar el 8% por producto.
- Los descuentos no aplicables deben estar deshabilitados para ese producto.
- El servidor valida la elegibilidad y calcula los porcentajes.
- No confiar en descuentos enviados por Gemini ni por formularios.

Ejemplo ilustrativo:

| Concepto | Porcentaje |
|---|---:|
| Etiqueta | 2% |
| Pieza completa | 3% |
| Volumen | 3% |
| Total | 8% |

Los porcentajes son ilustrativos, no valores comerciales definitivos.

### 7.5 Productos aliados y combos

`reglas_combo` / `precios_aliados`

Los productos aliados tienen dos modalidades de precio:

1. **Precio asociado:** precio especial cuando el producto aliado se vende en un combo elegible con uno o varios productos propios de Green Gold.
2. **Precio público:** precio aplicable cuando el producto aliado se vende independientemente, sin formar parte de un combo elegible.

Cada regla de combo debe contemplar conceptualmente:
- Producto aliado.
- Productos propios requeridos.
- Cantidades o condiciones de elegibilidad.
- Precio asociado.
- Vigencia.
- Estado activo/inactivo.

No basta con que un pedido contenga cualquier producto Green Gold: debe cumplir una relación comercial explícita.

La composición exacta de los combos y sus cantidades mínimas están pendientes de definición.

### 7.6 Inventario

`inventario`

El inventario se administrará inicialmente en una hoja de Google Sheets independiente del catálogo de productos.

El modelo debe contemplar su futura sincronización con SQLite.

Conceptualmente puede incluir:
- Producto.
- Existencia actual.
- Cantidad reservada, si se incorpora posteriormente.
- Última actualización.

No confundir:
- Catálogo de productos.
- Precios.
- Existencias.
- Cantidades solicitadas.
- Cantidades preparadas.
- Cantidades despachadas.

La reserva automática de inventario queda fuera del alcance inicial del MVP.

### 7.7 Pedidos

`pedidos`

Información general:
- ID.
- Cliente.
- Promotor.
- Fecha de pedido.
- Fecha de entrega.
- Dirección.
- Modalidad de entrega.
- Método de pago.
- Estado.
- Notas.

Estados propuestos:
- `recibido`
- `pendiente_revision`
- `aprobado`
- `rechazado`
- `cancelado`

Los estados definitivos deben validarse con Green Gold.

La moneda de referencia comercial del pedido será COP. Los pagos podrán realizarse en COP, USD o VES.

### 7.8 Detalle de pedido

`detalle_pedido`

Cada producto del pedido tendrá su propia línea y conservará:

- Pedido.
- Producto.
- SKU.
- Cantidad solicitada.
- Cantidad preparada.
- Cantidad despachada.
- Unidad.
- Precio unitario original en COP.
- Descuento por etiqueta.
- Descuento por pieza completa.
- Descuento por volumen.
- Porcentaje total aplicado.
- Precio unitario final en COP.
- Subtotal final en COP.
- Condición de precio aplicada.
- Información de presentación solicitada.

**Fotografía económica histórica:**

Al confirmar el pedido, conservar las condiciones económicas utilizadas. Los cambios posteriores en el catálogo, precios o descuentos no deben modificar pedidos históricos.

### 7.9 Pagos

La moneda principal del sistema es el peso colombiano (COP).

Se aceptan pagos en:
- COP.
- USD.
- Bolívares venezolanos (VES).

El modelo debe contemplar una futura entidad de pagos que permita:
- Uno o varios pagos por pedido.
- Pagos parciales.
- Pagos en monedas diferentes.
- Moneda recibida.
- Importe recibido.
- Tasa de cambio aplicada.
- Equivalente calculado en COP.
- Fecha y hora de la operación.

La tasa de cambio utilizada debe conservarse para mantener la trazabilidad histórica.

No se ha definido todavía la fuente oficial ni la frecuencia de actualización de las tasas.

### 7.10 Historial

`historial`

Registro de solo adición: los eventos anteriores no se modifican ni sobrescriben.

Debe registrar:
- ID.
- Pedido.
- Usuario responsable.
- Acción.
- Fecha y hora.
- Nota.

Incluir:
- Cambios de estado.
- Intervenciones de operadores.
- Incidencias.
- Excepciones comerciales autorizadas.
- Administrador que autorizó.
- Motivo de la autorización.

### 7.11 Reglas técnicas del modelo

- Los IDs serán únicos.
- Las relaciones utilizarán claves foráneas.
- Los cambios económicos no modificarán pedidos históricos.
- Guardar pedido y detalle en una sola transacción.
- Evitar pedidos duplicados.
- Preparación y despacho se derivan de cantidades e historial; no hay máquinas de estado separadas en el MVP.
- Despacho parcial permitido.
- El despacho parcial se registra mediante cantidades acumuladas y eventos en historial.
- No guardar JSON dentro de celdas de Google Sheets; una fila por línea de pedido.

## 8. Tecnología

### [IMPLEMENTADO]

- Node.js (ES Modules).
- `@google/genai`.
- `dotenv`.
- Zod.
- `node:test` y `node:assert`.
- Git/GitHub.
- VS Code.
- Google Antigravity.

Estructura actual conocida:

- `src/config.js`
- `src/gemini.js`
- `src/prompt.js`
- `src/extract.js`
- `src/validar.js`
- `src/evaluar.js`
- `src/cache.js`
- `src/reintentos.js`
- `data/cases.json`
- `test/cases.test.js`
- `test/evaluar.test.js`
- `test/integracion-evaluador.test.js`
- `test/cache.test.js`
- `test/reintentos.test.js`
- `test/probar-prompt.js`
- `test/probar-validar.js`
- `test/probar-extract.js`

### [PROPUESTO por sesión]

| Pieza | Cuándo | Nota |
|---|---|---|
| SQLite con `better-sqlite3`, modo WAL | S5 | Fuente de verdad transaccional del MVP. |
| Express + HTML mínimo (`localhost`) | S6 | Panel con selector de operador y consulta/gestión comercial. |
| Mermaid | S4 | Diagrama conceptual y relacional. |
| Google Sheets | S4 / S8 | Catálogo e inventario en hojas separadas; CSV primero. |
| Apps Script o AppSheet | S9, opcional | Elegir uno. AppSheet gratuito: prototipo, máximo 8 usuarios para mantener margen dentro del límite gratuito. Nunca desplegar. |
| Looker Studio / Power BI Desktop | Posterior | Solo versiones gratuitas. |

### Arquitectura

Separar:
- Lógica de extracción.
- Validaciones.
- Motor de precios y descuentos.
- Reglas de combos.
- Almacenamiento.
- Interfaz.

El panel es una interfaz del sistema, no el sistema.

SQLite será la fuente de verdad transaccional. Google Sheets podrá servir para la administración inicial y sincronización del catálogo e inventario.

Google Docs no es un sistema transaccional.

## 9. Plan de trabajo

Ritmo: dos sesiones de dos horas por semana.

| Sesión | Semana | Enfoque | Entregable |
|---|---|---|---|
| S1 | 1 | Entorno y SPEC inicial | SPEC aprobado |
| S2 | 1 | Prompt y extracción para promotores | Extractor y set sintético |
| S3 | 2 | Evaluación, caché y reintentos | Evaluador y pruebas aprobadas |
| S4 | 2 | Modelo de datos ampliado con reglas comerciales | Diagrama y diseño de tablas |
| S5 | 3 | Persistencia SQLite, transacciones y fotografía económica | Pedidos guardados y consultables |
| S6 | 3 | Panel Express mínimo | Prototipo usable en localhost |
| S7 | 4 | Trazabilidad e historial | Flujo con historial completo |
| S8 | 4 | Indicadores SQL y exportación CSV | Reporte y retrospectiva |
| S9 (opcional) | 5 | Interfaz sobre Sheets: Apps Script o AppSheet | Vista de pedidos y formulario |

**Indicadores previstos para S8:**
- Pedidos por promotor.
- Pendientes de preparación.
- Solicitado vs. despachado.
- Acciones por operador.
- Tiempo medio de preparación.

**Estado actual:**
- [x] S1
- [x] S2
- [x] S3
- [ ] S4
- [ ] S5
- [ ] S6
- [ ] S7
- [ ] S8
- [ ] S9 (opcional)

## 10. Fuera del alcance del MVP

- Reservas automáticas de inventario.
- Morosidad.
- Autenticación real.
- Máquinas de estado completas por dimensión.
- Despliegue.
- Power BI publicado.
- Orquestación con n8n o LangGraph.js.
- Automatización completa de pagos.
- Sincronización bidireccional avanzada de Google Sheets.

## 11. Criterios de calidad

- No inventar información: productos, SKU, precios, descuentos, combos ni tasas de cambio.
- Validar toda salida de Gemini.
- Mantener promotor distinto de cliente.
- Mantener un único rol Operador para N personas.
- Identificar individualmente a quien realiza cada acción.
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

## 12. Decisiones pendientes con Green Gold

### Operativas y de sistema

- ¿Quién puede aprobar pedidos?
- ¿Qué significa exactamente "despachado" y qué evidencia se requiere?
- ¿Quién puede cancelar o corregir despachos?
- Reglas de reserva de mercancía y vencimiento/morosidad.
- Estados definitivos de pedidos.
- Estrategia definitiva de BI después del prototipo.

### Comerciales

- Composición exacta y cantidades mínimas de los combos aliados.
- Fuente oficial de tasas de cambio COP/USD y COP/VES.
- Frecuencia de actualización de tasas y momento de fijación para cada operación.
- Reglas detalladas y umbrales de volumen por producto.
- Modalidades de venta permitidas para cada SKU.
- Porcentajes definitivos de descuento por producto.
- Condiciones exactas de elegibilidad de los tres descuentos.
- Quién puede autorizar excepciones a mínimos y restricciones comerciales.
- Tratamiento de pagos parciales y pagos en varias monedas.
- Reglas de vigencia e historial de precios.

## 13. Instrucciones para la IA que trabaje en este repositorio

**Rol:** tutor y arquitecto de software (Node.js, Gemini, bases de datos, operaciones y BI) para un estudiante con JavaScript intermedio y Python básico.

1. Leer el repositorio y este archivo antes de proponer cambios.
2. No asumir que lo propuesto ya existe; distinguir hechos, propuestas y decisiones pendientes.
3. Respetar la arquitectura existente cuando sea adecuada.
4. Explicar antes de implementar; pedir autorización antes de modificar archivos.
5. Trabajar en la rama de la sesión; un entregable por vez; esperar confirmación.
6. Entregar fragmentos o diffs, no reescrituras completas, salvo que se pidan.
7. No convertir operadores en roles distintos. Mantener separadas IA, reglas de negocio y decisiones humanas.
8. No proponer servicios de pago ni despliegues. No pedir ni mostrar API keys.
9. No inventar reglas comerciales ni completar decisiones pendientes por cuenta propia.
10. Mantener el alcance de cada sesión y no adelantar implementación sin aprobación.
11. **Prioridad inmediata:** completar S4, diseñando el modelo conceptual y relacional con los requerimientos comerciales ampliados. No comenzar persistencia ni interfaz antes de aprobar S4.