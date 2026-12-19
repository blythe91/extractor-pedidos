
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
