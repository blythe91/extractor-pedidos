# Extractor de Pedidos — Green Gold

**Sistema inteligente de extracción, validación y gestión de pedidos comerciales mediante Inteligencia Artificial.**

[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D22.0.0-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Express](https://img.shields.io/badge/Express-5.x-000000?logo=express&logoColor=white)](https://expressjs.com/)
[![SQLite](https://img.shields.io/badge/SQLite-node%3Asqlite-003B57?logo=sqlite&logoColor=white)](https://www.sqlite.org/)
[![Google Gemini](https://img.shields.io/badge/AI-Google%20Gemini-4285F4?logo=googlegemini&logoColor=white)](https://ai.google.dev/)
[![Zod](https://img.shields.io/badge/Validation-Zod-3E67B1)](https://zod.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

---

## Índice

1. [Presentación del proyecto](#presentación-del-proyecto)
2. [Funcionalidades](#funcionalidades)
3. [Tecnologías utilizadas](#tecnologías-utilizadas)
4. [Estructura de carpetas](#estructura-de-carpetas)
5. [Requisitos previos](#requisitos-previos)
6. [Instalación paso a paso](#instalación-paso-a-paso)
7. [Configuración del entorno](#configuración-del-entorno)
8. [Base de datos](#base-de-datos)
9. [Autenticación y seguridad](#autenticación-y-seguridad)
10. [Pruebas y validación](#pruebas-y-validación)
11. [API](#api)
12. [Roles de usuario](#roles-de-usuario)
13. [Estado y hoja de ruta](#estado-y-hoja-de-ruta)
14. [Flujo de trabajo de desarrollo](#flujo-de-trabajo-de-desarrollo)
15. [Documentación complementaria](#documentación-complementaria)
16. [Autor, contacto y licencia](#autor-contacto-y-licencia)

---

## Presentación del proyecto

**Extractor de Pedidos** es una aplicación desarrollada para **Green Gold** cuyo objetivo es automatizar la interpretación, estructuración y trazabilidad de pedidos comerciales recibidos mediante mensajes escritos en lenguaje natural.

### Problema que resuelve

En la operación comercial mayorista de Green Gold (productos propios y productos de proveedores aliados), los promotores envían solicitudes de pedidos mediante mensajes informales en español. El registro manual de estos mensajes genera carga operativa, riesgo de errores de transcripción, omisiones de datos críticos y pérdida de trazabilidad entre quien solicita, quien revisa, quien prepara y quien despacha.

### Objetivo principal

Interpretar mensajes informales en español mediante inteligencia artificial generativa (Google Gemini), transformar la información en objetos JSON estructurados y validados con Zod, y articular ese núcleo sobre una arquitectura local con persistencia transaccional en SQLite y API REST en Express bajo el principio: **la IA interpreta; el sistema aplica reglas y registra; las personas verifican y autorizan.**

Objetivos específicos del sistema:

- Interpretar pedidos expresados en lenguaje natural, incluyendo múltiples pedidos independientes en un mismo mensaje.
- Identificar promotores (`^PRM-\d{3,}$`), clientes, productos, cantidades, unidades comerciales y SKU verificables sin inventar datos.
- Extraer información de entrega y métodos de pago, e interpretar fechas relativas según la zona horaria del negocio.
- Validar los datos mediante esquemas estrictos con Zod y calcular `requiere_revision` de forma determinista en Node.js.
- Identificar pedidos ambiguos, incompletos o con incumplimiento de reglas (por ejemplo, antelación mínima de 3 días hábiles) para revisión humana.
- Gestionar usuarios, sesiones, roles, promotores, vinculaciones externas, recepción de mensajes y trazabilidad histórica en SQLite.

### Contexto del negocio

La configuración general del negocio se encuentra en `src/config.js`:

| Parámetro | Configuración |
|---|---|
| Empresa | Green Gold |
| País | Venezuela |
| Estado | Táchira |
| Ciudad | San Cristóbal |
| Zona horaria | `America/Caracas` |
| Idioma / Locale | Español (`es` / `es-VE`) |
| Moneda de referencia | COP (pagos previstos en COP, USD y VES) |

**Unidades comerciales permitidas:** `kilogramos`, `piezas`, `paquetes`, `unidades` y `cajas`. Las unidades se conservan según la información proporcionada por el cliente; el sistema no realiza conversiones automáticas ni asume unidades no especificadas.

### Alcance actual del prototipo y visión de evolución

- **Alcance actual:** prototipo de aprendizaje ejecutado localmente en `localhost` bajo restricción de **costo 0** (tiers gratuitos) y **datos sintéticos** (el tier gratuito de Gemini puede usar contenido para mejorar productos de Google; nunca deben enviarse datos reales de clientes, promotores o pedidos).
- **Visión de evolución:** consolidar la API REST y la futura interfaz web SPA (`apps/web/` con React + Vite), integrar la extracción con Gemini directamente en el flujo de la API, incorporar el motor determinista de precios/descuentos (máximo acumulado del 8%), gestión transaccional de inventario y despachos, y conectar canales externos reales (WhatsApp y Telegram) sobre una única base de datos SQLite y lógica compartida.

---

## Funcionalidades

### Implementadas

- **Núcleo de extracción con IA (`src/`):**
  - Construcción dinámica del prompt incorporando `SPEC.md` como única fuente de verdad (`src/prompt.js`).
  - Validación previa del código de promotor (`^PRM-\d{3,}$`) antes de llamar a Gemini (`PROMOTOR_INVALIDO` sin consumir cuota).
  - Extracción estructurada con Google Gemini (`gemini-3.5-flash-lite` vía `@google/genai`), caché local en `.cache/` (`src/cache.js`) y reintentos con espera exponencial y jitter (`src/reintentos.js`).
  - Validación estricta de contrato JSON con Zod (`src/validar.js`) y cálculo determinista de `requiere_revision` por pedido.
  - Evaluador de precisión sobre casos sintéticos (`src/evaluar.js` y `data/cases.json`).
- **Persistencia SQLite (`db/`):**
  - Esquema versionado `1.3.0` con 27 tablas, claves foráneas activas, modo WAL, restricciones `CHECK` y triggers de integridad.
  - Sistema de migraciones transaccionales e idempotentes (`db/migraciones.js`) y soporte de transacciones anidadas con `SAVEPOINT` (`db/transacciones.js`).
  - 20 repositorios síncronos en `db/repositorios/` sin lógica comercial acoplada.
- **API REST y seguridad (`apps/api/`):**
  - Servidor Express desacoplado de la inicialización HTTP, con cierre ordenado (`SIGINT` / `SIGTERM`) e integración de conexión compartida SQLite.
  - Endpoint de salud `GET /api/health` con verificación real de SQLite.
  - Autenticación local con `crypto.scrypt`, sesiones opacas persistidas en SQLite (hash SHA-256), cookies `HttpOnly` / `SameSite=Lax`, protección CSRF estricta y rate limiting en login.
  - Administración de usuarios y sesiones para `ADMINISTRADOR`, alta de promotores, vinculación/revalidación de cuentas externas (ventana de 30 días), consultas con proyección de columnas por rol (`CLIENTES`, `PRODUCTOS`, `PEDIDOS`, `HISTORIAL`), recepción de mensajes SPA (`POST /api/mensajes`) y selección de extracción vigente (`POST /api/mensajes/:id/seleccionar-extraccion`).
  - Script CLI interactivo `npm run crear-admin` para crear el primer usuario administrador.

### Probadas

- Suite automatizada de **130 pruebas en 14 suites** ejecutadas con `npm test` (`node --test test/*.test.js`), cubriendo esquema v1.2, migración v1.3.0, transacciones, repositorios, caché, reintentos, evaluador, integración simulada del extractor (sin consumir cuota real de Gemini), API Express base (S6.1), integración Express + SQLite (S6.2) y autenticación, sesiones, CSRF, rate limit, roles y proyecciones (S6.3).

### En desarrollo / pendientes de integración en API

- **Extracción con Gemini desde la API:** `POST /api/mensajes` registra y valida al promotor y guarda el mensaje en `MENSAJES_RECIBIDOS` e `HISTORIAL`, pero la invocación automática/asíncrona del extractor de Gemini y el endpoint de reprocesamiento desde la API siguen pendientes para próximas sesiones de S6.
- **Registro explícito de pedidos desde extracción vigente:** aún no existe el endpoint transaccional de creación de pedidos ni la interfaz CRUD administrativa para clientes y productos.
- **Motor comercial y operativo:** cálculo de precios, elegibilidad de combos, suma acumulada de descuentos (máximo 8%), validación de mínimos comerciales, reservas/despachos de inventario y registro de pagos/tasas de cambio.
- **Frontend SPA (`apps/web/`):** la interfaz en React + Vite aún no forma parte del repositorio (planificada en la hoja de ruta de S6).

### Planificadas para próximas fases

- Conectores reales con **WhatsApp** y **Telegram** (diferidos para fases posteriores a S6 inicial; la integración real todavía no existe).
- Trazabilidad operativa completa (S7), indicadores SQL y exportación CSV (S8) e integración opcional con Google Sheets (S9).

---

## Tecnologías utilizadas

| Tecnología | Versión verificada | Función en el proyecto |
|---|---|---|
| **Node.js** | `>=22.0.0` (verificado `v26.15.0`) | Entorno de ejecución JavaScript y módulos nativos (`node:sqlite`, `node:crypto`, `node:test`). |
| **JavaScript (ES Modules)** | `"type": "module"` | Lenguaje principal de todo el proyecto. |
| **Express** | `^5.3.0` | Framework HTTP para la API REST en `apps/api/`. |
| **SQLite (`node:sqlite`)** | Nativo (`DatabaseSync`) | Base de datos relacional transaccional local en modo WAL (sin `better-sqlite3`). |
| **Google Gemini API** | Modelo `gemini-3.5-flash-lite` | Interpretación de mensajes informales en lenguaje natural. |
| **`@google/genai`** | `^3.11.1` | SDK oficial de Google para interactuar con la API de Gemini. |
| **Zod** | `^4.6.7` | Validación estricta de configuración, contratos JSON del extractor y cuerpos HTTP. |
| **dotenv** | `^18.0.10` | Carga de variables de entorno desde `.env`. |
| **Node.js Test Runner** | Nativo (`node:test` / `node:assert`) | Ejecución de pruebas automatizadas y aserciones. |
| **Git** | Verificado `2.56.1.windows.2` | Control de versiones por ramas de sesión/fase. |

> **Nota sobre frontend:** **React** y **Vite** (`apps/web/`) están aprobados en la arquitectura objetivo de S6, pero **todavía no están instalados ni presentes** en el repositorio actual.

---

## Estructura de carpetas

```text
extractor-pedidos/
├── apps/
│   └── api/
│       └── src/
│           ├── configuracion/
│           │   └── index.js          # Validación de variables de entorno de la API con Zod
│           ├── controladores/
│           │   ├── autenticacion.js  # Login, logout y sesión actual (/api/auth/*)
│           │   ├── operativos.js     # Clientes, productos, pedidos, historial, promotores y mensajes
│           │   ├── salud.js          # Healthcheck de API y SQLite (/api/health)
│           │   └── usuarios.js       # Administración de usuarios y sesiones
│           ├── middleware/
│           │   ├── autenticacion.js  # Verificación de cookie de sesión activa
│           │   ├── autorizacion.js   # Control de acceso por rol
│           │   ├── errores.js        # Manejo centralizado de 404 y errores HTTP/internos
│           │   └── seguridad.js      # Protección CSRF y rate limiting de login
│           ├── rutas/
│           │   └── index.js          # Registro central de rutas bajo /api
│           ├── scripts/
│           │   └── crear-admin.js    # CLI interactivo para crear el primer ADMINISTRADOR
│           ├── servicios/
│           │   ├── autenticacion.js  # Lógica de login, cambio de clave y revocación
│           │   ├── base-datos.js     # Ciclo de vida de la conexión compartida SQLite
│           │   ├── credenciales.js   # Hash y verificación scrypt con control de concurrencia
│           │   ├── promotores.js     # Validación PRM-XXX y cuentas externas (30 días)
│           │   └── sesiones.js       # Emisión, hash SHA-256, cookies y revocación de sesiones
│           ├── app.js                # Fábrica Express desacoplada del arranque HTTP
│           └── servidor.js           # Arranque HTTP + SQLite y cierre ordenado (SIGINT/SIGTERM)
├── data/
│   ├── cases.json                    # 15 casos sintéticos de prueba y evaluación
│   ├── informe-evaluacion.json       # Último informe generado por el evaluador
│   └── mensajes-s2.txt               # Mensajes sintéticos de prueba de S2
├── db/
│   ├── repositorios/                 # 20 repositorios síncronos (maestros, operativos y S6)
│   ├── conexion.js                   # Apertura SQLite, foreign_keys, busy_timeout y WAL
│   ├── esquema.js                    # DDL v1.2.0 (21 tablas) y v1.3.0 (6 tablas + ampliaciones)
│   ├── migraciones.js                # Motor transaccional e idempotente de migraciones
│   └── transacciones.js              # ejecutarTransaccion con soporte de SAVEPOINT
├── docs/
│   ├── modelo_er_green_gold_v1_2.mmd # Diagrama entidad-relación en Mermaid (v1.2)
│   ├── modelo_er_green_gold_v1_2.png # Diagrama ER en PNG (v1.2)
│   ├── modelo_er_green_gold_v1_2.svg # Diagrama ER en SVG (v1.2)
│   └── modelo_er_y_diccionario_datos_green_gold_v1_2.docx # Diccionario de datos oficial
├── src/
│   ├── cache.js                      # Caché local en disco para respuestas del extractor
│   ├── config.js                     # Parámetros del negocio, modelo Gemini y ruta DB por defecto
│   ├── evaluar.js                    # Evaluador de precisión sobre casos sintéticos
│   ├── extract.js                    # Orquestación de extracción, validación y revisión
│   ├── gemini.js                     # Cliente @google/genai
│   ├── hola.js                       # Script de prueba básica de conexión con Gemini
│   ├── prompt.js                     # Construcción dinámica del prompt desde SPEC.md
│   ├── reintentos.js                 # Backoff exponencial con jitter y Retry-After
│   └── validar.js                    # Esquemas Zod y cálculo de requiere_revision
├── test/
│   ├── *.test.js                     # 14 suites automatizadas (node --test)
│   ├── probar-extract.js             # Prueba manual de extracción
│   ├── probar-prompt.js              # Inspección manual del prompt generado
│   └── probar-validar.js             # Prueba manual de validación Zod
├── .env.example                      # Plantilla de variables de entorno
├── .gitignore                        # Exclusiones de secretos, caché, logs y archivos SQLite
├── CONTEXT.md                        # Contexto maestro, arquitectura y plan de trabajo (v5.0)
├── LICENSE                           # Licencia MIT
├── package.json                      # Metadatos, scripts npm, engines y dependencias
├── package-lock.json                 # Árbol bloqueado de dependencias
├── README.md                         # Documentación principal del proyecto
└── SPEC.md                           # Especificación técnica y comercial (v3.4)
```

> Las carpetas `apps/web/`, `.cache/`, `node_modules/` y archivos locales como `.env` o bases `.sqlite` se omiten intencionalmente del árbol por no existir aún en el repositorio o por estar excluidos en `.gitignore`.

---

## Requisitos previos

Entorno habitual de desarrollo del proyecto:

- **Sistema operativo:** Windows 11 (compatible con Linux/macOS con Node.js `>=22.0.0`).
- **Terminal recomendada:** Git Bash (incluido con Git for Windows).
- **Editor recomendado:** [Visual Studio Code](https://code.visualstudio.com/).
- **Node.js:** versión `>=22.0.0` (probado con `v26.15.0`) y `npm` incluido — [Descargar Node.js](https://nodejs.org/).
- **Git:** para control de versiones — [Descargar Git](https://git-scm.com/).
- **Clave de API de Google Gemini:** necesaria únicamente para ejecutar llamadas reales al modelo (`npm start` o extracción en vivo). No es necesaria para ejecutar `npm test`. Puede obtenerse en [Google AI Studio](https://aistudio.google.com/).

---

## Instalación paso a paso

Los siguientes comandos son compatibles con **Git Bash** en Windows desde una clonación limpia:

1. **Clonar el repositorio:**

   ```bash
   git clone https://github.com/blythe91/extractor-pedidos.git
   ```

   Descarga el código fuente del proyecto en una carpeta local.

2. **Entrar en la carpeta del proyecto:**

   ```bash
   cd extractor-pedidos
   ```

   Posiciona la terminal en la raíz del repositorio.

3. **Instalar las dependencias:**

   ```bash
   npm install
   ```

   Instala `@google/genai`, `dotenv`, `express` y `zod` según `package-lock.json`.

4. **Preparar las variables de entorno:**

   ```bash
   cp .env.example .env
   ```

   Crea el archivo `.env` local a partir de la plantilla `.env.example`. Edita `.env` para añadir `GEMINI_API_KEY` (si vas a usar Gemini) y las variables opcionales de la API.

5. **Verificar la carpeta de datos:**

   ```bash
   mkdir -p data
   ```

   Asegura la existencia del directorio `data/`, donde se almacena por defecto la base de datos SQLite (`data/green_gold.sqlite`).

6. **Inicializar o migrar la base de datos:**

   No requiere un comando separado: tanto `npm run crear-admin` como `npm run api` ejecutan automáticamente `inicializarBaseDatos(db)`, aplicando de forma transaccional e idempotente las migraciones pendientes hasta la versión `1.3.0` y verificando la integridad de SQLite.

7. **Crear el primer administrador:**

   ```bash
   npm run crear-admin
   ```

   Ejecuta `node apps/api/src/scripts/crear-admin.js`, solicita de forma interactiva nombre, `username` y contraseña (mínimo 8 caracteres, oculta en consola) y crea el primer usuario con rol `ADMINISTRADOR` en SQLite. Si ya existe un administrador activo con credenciales web, bloquea la creación duplicada.

8. **Iniciar la API:**

   ```bash
   npm run api
   ```

   Ejecuta `node apps/api/src/servidor.js`, inicializa SQLite, levanta el servidor Express (por defecto en `http://127.0.0.1:3000`) y escucha `SIGINT`/`SIGTERM` para cierre ordenado.

9. **Ejecutar las pruebas automatizadas:**

   ```bash
   npm test
   ```

   Ejecuta `node --test test/*.test.js` con el runner nativo de Node.js sin consumir cuota real de Gemini.

### Otros comandos disponibles en el repositorio

| Comando | Script / Archivo | Propósito |
|---|---|---|
| `npm start` | `node src/hola.js` | Prueba básica de conexión con la API de Google Gemini. |
| `node test/probar-prompt.js` | Script manual | Muestra el prompt construido dinámicamente desde `SPEC.md`. |
| `node test/probar-extract.js` | Script manual | Ejecuta una prueba manual de extracción. |
| `node test/probar-validar.js` | Script manual | Ejecuta pruebas manuales de validación con Zod. |

---

## Configuración del entorno

El archivo `.env.example` existe en la raíz del proyecto con la plantilla mínima:

```env
GEMINI_API_KEY=
```

Las variables reconocidas por la API (`apps/api/src/configuracion/index.js`) y el extractor (`src/gemini.js`) son:

| Variable | Valor por defecto | Propósito |
|---|---|---|
| `GEMINI_API_KEY` | *(sin valor por defecto)* | Clave de API de Google Gemini para llamadas al modelo (`gemini-3.5-flash-lite`). |
| `NODE_ENV` | `development` | Entorno de ejecución: `development`, `test` o `production`. En `production` activa cookies `Secure`. |
| `PORT` | `3000` | Puerto HTTP de escucha de la API Express (entre `1` y `65535`). |
| `API_HOST` | `127.0.0.1` | Host de enlace del servidor HTTP. |
| `DB_PATH` | `data/green_gold.sqlite` | Ruta del archivo SQLite (definida por defecto en `src/config.js`). |
| `API_JSON_LIMITE` | `100kb` | Límite máximo de tamaño para cuerpos JSON en Express. |
| `API_ORIGENES_PERMITIDOS` | Calculado según entorno | Lista separada por comas de orígenes permitidos para validación CSRF (`http://localhost:5173`, `http://127.0.0.1:5173`, etc. en desarrollo). |

### Archivos excluidos de Git (`.gitignore`)

**Nunca subas secretos ni bases de datos locales a GitHub.** El archivo `.gitignore` excluye explícitamente:

- `.env` y `.env.*` (conservando únicamente `.env.example`).
- `secrets/`, `.cache/`, `node_modules/`.
- `credentials.json`, `service-account*.json`, `*.pem`, `*.key`.
- Bases de datos y auxiliares: `*.db`, `*.db-wal`, `*.db-shm`, `*.sqlite`, `*.sqlite-wal`, `*.sqlite-shm`, `*.sqlite3`.
- Salidas de datos y registros: `data/*.csv`, `data/*.json`, `data/*.jsonl`, `data/*.xlsx`, `*.log`.

---

## Base de datos

- **Motor:** SQLite mediante el módulo nativo `node:sqlite` (`DatabaseSync`), sin dependencias nativas externas como `better-sqlite3`.
- **Ubicación:** configurable mediante `DB_PATH` (por defecto `data/green_gold.sqlite`).
- **Configuración de conexión (`db/conexion.js`):** activa `PRAGMA foreign_keys = ON`, `busy_timeout` y modo `WAL` para bases en archivo.
- **Sistema de migraciones (`db/migraciones.js`):** registra las versiones aplicadas en `ESQUEMA_MIGRACIONES`. Cada migración se ejecuta en transacción (`BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK`), es idempotente y no destruye datos existentes.
- **Versión de esquema actual:** `1.3.0` (`VERSION_ESQUEMA = "1.3.0"` en `db/esquema.js`).

### Evolución del esquema (`1.2.0` → `1.3.0`)

- **Esquema `1.2.0` (21 entidades):** `USUARIOS`, `CLIENTES`, `PROVEEDORES`, `FAMILIAS_PRODUCTO`, `PRODUCTOS`, `MODALIDADES_VENTA`, `PRODUCTO_PROVEEDOR`, `CONDICIONES_PRECIO`, `REGLAS_DESCUENTO`, `REGLAS_COMBO`, `DETALLE_COMBO`, `ALMACENES`, `PEDIDOS`, `DETALLE_PEDIDO`, `EXCEPCIONES_PEDIDO`, `INVENTARIO`, `COMPROMISOS_INVENTARIO`, `MOVIMIENTOS_INVENTARIO`, `TASAS_CAMBIO`, `PAGOS` y `HISTORIAL`.
- **Migración `1.3.0` (6 entidades nuevas + ampliaciones):**
  - Nuevas tablas: `PROMOTORES`, `SESIONES`, `CONFIGURACION_SISTEMA`, `CUENTAS_EXTERNAS_PROMOTOR`, `MENSAJES_RECIBIDOS` y `EXTRACCIONES`.
  - Ampliación de `USUARIOS` (credenciales `username`, `password_hash`, `promotor_id`, `actualizado_en` preservando usuarios previos sin credenciales web).
  - Ampliación de `PEDIDOS` con `extraccion_id` (`NULL` permitido para compatibilidad con pedidos históricos v1.2, pero obligatorio e inmutable para pedidos nuevos creados desde extracción vigente `EXITOSA`).

### Integridad referencial y preservación histórica

- **Registro append-only:** `HISTORIAL` y `MOVIMIENTOS_INVENTARIO` están protegidos mediante triggers contra `UPDATE` y `DELETE`.
- **Inmutabilidad de mensajería y extracciones:** `MENSAJES_RECIBIDOS.texto_original` y los registros de `EXTRACCIONES` son inmutables. Triggers garantizan que la extracción seleccionada pertenezca al mensaje, esté en estado `EXITOSA` y sea seleccionada por un usuario activo autorizado.
- **Fotografía económica histórica:** `DETALLE_PEDIDO` conserva precios, descuentos y subtotales aplicados al confirmar el pedido para que cambios futuros de catálogo no alteren el historial.
- **Separación modelo vs. API:** aunque el esquema SQLite contempla inventario, compromisos, precios, descuentos (límite individual de 8% en SQLite), combos, tasas de cambio y pagos, la lógica de cálculo de precios/descuentos, reserva/despacho de inventario y pagos todavía no está implementada en servicios ni expuesta en la API.

---

## Autenticación y seguridad

Medidas verificadas en `apps/api/src/`:

- **Hash de contraseñas (`servicios/credenciales.js`):** `crypto.scrypt` asíncrono con parámetros `N=32768`, `r=8`, `p=1`, `keylen=64`, `saltBytes=16` y `maxmem=64MiB`, comparación con `timingSafeEqual` y verificación ficticia cuando el usuario no existe para evitar enumeración por tiempo. Incluye semáforo de concurrencia (`maxActivas=4`, `maxCola=8`) que responde `503 SERVICIO_OCUPADO` con `Retry-After: 1` ante saturación.
- **Gestión de sesiones (`servicios/sesiones.js`):** tokens opacos aleatorios de 32 bytes (`base64url`); en SQLite se almacena únicamente su hash **SHA-256** (`SESIONES.token_hash`). Duración de 8 horas, rotación automática al iniciar sesión y revocación inmediata ante `logout`, cambio de contraseña, cambio de rol, desactivación de usuario o revocación administrativa.
- **Cookies:** cookie `gg_sesion` configurada con `HttpOnly`, `SameSite=Lax`, `Path=/` y `Secure` cuando `NODE_ENV=production`.
- **Protección CSRF (`middleware/seguridad.js`):** exige cabecera `Origin` o `Referer` válida perteneciente a `origenesPermitidos` en todas las mutaciones (`POST`, `PUT`, `PATCH`, `DELETE`), además de `Content-Type: application/json` cuando la petición incluye cuerpo (y `DELETE /api/sesiones/:id` rechaza explícitamente solicitudes con cuerpo). Solo se omite la exigencia de cabecera de origen cuando `NODE_ENV=test`.
- **Limitación de intentos de login:** máximo 10 intentos fallidos en una ventana de 15 minutos por combinación de IP y `username` normalizado (`429 RATE_LIMIT_EXCEDIDO`).
- **Validación de promotores (`servicios/promotores.js`):** valida formato `^PRM-\d{3,}$` y estado activo antes de procesar mensajes o invocar Gemini; las cuentas externas (`WHATSAPP`, `TELEGRAM`) requieren vinculación verificable y revalidación cada 30 días (configurable en `CONFIGURACION_SISTEMA`).
- **Protección de información sensible:** `app.disable("x-powered-by")`, respuestas de error genéricas en `500` sin stack traces, sanitización de usuarios (sin exponer `password_hash`) y proyección mínima de columnas para `PROMOTOR` en clientes y productos.

**Recomendaciones de uso seguro:** utiliza contraseñas robustas (mínimo 8 caracteres), no compartas archivos `.env` ni bases `.sqlite`, opera exclusivamente con datos sintéticos mientras utilices el tier gratuito de Gemini y ejecuta la API detrás de HTTPS si algún día sale de `localhost` (`NODE_ENV=production`).

---

## Pruebas y validación

### Cómo ejecutar las pruebas

```bash
npm test
```

Ejecuta `node --test test/*.test.js` utilizando el Test Runner nativo de Node.js. Las pruebas están diseñadas para no consumir cuota real de Google Gemini (utilizan bases SQLite temporales aisladas y simulaciones controladas).

### Organización y cobertura

| Categoría | Archivos en `test/` | Aspectos cubiertos |
|---|---|---|
| **API y seguridad (S6)** | `api.test.js`, `api-sqlite.test.js`, `api-auth-seguridad.test.js` | Arranque desacoplado, `/api/health`, errores 400/404/500, cierre ordenado, `crear-admin`, `scrypt`, cookies, sesiones, CSRF, rate limit, roles y proyecciones. |
| **Base de datos (`db/`)** | `db-esquema.test.js`, `db-migracion-v13.test.js`, `db-transacciones.test.js`, `db-repositorios-maestros.test.js`, `db-repositorios-operativos.test.js` | Tablas, FK, triggers, migración idempotente `1.3.0`, `SAVEPOINT` y CRUD de repositorios. |
| **Extractor e IA (`src/`)** | `cases.test.js`, `cache.test.js`, `reintentos.test.js`, `extract.test.js`, `evaluar.test.js`, `integracion-evaluador.test.js` | 15 casos sintéticos, caché atómica, backoff exponencial, validación de promotor/Zod, discrepancias y precisión del evaluador. |

*(Adicionalmente existen `test/probar-prompt.js`, `test/probar-extract.js` y `test/probar-validar.js` para verificaciones manuales puntuales.)*

### Resultado observado en S6.3

En la verificación local ejecutada sobre la rama `S6.3`:

- **`npm test`:** `130/130` pruebas aprobadas en `14` suites (`0` fallidas, `0` omitidas).
- Incluye la suite de S6.3 (`6/6` pruebas aprobadas sobre autenticación, sesiones, CSRF, roles y proyecciones).

> Este resultado corresponde a la ejecución verificada en el entorno local actual; vuelve a ejecutar `npm test` localmente tras cualquier cambio o antes de integrar ramas.

---

## API

Todas las rutas registradas en `apps/api/src/rutas/index.js` operan bajo el prefijo `/api`:

| Categoría | Método | Ruta | Permisos requeridos | Descripción |
|---|---|---|---|---|
| **Salud** | `GET` | `/api/health` | Público | Verifica disponibilidad de la API y estado de SQLite (`200` o `503`). |
| **Autenticación** | `POST` | `/api/auth/login` | Público (rate-limited) | Inicia sesión, rota token previo y emite cookie `HttpOnly` `gg_sesion`. |
| **Autenticación** | `POST` | `/api/auth/logout` | Sesión opcional | Revoca la sesión asociada a la cookie y la limpia en el cliente. |
| **Autenticación** | `GET` | `/api/auth/me` | Autenticado | Devuelve el usuario sanitizado y metadatos de la sesión vigente. |
| **Usuarios** | `GET` | `/api/usuarios` | `ADMINISTRADOR` | Lista usuarios con filtros opcionales `rol` y `activo`. |
| **Usuarios** | `POST` | `/api/usuarios` | `ADMINISTRADOR` | Crea usuario (exige `promotor_id` válido si el rol es `PROMOTOR`). |
| **Usuarios** | `PATCH` | `/api/usuarios/:id` | `ADMINISTRADOR` | Actualiza nombre, rol, estado o promotor; revoca sesiones si cambia rol o se desactiva. |
| **Usuarios** | `PATCH` | `/api/usuarios/:id/password` | `ADMINISTRADOR` | Cambia contraseña con `scrypt` y revoca sesiones activas del usuario. |
| **Usuarios** | `POST` | `/api/usuarios/:id/desactivar` | `ADMINISTRADOR` | Desactiva usuario (`activo = 0`) y revoca inmediatamente sus sesiones. |
| **Sesiones** | `GET` | `/api/sesiones` | `ADMINISTRADOR` | Lista sesiones con filtros `usuario_id` y `activas`. |
| **Sesiones** | `DELETE` | `/api/sesiones/:id` | `ADMINISTRADOR` | Revoca una sesión específica (rechaza solicitudes con cuerpo). |
| **Promotores** | `GET` | `/api/promotores` | Todos los roles autenticados | Lista promotores (`PROMOTOR` solo ve su propio registro). |
| **Promotores** | `POST` | `/api/promotores` | `ADMINISTRADOR` | Crea un promotor con formato `^PRM-\d{3,}$`. |
| **Cuentas externas** | `POST` | `/api/cuentas-externas/vincular` | `ADMINISTRADOR`, `OPERADOR_OPERACIONES` | Vincula o revalida cuenta de `WHATSAPP` o `TELEGRAM` (ventana de 30 días). |
| **Clientes** | `GET` | `/api/clientes` | Todos los roles autenticados | Lista clientes; `PROMOTOR` solo recibe activos con proyección mínima (`cliente_id`, `codigo_cliente`, `nombre`, `activo`). |
| **Productos** | `GET` | `/api/productos` | Todos los roles autenticados | Lista productos; `PROMOTOR` solo recibe activos con proyección mínima (sin proveedor, precios, costos, descuentos ni inventario). |
| **Pedidos** | `GET` | `/api/pedidos` | Todos los roles autenticados | Lista pedidos; `PROMOTOR` solo ve los propios filtrados en servidor. |
| **Historial** | `GET` | `/api/historial` | Todos los roles autenticados | `ADMINISTRADOR` y `OPERADOR_OPERACIONES` consultan `HISTORIAL` completo; `PROMOTOR` solo sus mensajes, extracciones y pedidos. |
| **Mensajes** | `POST` | `/api/mensajes` | Todos los roles autenticados | Registra mensaje SPA en `MENSAJES_RECIBIDOS` e `HISTORIAL` (`PROMOTOR` usa su sesión; admin/operador realizan recepción asistida). |
| **Mensajes** | `POST` | `/api/mensajes/:id/seleccionar-extraccion` | `ADMINISTRADOR`, `OPERADOR_OPERACIONES` | Selecciona la extracción `EXITOSA` vigente de un mensaje y registra en `HISTORIAL`. |

> **Operaciones aún no integradas en la API:** invocación de Gemini desde `POST /api/mensajes`, endpoint de reprocesamiento, creación de pedidos (`POST /api/pedidos`) desde extracción vigente, CRUD de clientes/productos y operaciones de inventario, precios o pagos.

---

## Roles de usuario

| Rol | Responsabilidades y permisos implementados / definidos |
|---|---|
| **`ADMINISTRADOR`** | Gestión completa de usuarios, roles, contraseñas y revocación de cualquier sesión; alta de promotores; vinculación/revalidación de cuentas externas; recepción asistida de mensajes SPA; selección de extracción vigente; consulta completa de clientes, productos, pedidos e historial. |
| **`OPERADOR_OPERACIONES`** | Recepción asistida de mensajes SPA seleccionando promotor; selección de extracción vigente; vinculación/revalidación de cuentas externas; consulta completa de clientes, productos, pedidos e historial. No gestiona usuarios, roles ni sesiones ajenas. |
| **`PROMOTOR`** | Envío de mensajes SPA atribuidos exclusivamente a su propio promotor (resuelto en servidor desde la sesión); consulta de solo lectura de clientes y productos **activos** con proyección mínima de columnas; consulta exclusiva de sus propios pedidos, mensajes y extracciones. No puede seleccionar extracciones, registrar pedidos ni autorizar excepciones. |

---

## Estado y hoja de ruta

| Fase / Sesión | Enfoque principal | Estado |
|---|---|---|
| **S1 – S3** | Entorno, `SPEC.md`, extractor Gemini + Zod, caché, reintentos y evaluador sintético | Completadas e integradas en `main` |
| **S4 – S5** | Esquema SQLite v1.2 (21 tablas), migraciones, transacciones y 15 repositorios | Completadas e integradas en `main` |
| **S6.0** | Auditoría, arquitectura objetivo S6 y contratos REST | Cerrada documentalmente |
| **S6.1** | Esqueleto Express (`apps/api`), Zod, `/api/health`, manejo de errores | Completada |
| **S6.2** | Integración Express + SQLite, conexión compartida y cierre ordenado | Implementada |
| **S6.3** | Migración `1.3.0`, `crear-admin`, `scrypt`, sesiones, CSRF, rate limit, roles y proyecciones | **Fase actual** en rama `S6.3` (`130/130` pruebas locales aprobadas; pendiente de commit/integración) |
| **S6.4 – S6.9** | Integración Gemini en API, reprocesamiento, registro de pedidos y frontend React + Vite (`apps/web/`) | Pendiente |
| **S7** | Trazabilidad e historial operativo completo | Pendiente |
| **S8** | Indicadores SQL y exportación CSV | Pendiente |
| **S9 (opcional)** | Interfaz sobre Google Sheets (Apps Script o AppSheet) | Pendiente |

---

## Flujo de trabajo de desarrollo

1. **Control de versiones con Git:** trabajar en una rama específica por sesión o fase (por ejemplo, `S6.3`), partiendo de un estado limpio revisado.
2. **Validación previa obligatoria:** ejecutar `npm test` antes de integrar cualquier cambio.
3. **Revisión de diferencias:** inspeccionar `git status`, archivos modificados (`git diff`) y archivos sin seguimiento (`untracked`) antes de confirmar cambios.
4. **Política de integración:** no realizar commits, merges ni push sin validación de pruebas y aprobación humana explícita.

---

## Documentación complementaria

| Documento | Ubicación | Contenido |
|---|---|---|
| Especificación técnica | [SPEC.md](SPEC.md) | Versión `3.4`: contrato JSON v1.1 del extractor, reglas de negocio, fechas/horas, SKU, cálculo de `requiere_revision` y requerimientos comerciales. |
| Contexto maestro | [CONTEXT.md](CONTEXT.md) | Versión `5.0`: restricciones no negociables, filosofía de desarrollo, arquitectura objetivo, estado de fases y decisiones pendientes con Green Gold. |
| Diccionario de datos | [docs/modelo_er_y_diccionario_datos_green_gold_v1_2.docx](docs/modelo_er_y_diccionario_datos_green_gold_v1_2.docx) | Definición detallada de las entidades, atributos y relaciones del modelo ER v1.2. |
| Diagramas ER (v1.2) | [docs/modelo_er_green_gold_v1_2.mmd](docs/modelo_er_green_gold_v1_2.mmd) | Representación entidad-relación en Mermaid (también disponible en `.svg` y `.png` dentro de `docs/`). |
| Licencia | [LICENSE](LICENSE) | Texto completo de la Licencia MIT. |

---

## Autor, contacto y licencia

**Ing. Oscar Giovanni Castro**

Desarrollador y responsable del proyecto.

- **Correo electrónico:** oscargiovanni.castro@gmail.com
- **Teléfono:** +58 414 703 9597

Este proyecto se distribuye bajo los términos de la **Licencia MIT**. Consulta el archivo [LICENSE](LICENSE) para conocer las condiciones de uso, modificación y distribución.

---

**Extractor de Pedidos — Green Gold**

*Tecnología e inteligencia artificial al servicio de la eficiencia comercial.*
