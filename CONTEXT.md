<<<<<<< HEAD
<<<<<<< HEAD
# CONTEXT.md — Green Gold: Sistema Inteligente de Gestión de Pedidos

> Versión 3.0 · Proyecto técnico: `extractor-pedidos` · Idioma: español · Zona horaria: America/Caracas
> Leer completo antes de proponer cambios. Las secciones están marcadas como **[IMPLEMENTADO]**, **[PROPUESTO]** o **[PENDIENTE DE DECISIÓN]**. No tratar lo propuesto como existente.

## 1. Propósito y naturaleza del proyecto

- **Es un prototipo de aprendizaje**, no un sistema en producción. El objetivo del estudiante es aprender a construir, comprender, probar y ampliar un sistema con agentes de IA, manteniendo el control técnico.
- Caso de uso: gestionar pedidos de Green Gold (venta de embutidos), desde el mensaje de un promotor hasta la verificación del despacho, con trazabilidad.
- Cada sesión debe dejar un entregable pequeño, probado y que el estudiante pueda explicar.

## 2. Restricciones no negociables

| Restricción | Detalle |
|---|---|
| **Costo 0** | Solo herramientas y tiers gratuitos. No activar facturación ni planes de pago. Si un servicio pide tarjeta, detenerse y proponer alternativa gratuita |
| **Sin despliegue** | Todo corre en `localhost`. Sin hosting ni autenticación real en esta fase |
| **Datos sintéticos** | El tier gratuito de Gemini puede usar el contenido para mejorar productos de Google. **Nunca enviar datos reales de clientes, promotores o pedidos** |
| **Secretos** | `.env` y `secrets/` fuera de Git. No pedir ni mostrar API keys |
| **Dedicación** | ~4 h/semana (2 sesiones de 2 h). Preferir alcance pequeño y terminado |
| **Cuota de Gemini** | Recurso limitado: caché de respuestas en pruebas, reintentos con espera, set de pruebas de 10–15 casos, modelo estable gratuito (evitar modelos *preview*) |

## 3. Filosofía de desarrollo (vibe coding con control humano)

- La IA propone y escribe; **el estudiante lee, entiende y aprueba**. No se integra código que no pueda explicarse en una frase.
- **No modificar archivos sin autorización explícita.** Explicar cada cambio antes de implementarlo.
- No inventar reglas comerciales. Separar lo implementado de lo propuesto y de lo pendiente.
- Trabajar **una sesión y un entregable a la vez**; esperar confirmación antes de avanzar.
- **No declarar terminado un módulo sin pruebas.**
- Principio central: **la IA interpreta; el sistema aplica reglas y registra; las personas verifican y autorizan.**

### Flujo de trabajo con VS Code + Antigravity (uso simultáneo)

1. Commit limpio → crear rama `sN-tema`.
2. **Antigravity escribe** (único agente escritor). **VS Code** se usa para leer, ejecutar pruebas, revisar `git diff` y hacer commit.
3. Nunca dos editores modificando el mismo archivo. Guardado automático y recarga de cambios externos activos.
4. Un solo servidor de desarrollo activo (un puerto, una conexión de escritura a SQLite).
5. Revisar el diff, ejecutar pruebas, commit, merge.

## 4. Actores y roles

| Actor | Descripción |
|---|---|
| **Promotor** | Solicita pedidos enviando mensajes informales **en nombre de sus clientes**. Puede aclarar información faltante |
| **Cliente** | Comprador o destinatario del pedido. **No es necesariamente quien envía el mensaje.** En el MVP se guarda como texto |
| **Operador** | **Un único rol**, desempeñado por N personas a la vez. No existen roles "Operador A/B/C" |
| **Administrador** | Rol propuesto para usuarios, catálogos y supervisión. No es un rol operativo adicional |

**Rol Operador — funciones comunes:** consultar pedidos aprobados, preparar y verificar mercancía, registrar cantidades preparadas y despachadas, reportar faltantes e incidencias, consultar el historial de sus intervenciones.

**Trazabilidad (obligatoria):** cada operador tiene identidad individual; **cada acción registra `usuario_id` (operador), fecha y hora**; el historial se conserva. No confundir identidad con rol.

**[PENDIENTE DE DECISIÓN]** Mecanismo de identificación del promotor: respetar el que el estudiante ya definió; si no consta en el repo, preguntar. El `promotor_id` lo determina el mecanismo de identificación, **no el modelo de IA**.

## 5. Agente de IA (Gemini)

- Proveedor: Google Gemini (tier gratuito), vía `@google/genai`. El modelo es configurable en `src/config.js`.
- **Hace:** interpretar mensajes de promotores, extraer datos del pedido, señalar ambigüedades y faltantes, producir JSON estructurado.
- **No hace:** inventar productos, cantidades o datos; confirmar inventario, despachos o pagos; cambiar estados operativos.
- Toda salida se **valida con Zod** antes de usarse. Si no valida: reintento acotado y, si falla, marcar para revisión humana.
- Contrato de salida **[PROPUESTO]**:

```json
{
  "cliente": "string",
  "items": [{ "producto": "string", "cantidad": 0 }],
  "fecha_entrega": "string | null",
  "ambiguedades": ["string"],
  "faltantes": ["string"]
}
```

## 6. Ciclo de vida del pedido

Etapas conceptuales (el MVP implementa 1–3, 5 y 6 con detalle mínimo):

1. **Solicitud** (promotor) → 2. **Estructuración** (IA + Zod) → 3. **Revisión y aprobación** (personal autorizado) → 4. Operaciones e inventario *(fuera del MVP)* → 5. **Preparación** (operador) → 6. **Verificación y despacho** (uno o varios operadores, **despacho parcial permitido**) → 7. Seguimiento de entrega *(posterior)* → 8. Cierre administrativo y pagos *(posterior)*.

Reglas: aprobado ≠ despachado; despachado ≠ pagado; solicitado ≠ preparado ≠ despachado.

## 7. Modelo de datos MVP **[PROPUESTO — validar con Green Gold]**

Cuatro tablas. Mismo esquema en SQLite y, si se usa, en pestañas de Google Sheets. IDs únicos en todas.

| Tabla | Campos clave |
|---|---|
| `usuarios` | `id`, `nombre`, `rol` (promotor / operador / admin), `activo` |
| `pedidos` | `id`, `promotor_id`, `cliente`, `fecha_solicitud`, `fecha_entrega`, `estado`, clave de idempotencia |
| `detalle_pedido` | `id`, `pedido_id`, `producto`, `cantidad_solicitada`, `cantidad_preparada`, `cantidad_despachada` |
| `historial` | `id`, `pedido_id`, `usuario_id`, `accion`, `fecha`, `nota` — **solo se agrega, nunca se edita** |

- `estado` de pedido (propuesto): `recibido`, `pendiente_revision`, `aprobado`, `rechazado`, `cancelado`.
- Preparación y despacho se **derivan de las cantidades** y del historial; no hay máquinas de estado separadas en el MVP.
- Despacho parcial = `cantidad_despachada` acumulada + eventos en `historial`.
- Guardar pedido y detalle en **una sola transacción**. Evitar duplicados.
- No guardar JSON dentro de celdas de Sheets; una fila por línea de pedido.

## 8. Tecnología

**[IMPLEMENTADO]** Node.js (ES Modules), `@google/genai`, `dotenv`, Zod, Git/GitHub, VS Code, Google Antigravity.
Estructura actual: `src/config.js`, `src/gemini.js`, `src/prompt.js`, `src/extract.js`, `src/validar.js`, `test/probar-prompt.js`, `test/probar-extract.js`, `test/probar-validar.js`.

**[PROPUESTO por sesión]**

| Pieza | Cuándo | Nota |
|---|---|---|
| `node:test` + `node:assert` | S3 | Sin dependencias |
| Caché de llamadas a Gemini (`.cache/`, ignorado por Git) | S3 | Ahorra cuota |
| SQLite con `better-sqlite3`, modo WAL | S5 | Fuente de verdad del MVP |
| Express + HTML mínimo (`localhost`) | S6 | Panel con selector de operador (solo desarrollo) |
| Mermaid | S4 | Diagrama del modelo |
| Google Sheets (CSV primero) | S8 | Espejo y reportes |
| Apps Script **o** AppSheet (prototipo) | S9, opcional | Elegir uno. AppSheet gratuito: solo prototipo, ≤10 usuarios (usar ≤8), nunca desplegar |
| Looker Studio / Power BI Desktop | Posterior | Solo versiones gratuitas |

**Arquitectura:** separar lógica de negocio, almacenamiento e interfaz. **El panel es una interfaz del sistema, no el sistema.** SQLite es la fuente de verdad; Sheets/AppSheet son vistas o captura de prueba. Google Docs no es un sistema transaccional.

## 9. Plan de trabajo (2 sesiones de 2 h por semana)

| Sesión | Sem | Enfoque | Entregable |
|---|---|---|---|
| S1 | 1 | Entorno y `SPEC.md` v2 (promotor, cliente, Operador, Admin, ciclo mínimo) | `SPEC.md` v2 aprobado |
| S2 | 1 | Prompt y extracción para promotores (10–15 mensajes sintéticos, casos ambiguos) | Extractor adaptado + set inicial |
| S3 | 2 | `cases.json`, `node:test`, precisión por campo y por pedido, caché, reintentos | Informe con ≥90% de campos correctos |
| S4 | 2 | Modelo de datos MVP (4 tablas) | Diagrama + explicación de cada módulo |
| S5 | 3 | Persistencia en SQLite, transacciones, sin duplicados | Pedidos guardados y consultables |
| S6 | 3 | Panel Express mínimo | Prototipo usable en `localhost` |
| S7 | 4 | Trazabilidad: `historial` con operador, prueba con 2 operadores | Flujo con historial completo |
| S8 | 4 | 5 indicadores SQL → CSV → Sheets | Primer reporte + retrospectiva |
| S9 (opc.) | 5 | Interfaz sobre Sheets: Apps Script **o** AppSheet prototipo | Vista de pedidos + formulario de cantidades |

**Indicadores de S8:** pedidos por promotor; pendientes de preparación; solicitado vs. despachado; acciones por operador; tiempo medio de preparación.

**Estado actual:** *(actualizar al cerrar cada sesión)*
- [ ] S1 · [ ] S2 · [ ] S3 · [ ] S4 · [ ] S5 · [ ] S6 · [ ] S7 · [ ] S8 · [ ] S9 (opcional)

## 10. Fuera de alcance del MVP (backlog)

Inventario y reservas · pagos y morosidad · autenticación real · máquinas de estado completas por dimensión · despliegue · Power BI publicado · orquestación (n8n, LangGraph.js).

## 11. Criterios de calidad

- No inventar información; validar toda salida de Gemini.
- Mantener promotor ≠ cliente y un único rol Operador para N personas.
- Identificar individualmente a quien realiza cada acción; registrar historial.
- Distinguir aprobado / despachado / pagado, y permitir despacho parcial.
- Proteger credenciales y datos personales; solo datos sintéticos hacia Gemini.
- Medir antes de afirmar: precisión por campo y por pedido con casos de prueba.

## 12. Decisiones pendientes con Green Gold

- ¿Quién puede aprobar pedidos?
- ¿Qué significa "despachado" y qué evidencia se requiere?
- ¿Quién puede cancelar o corregir despachos?
- Reglas de inventario, reserva, vencimiento y morosidad.
- Estados definitivos (los de este documento son propuestas).
- Almacenamiento definitivo y estrategia de BI (después del prototipo).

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
9. **Prioridad inmediata:** cerrar S1 (`SPEC.md` v2) y completar S2 con mensajes sintéticos de promotores. No adelantar inventario, pagos ni despacho.
=======
=======
>>>>>>> 0be383980431f01848b21bd52ffa00a218476fea

proyecto:
  nombre: "Green Gold - Sistema Inteligente de Gestión de Pedidos"
  nombre_tecnico_actual: "extractor-pedidos"
  version_contexto: "2.0"
  idioma: "es"
  ubicacion:
    ciudad: "San Cristóbal"
    estado: "Táchira"
    pais: "Venezuela"
    zona_horaria: "America/Caracas"

  proposito:
    principal: >
      Construir progresivamente un sistema inteligente que gestione
      el ciclo de vida de los pedidos de Green Gold, desde la solicitud
      realizada por un promotor de venta hasta la verificación del
      despacho, seguimiento de pagos y generación de información
      para Business Intelligence.
    alcance_actual:
      - "Interpretación de mensajes informales."
      - "Extracción estructurada mediante Google Gemini."
      - "Validación de información mediante Zod."
      - "Preparación de la arquitectura para gestión operativa."
    alcance_futuro:
      - "Gestión de inventario."
      - "Gestión de operaciones."
      - "Verificación de preparación y despacho."
      - "Control administrativo de pagos."
      - "Reportes operativos y gerenciales."
      - "Integración con Power BI."

  filosofia_de_desarrollo:
    modalidad: "Vibe coding con control humano"
    reglas:
      - "La IA puede proponer y escribir código, pero el estudiante debe comprenderlo."
      - "No incorporar código que el estudiante no pueda explicar."
      - "No modificar archivos sin autorización explícita."
      - "No inventar reglas comerciales."
      - "Separar funcionalidades implementadas de funcionalidades propuestas."
      - "Avanzar paso a paso y verificar cada entregable."
      - "Priorizar seguridad, trazabilidad y consistencia de datos."
    privacidad:
      - "No exponer claves API."
      - "No subir archivos .env al repositorio."
      - "Anonimizar datos personales en casos de evaluación."
      - "Evitar almacenar mensajes y datos personales innecesarios."

  contexto_operativo:
    origen_pedido:
      actor: "Promotor de venta"
      descripcion: >
        Los pedidos son solicitados por los promotores de venta,
        quienes envían mensajes informales al agente en nombre
        de sus respectivos clientes.
      aclaracion: >
        El cliente no es necesariamente quien envía el mensaje.
        El sistema debe distinguir al promotor del cliente.
      identificacion_promotor: >
        Respetar el mecanismo de identificación que el usuario
        ya definió previamente. No asumir ni inventar otro.

    entidades_humanas:
      promotor:
        funcion:
          - "Solicitar pedidos."
          - "Identificar al cliente."
          - "Proporcionar productos, cantidades y condiciones."
          - "Aclarar información faltante."
      cliente:
        funcion:
          - "Es el comprador o destinatario del pedido."
          - "Puede tener dirección, condiciones comerciales y pagos asociados."
      operador:
        cantidad: "N operadores"
        roles_distintos: false
        rol_unico: "Operador"
        descripcion: >
          Existe un único rol operativo que puede ser desempeñado
          simultáneamente por cualquier cantidad de personas.
          No existen roles Operador A, Operador B y Operador C.
        funciones_comunes:
          - "Consultar pedidos aprobados."
          - "Consultar información operativa."
          - "Participar en preparación de mercancía."
          - "Verificar productos y cantidades."
          - "Registrar cantidades preparadas."
          - "Registrar cantidades despachadas."
          - "Reportar faltantes e incidencias."
          - "Confirmar las operaciones autorizadas."
          - "Consultar historial de intervenciones."
        trazabilidad:
          - "Cada operador debe tener identificación individual."
          - "Cada acción debe registrar operador_id."
          - "Registrar fecha y hora de cada intervención."
          - "Conservar el historial de cambios."
          - "No confundir identidad individual con rol."
      administrador:
        funcion:
          - "Administrar usuarios y permisos."
          - "Configurar catálogos y reglas."
          - "Supervisar información y operaciones."
        nota: >
          Es un rol propuesto para administración del sistema,
          no un rol operativo adicional.

  ciclo_vida_pedido:
    etapas:
      - numero: 1
        nombre: "Solicitud"
        responsable: "Promotor"
        descripcion: "El promotor envía la solicitud del pedido."

      - numero: 2
        nombre: "Estructuración"
        responsable: "Agente IA"
        descripcion: >
          Gemini interpreta el mensaje y produce información
          estructurada. Zod valida estructura y reglas conocidas.
        reglas:
          - "No inventar información."
          - "Identificar ambigüedades."
          - "Marcar información incompleta."
          - "Solicitar aclaraciones cuando corresponda."

      - numero: 3
        nombre: "Revisión y aprobación"
        responsable: "Personal autorizado"
        descripcion: >
          Confirmar que el pedido estructurado corresponde
          a la solicitud original antes de continuar.

      - numero: 4
        nombre: "Operaciones e inventario"
        responsable: "Operaciones"
        descripcion:
          - "Consultar disponibilidad."
          - "Identificar faltantes."
          - "Reservar mercancía según reglas aprobadas."
          - "Preparar la operación de despacho."

      - numero: 5
        nombre: "Preparación"
        responsable: "Operador"
        descripcion:
          - "Preparar mercancía."
          - "Verificar productos y cantidades."
          - "Registrar diferencias e incidencias."

      - numero: 6
        nombre: "Verificación y despacho"
        responsable: "Uno o varios operadores"
        descripcion:
          - "Verificar mercancía."
          - "Registrar cantidades realmente despachadas."
          - "Registrar responsables."
          - "Registrar fecha y hora."
          - "Permitir despachos parciales."

      - numero: 7
        nombre: "Seguimiento de entrega"
        responsable: "Operaciones"
        descripcion: >
          Registrar entrega, incidencias, devoluciones
          o confirmación de recepción cuando corresponda.

      - numero: 8
        nombre: "Cierre administrativo"
        responsable: "Administración"
        descripcion:
          - "Actualizar pagos."
          - "Controlar saldos pendientes."
          - "Identificar pagos vencidos."
          - "Cerrar el pedido según reglas comerciales."

  modelo_datos_propuesto:
    entidades:
      - Pedidos
      - DetallePedidos
      - Promotores
      - Clientes
      - Operadores
      - Inventario
      - MovimientosInventario
      - Preparaciones
      - Despachos
      - DetalleDespachos
      - Pagos
      - HistorialEstados
      - HistorialAcciones

    principios:
      - "Un pedido puede contener varios productos."
      - "Un pedido puede generar varios despachos."
      - "Un pedido puede tener varios pagos."
      - "Un pedido puede tener intervenciones de varios operadores."
      - "Cada intervención debe conservar su responsable."
      - "La cantidad solicitada debe distinguirse de la preparada y despachada."
      - "Los cambios importantes deben conservar historial."
      - "No utilizar un único estado para representar todo el ciclo."

  estados_propuestos:
    pedido:
      - recibido
      - pendiente_revision
      - aprobado
      - rechazado
      - cancelado
    inventario:
      - pendiente
      - disponible
      - parcial
      - insuficiente
      - reservado
    preparacion:
      - no_iniciada
      - en_proceso
      - lista
      - con_incidencias
    despacho:
      - no_iniciado
      - parcial
      - despachado
      - entregado
      - con_incidencias
    pago:
      - pendiente
      - parcial
      - pagado
      - vencido
      - en_revision

    advertencia: >
      Estos estados son propuestas iniciales. Deben validarse
      con Green Gold antes de convertirse en reglas definitivas.

  agente_ia:
    proveedor: "Google Gemini"
    responsabilidades:
      - "Interpretar mensajes de promotores."
      - "Extraer datos de pedidos."
      - "Identificar información faltante."
      - "Señalar contradicciones."
      - "Generar JSON estructurado."
    no_debe:
      - "Inventar productos, cantidades o datos."
      - "Confirmar inventario sin consultar una fuente real."
      - "Confirmar despachos sin intervención autorizada."
      - "Declarar pagos recibidos sin evidencia o registro."
      - "Cambiar estados operativos sin autorización."
    principio: >
      La IA interpreta; el sistema aplica reglas y registra;
      las personas verifican y autorizan.

  tecnologia:
    existente:
      - "Node.js"
      - "JavaScript ES Modules"
      - "@google/genai"
      - "dotenv"
      - "Zod"
      - "Git y GitHub"
      - "VS Code"
      - "Google Antigravity"
    arquitectura_actual:
      - "src/config.js"
      - "src/gemini.js"
      - "src/prompt.js"
      - "src/extract.js"
      - "src/validar.js"
      - "test/probar-prompt.js"
      - "test/probar-extract.js"
      - "test/probar-validar.js"
    interfaz_propuesta:
      primera_opcion_a_evaluar: "Google AppSheet"
      alternativas:
        - "Google Apps Script con HTML Service."
        - "Aplicación web propia con Node.js."
      requisitos:
        - "Acceso mediante usuario autenticado."
        - "Identificación individual de operadores."
        - "Un único rol Operador para N personas."
        - "Panel de pedidos."
        - "Formularios de verificación."
        - "Registro de incidencias."
        - "Historial de acciones."
    persistencia:
      principio: >
        Separar la lógica de negocio de la interfaz y del almacenamiento.
      opciones_a_evaluar:
        - "Base de datos relacional para operaciones."
        - "Google Sheets como prototipo o fuente inicial controlada."
      advertencia: >
        No tratar Google Docs como sistema transaccional.
        Evaluar concurrencia, permisos, integridad y crecimiento
        antes de seleccionar el almacenamiento definitivo.
    business_intelligence:
      destino: "Microsoft Power BI"
      requisitos:
        - "Datos históricos consistentes."
        - "Fechas y estados normalizados."
        - "Relaciones entre pedidos, productos y personas."
        - "Historial de movimientos."
        - "Separación entre solicitado, preparado y despachado."
        - "Separación entre despacho y pago."

  indicadores_propuestos:
    comercial:
      - "Pedidos por promotor."
      - "Pedidos por cliente."
      - "Productos y cantidades solicitadas."
      - "Pedidos aprobados y rechazados."
    operaciones:
      - "Pedidos pendientes de preparación."
      - "Disponibilidad y faltantes."
      - "Pedidos con preparación parcial."
      - "Tiempo de preparación."
    despacho:
      - "Pedidos pendientes de despacho."
      - "Pedidos despachados."
      - "Cantidades solicitadas frente a despachadas."
      - "Despachos por operador."
      - "Tiempo de despacho."
      - "Incidencias."
    financiero:
      - "Pedidos pendientes de pago."
      - "Pagos parciales."
      - "Saldos pendientes."
      - "Pagos vencidos."
      - "Antigüedad de cuentas por cobrar."
    gerencial:
      - "Resumen diario."
      - "Resumen semanal."
      - "Resumen mensual."
      - "Cumplimiento de pedidos."
      - "Productividad por promotor."
      - "Productividad operativa."
      - "Retrasos e incidencias."

  entrenamiento:
    duracion_total_horas: 16
    duracion_semanas: 4
    sesiones: 8
    horas_por_sesion: 2
    enfoque: >
      Aprendizaje progresivo mediante construcción, lectura,
      pruebas y explicación del sistema. No asumir que el estudiante
      conoce previamente todos los conceptos técnicos.

    sesiones:
      - id: S1
        nombre: "Entorno y especificación"
        objetivo: >
          Adaptar el proyecto al nuevo origen de los pedidos
          y definir roles, datos y reglas.
        tareas:
          - "Verificar entorno, Git y seguridad."
          - "Revisar conexión con Gemini."
          - "Actualizar SPEC.md."
          - "Definir promotor y cliente como entidades distintas."
          - "Definir el rol único Operador."
          - "Preparar mensajes sintéticos de promotores."
        entregable: "SPEC.md actualizado y aprobado."

      - id: S2
        nombre: "Prompt y extracción estructurada"
        objetivo: >
          Adaptar el agente para interpretar solicitudes
          realizadas por promotores.
        tareas:
          - "Actualizar prompt.js."
          - "Definir ejemplos y casos ambiguos."
          - "Adaptar extracción y validación."
          - "Probar entre 10 y 15 mensajes."
        entregable: "Extractor adaptado y conjunto de pruebas inicial."

      - id: S3
        nombre: "Validación y evaluación"
        objetivo: "Medir calidad y automatizar pruebas."
        tareas:
          - "Crear cases.json."
          - "Automatizar pruebas con node:test."
          - "Usar node:assert."
          - "Medir precisión por campo."
          - "Medir precisión por pedido completo."
          - "Probar casos ambiguos y contradictorios."
        entregable: "Suite automatizada e informe de evaluación."

      - id: S4
        nombre: "Arquitectura y modelo de datos"
        objetivo: >
          Comprender y diseñar la estructura necesaria
          para gestionar el ciclo de vida.
        tareas:
          - "Explicar cada módulo."
          - "Diseñar entidades y relaciones."
          - "Definir estados independientes."
          - "Diseñar trazabilidad de operadores."
          - "Separar lógica, almacenamiento e interfaz."
        entregable: "Modelo de datos y arquitectura documentados."

      - id: S5
        nombre: "Persistencia"
        objetivo: "Aprender a guardar información de manera consistente."
        tareas:
          - "Evaluar almacenamiento."
          - "Crear persistencia inicial."
          - "Guardar pedidos y detalles."
          - "Manejar identificadores y fechas."
          - "Evitar duplicaciones."
        entregable: "Pedidos almacenados y consultables."

      - id: S6
        nombre: "Interfaz de Operaciones"
        objetivo: "Crear un primer panel de trabajo."
        tareas:
          - "Evaluar AppSheet."
          - "Diseñar panel de pedidos."
          - "Mostrar información operativa."
          - "Crear formularios de verificación."
          - "Identificar al operador autenticado."
        entregable: "Prototipo de interfaz para operadores."

      - id: S7
        nombre: "Ciclo de vida y trazabilidad"
        objetivo: "Probar operaciones y participación de N operadores."
        tareas:
          - "Registrar preparación."
          - "Registrar despacho."
          - "Permitir despachos parciales."
          - "Registrar incidencias."
          - "Registrar operador_id y fecha de cada acción."
        entregable: "Flujo operativo inicial y trazabilidad."

      - id: S8
        nombre: "Indicadores y Business Intelligence"
        objetivo: "Preparar información confiable para análisis."
        tareas:
          - "Diseñar indicadores."
          - "Crear consultas y agregaciones."
          - "Definir estructura analítica."
          - "Preparar conexión futura con Power BI."
          - "Medir resultados y documentar aprendizaje."
        entregable: "Primer reporte operativo y diseño BI."

  criterios_de_calidad:
    - "No inventar información."
    - "Validar toda salida de Gemini."
    - "Conservar la distinción entre promotor y cliente."
    - "Conservar un único rol Operador para N personas."
    - "Identificar individualmente a quien realiza cada acción."
    - "Registrar historial de estados y operaciones."
    - "Distinguir pedido aprobado de pedido despachado."
    - "Distinguir pedido despachado de pedido pagado."
    - "Permitir despacho parcial."
    - "Proteger datos personales y credenciales."
    - "No declarar terminado un módulo sin pruebas."

  restricciones_y_pendientes_de_decision:
    - "Validar con Green Gold las reglas de inventario."
    - "Definir reglas de reserva de mercancía."
    - "Definir reglas de vencimiento y morosidad."
    - "Definir quién puede aprobar pedidos."
    - "Definir quién puede cancelar o corregir despachos."
    - "Definir evidencia requerida para confirmar despachos."
    - "Evaluar costos y licencias de AppSheet."
    - "Elegir almacenamiento definitivo."
    - "Definir estrategia de integración con Power BI."

  instrucciones_para_otra_ia:
    rol: >
      Actuar como tutor y arquitecto de software especializado
      en Node.js, Gemini, sistemas de pedidos, operaciones,
      bases de datos y Business Intelligence.
    comportamiento:
      - "Leer el repositorio antes de proponer modificaciones."
      - "No asumir que las funcionalidades futuras ya existen."
      - "Respetar la arquitectura existente cuando sea adecuada."
      - "Explicar cada cambio antes de implementarlo."
      - "Trabajar una sesión y un entregable a la vez."
      - "Esperar confirmación del estudiante antes de avanzar."
      - "No modificar archivos sin autorización."
      - "No pedir ni mostrar API keys."
      - "No convertir operadores en roles diferentes."
      - "Mantener separación entre IA, reglas de negocio y decisiones humanas."
      - "Distinguir hechos, propuestas y decisiones pendientes."
    prioridad_inmediata:
      - "Cerrar S1 con la nueva especificación."
      - "Completar S2 con mensajes de promotores."
      - "No adelantar la construcción de módulos de inventario o despacho."
<<<<<<< HEAD
>>>>>>> 0be3839 (refactor: corrige el cod mediante antigravity)
=======
>>>>>>> 0be383980431f01848b21bd52ffa00a218476fea
