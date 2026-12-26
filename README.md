# Extractor de Pedidos — Green Gold

**Sistema inteligente de extracción y estructuración de pedidos mediante Inteligencia Artificial.**

[![Node.js](https://img.shields.io/badge/Node.js-26.x-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Google Gemini](https://img.shields.io/badge/AI-Google%20Gemini-4285F4?logo=googlegemini&logoColor=white)](https://ai.google.dev/)
[![Zod](https://img.shields.io/badge/Validation-Zod-3E67B1)](https://zod.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

---

## Descripción

**Extractor de Pedidos** es una aplicación desarrollada para **Green Gold**, cuyo objetivo es automatizar la interpretación y estructuración de pedidos comerciales recibidos mediante mensajes escritos en lenguaje natural.

El sistema utiliza inteligencia artificial generativa, a través de la API de Google Gemini, para interpretar mensajes informales en español y transformarlos en objetos JSON estructurados, aplicando posteriormente validaciones mediante Zod para garantizar la consistencia de los datos.

La solución está diseñada para reducir la carga operativa asociada al registro manual de pedidos, minimizar errores de transcripción y facilitar la futura integración con herramientas de gestión comercial.

## Objetivos del proyecto

- Interpretar pedidos expresados en lenguaje natural.
- Identificar clientes, productos, cantidades y unidades comerciales.
- Extraer información de entrega y métodos de pago.
- Interpretar fechas relativas considerando la zona horaria del negocio.
- Generar información estructurada en formato JSON.
- Validar los datos mediante esquemas definidos con Zod.
- Identificar pedidos ambiguos o incompletos que requieren revisión humana.
- Preparar la información para futuras integraciones con CSV y Google Sheets.

## Tecnologías utilizadas

| Tecnología | Función |
|---|---|
| Node.js | Entorno de ejecución de JavaScript. |
| JavaScript (ES Modules) | Desarrollo de la aplicación. |
| Google Gemini API | Interpretación y extracción inteligente de información. |
| `@google/genai` | Cliente oficial para interactuar con Gemini. |
| Zod | Validación y control de estructura de los datos. |
| dotenv | Gestión de variables de entorno. |
| Git y GitHub | Control de versiones y alojamiento del código. |

## Arquitectura del proyecto

El proyecto mantiene una separación modular de responsabilidades para facilitar su mantenimiento y evolución.

```text
extractor-pedidos/
│
├── apps/
│   ├── api/                    # Backend Express (rutas, controladores, servicios, middleware)
│   └── web/                    # SPA interna React + Vite (modales CRUD, acordeón, responsive)
│
├── db/                         # Esquema SQLite (v1.2–v1.3.2), migraciones y repositorios
├── data/                       # Casos sintéticos y base SQLite local
├── scripts/
│   └── dev-demo.js             # Arranque unificado Express + Vite (npm run dev:demo)
│
├── src/
│   ├── catalogos.js            # Catálogos cerrados y validadores compartidos
│   ├── config.js               # Configuración general
│   ├── hola.js                 # Prueba de conexión con Gemini
│   ├── prompt.js               # Construcción dinámica del prompt
│   ├── extract.js              # Extracción de pedidos
│   ├── validar.js              # Validación de datos con Zod
│   ├── cache.js                # Caché local determinista
│   ├── reintentos.js           # Reintentos con backoff exponencial y jitter
│   └── evaluar.js              # Evaluador de precisión sobre fixtures sintéticos
│
├── test/                       # Pruebas automatizadas (node:test)
├── .env.example                # Plantilla de variables de entorno
├── .gitignore                  # Archivos excluidos de Git
├── CONTEXT.md                  # Contexto y estado acumulado del proyecto
├── LICENSE                     # Licencia MIT
├── package.json                # Dependencias y scripts raíz
├── SPEC.md                     # Especificación oficial del negocio
└── README.md                   # Documentación principal
```

## Requisitos previos

Antes de instalar el proyecto necesitas:

- Node.js instalado.
- npm (incluido con Node.js).
- Una clave de API de Google Gemini.
- Git para gestionar el código fuente.

Puedes obtener una clave de API desde [Google AI Studio](https://aistudio.google.com/).

## Instalación

Clona el repositorio:

```bash
git clone https://github.com/blythe91/extractor-pedidos.git
```

Ingresa al directorio:

```bash
cd extractor-pedidos
```

Instala las dependencias:

```bash
npm install
```

## Configuración

Crea un archivo `.env` en la raíz del proyecto, tomando como referencia `.env.example`.

Agrega tu clave de API:

```env
GEMINI_API_KEY=TU_CLAVE_DE_API
```

**Importante:** nunca publiques el archivo `.env` ni compartas tu clave de API. Este archivo está excluido del control de versiones mediante `.gitignore`.

## Configuración del negocio

La configuración general se encuentra en `src/config.js`.

El sistema está contextualizado para operar con los siguientes parámetros:

| Parámetro | Configuración |
|---|---|
| Empresa | Green Gold |
| País | Venezuela |
| Estado | Táchira |
| Ciudad | San Cristóbal |
| Zona horaria | America/Caracas |
| Idioma | Español |

### Unidades comerciales permitidas

- Kilogramos.
- Piezas.
- Paquetes.
- Unidades.
- Cajas.

Las unidades se conservan según la información proporcionada por el cliente. El sistema no debe realizar conversiones ni asumir unidades que no hayan sido especificadas.

## Estructura de los pedidos

Cada pedido se representa mediante un objeto JSON con la siguiente estructura:

```json
{
  "cliente": "Ana Pérez",
  "fecha_entrega": "2026-12-18",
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
      "producto": "tomate",
      "cantidad": 5,
      "unidad": "kilogramos",
      "sku": null
    }
  ],
  "notas": null,
  "requiere_revision": false
}
```

### Campos del pedido

| Campo | Descripción |
|---|---|
| `cliente` | Nombre del cliente. |
| `fecha_entrega` | Fecha en formato YYYY-MM-DD. |
| `hora_entrega` | Hora en formato HH:mm. |
| `direccion` | Dirección de entrega. |
| `modalidad_entrega` | Domicilio, recoger o no especificado. |
| `metodo_pago` | Efectivo, transferencia, tarjeta o no especificado. |
| `items` | Productos incluidos en el pedido. |
| `notas` | Observaciones adicionales. |
| `requiere_revision` | Indica si el pedido necesita revisión humana. |

Cada elemento de `items` contiene:

- `producto`: nombre del producto.
- `cantidad`: cantidad solicitada.
- `unidad`: unidad comercial correspondiente.
- `sku`: identificador del producto, cuando esté disponible.

## Reglas de integridad y validación

El proyecto establece criterios para proteger la calidad de la información:

1. No inventar datos que el cliente no haya proporcionado.
2. No convertir cantidades entre unidades comerciales.
3. No asumir direcciones, métodos de pago ni modalidades de entrega.
4. Utilizar valores nulos cuando la información no esté disponible.
5. Identificar contradicciones y ambigüedades.
6. Marcar los pedidos que necesitan revisión humana.
7. Validar los tipos de datos y los valores permitidos mediante Zod.
8. Rechazar estructuras que incluyan campos no definidos en el esquema.

La especificación oficial de estas reglas se encuentra en `SPEC.md`, que se incorpora dinámicamente al prompt para mantener una única fuente de referencia.

## Ejecución

Para probar la conexión con Gemini:

```bash
node src/hola.js
```

Para probar la generación del prompt:

```bash
node test/probar-prompt.js
```

Para ejecutar una prueba de extracción:

```bash
node test/probar-extract.js
```

Para ejecutar las pruebas de validación:

```bash
node test/probar-validar.js
```

## Flujo de procesamiento (S6.4)

```text
SPA (React + Vite, proxy /api)
  |  POST /api/mensajes + Idempotency-Key (cookie HttpOnly + CSRF)
  v
API Express (apps/api/src/servicios/extracciones.js)
  |-- Tx 1 (SQLite): validar promotor + MENSAJES_RECIBIDOS + HISTORIAL + SOLICITUDES_IDEMPOTENTES (EN_PROCESO)
  |-- Asíncrono (sin Tx abierta, renovación cada 30s, lease 90s): extraerPedido (src/extract.js -> Gemini + Zod)
  |-- Tx 2 (SQLite, con fencing generacion + propietario_token): EXTRACCIONES (EXITOSA|SIN_PEDIDO|ERROR) + HISTORIAL + COMPLETADA (TTL 24h)
  v
Revisión y selección vigente (POST /api/mensajes/:id/seleccionar-extraccion, ADMIN/OPERADOR)
  v
Creación atómica de pedidos (POST /api/mensajes/:id/pedidos -> PEDIDOS + DETALLE_PEDIDO + HISTORIAL)
```

> **Nota:** Los conectores reales de WhatsApp y Telegram **no** están implementados en S6.4; los mensajes provenientes de esos canales se ingresan manualmente mediante la SPA interna.

## Instalación y ejecución (Windows 11 y Git Bash)

1. Instalar dependencias del backend y de la SPA:
   ```bash
   npm install
   npm install --prefix apps/web
   ```
2. Configurar `.env` a partir de `.env.example` (`GEMINI_API_KEY`, `PORT=3000`, `API_HOST=127.0.0.1`, `DB_PATH=data/green_gold.sqlite`). Nunca versionar `.env`.
3. Crear el primer usuario administrador (para la base de demostración):
   ```bash
   DB_PATH=data/visualizacion-s64.sqlite npm run crear-admin
   ```
4. Iniciar el sistema completo (API Express + SPA Vite) con un solo comando:
   ```bash
   npm run dev:demo
   ```
   - Utiliza siempre la base SQLite `data/visualizacion-s64.sqlite` (si no existe, la inicializa y migra automáticamente sin crear administradores ni sobrescribir datos).
   - Espera a que Express responda `GET /api/health` en `http://127.0.0.1:3000` antes de iniciar Vite en `http://127.0.0.1:5173`.
   - Para detener ambos servidores ordenadamente, presiona `Ctrl+C`.
   - También puedes iniciar por separado: `npm run api` y `npm run web`.
5. Ejecutar todas las pruebas automatizadas (sin consumir cuota real de Gemini):
   ```bash
   npm test
   ```
6. Compilar la SPA para verificación de producción:
   ```bash
   npm run web:build
   ```

## Módulos de la SPA y permisos por rol (S6.5)

| Módulo | `ADMINISTRADOR` | `OPERADOR_OPERACIONES` | `PROMOTOR` |
|---|---|---|---|
| Recepción | Recepción asistida (elige promotor) | Recepción asistida (elige promotor) | Envío directo atribuido a su sesión |
| Mensajes y Extracciones | Consulta todos, reprocesa, selecciona vigente | Consulta todos, reprocesa, selecciona vigente | Consulta y reprocesa solo los propios |
| Pedidos | Crea desde extracción vigente y consulta todos | Crea desde extracción vigente y consulta todos | Consulta solo sus propios pedidos |
| Clientes | Consulta, crea, edita y activa/desactiva | Solo consulta | Solo consulta activos (proyección mínima) |
| Productos | Consulta, crea, edita, activa/desactiva y crea familias | Solo consulta (incluye familias) | Solo consulta activos (proyección mínima) |
| Promotores | Consulta, crea, edita y activa/desactiva | Solo consulta | Sin acceso en navegación |
| Usuarios | Consulta, crea, edita, activa/desactiva y cambia contraseñas | Sin acceso (`403` en API) | Sin acceso (`403` en API) |

## Estado del desarrollo

### Implementado (hasta S6.5)

- [x] Extractor Gemini con validación Zod, caché local, reintentos y `promotorEsperado` (`src/`).
- [x] Persistencia SQLite con migraciones `1.2.0`, `1.3.0`, `1.3.1` (`SOLICITUDES_IDEMPOTENTES` y `PEDIDOS.indice_extraccion`) y `1.3.2` (`correo_electronico` y `telefono_celular` opcionales en `USUARIOS` y `PROMOTORES`).
- [x] API Express con autenticación por sesión en SQLite, CSRF, rate limit y control de roles (`apps/api/`).
- [x] Recepción idempotente de mensajes (`POST /api/mensajes`), renovación de concesión (90s/30s), fencing durable y TTL de 24h.
- [x] Consultas paginadas, reprocesamiento (`POST /api/mensajes/:id/extraer`), selección vigente y creación atómica de pedidos (`POST /api/mensajes/:id/pedidos`).
- [x] Catálogos cerrados centralizados en `src/catalogos.js` (`unidad_inventario`, `tipo_producto`, `rol`) y selector de familias activas.
- [x] SPA interna React + Vite (`apps/web/`) conectada vía proxy `/api` con patrón modal CRUD (crear, editar, ver detalle y confirmación), tabla acordeón expandible para mensajes/extracciones y diseño responsive (`1440px` a `320px`).
- [x] Arranque unificado local mediante `npm run dev:demo` sobre `data/visualizacion-s64.sqlite`.

### Limitaciones pendientes para fases posteriores

- [ ] Conectores reales de WhatsApp y Telegram.
- [ ] Motor de precios, descuentos y reservas de inventario.
- [ ] Despliegue productivo externo.

## Autor y contacto

**Ing. Oscar Giovanni Castro**

Desarrollador y responsable del proyecto.

- **Correo electrónico:** oscargiovanni.castro@gmail.com
- **Teléfono:** +58 414 703 9597

## Licencia

Este proyecto se distribuye bajo los términos de la **Licencia MIT**.

Consulta el archivo [LICENSE](LICENSE) para conocer las condiciones de uso, modificación y distribución.

---

**Extractor de Pedidos — Green Gold**

*Tecnología e inteligencia artificial al servicio de la eficiencia comercial.*
