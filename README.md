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
├── data/                       # Datos del proyecto
│
├── src/
│   ├── config.js               # Configuración pura del negocio y modelo
│   ├── gemini.js               # Carga de .env y cliente reutilizable de Gemini
│   ├── hola.js                 # Prueba de conexión con Gemini
│   ├── prompt.js               # Construcción dinámica del prompt
│   ├── extract.js              # Extracción de pedidos
│   └── validar.js              # Validación de datos con Zod
│
├── test/
│   ├── probar-prompt.js        # Pruebas del prompt
│   ├── probar-extract.js       # Pruebas de extracción
│   └── probar-validar.js       # Pruebas de validación
│
├── .env.example                # Plantilla de variables de entorno
├── .gitignore                  # Archivos excluidos de Git
├── LICENSE                     # Licencia MIT
├── package.json                # Dependencias y configuración
├── package-lock.json           # Registro de dependencias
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

## Flujo de procesamiento

```text
Mensaje del cliente
        |
        v
Construcción del prompt
        |
        v
Google Gemini API
        |
        v
Extracción de información
        |
        v
Conversión a objeto JSON
        |
        v
Validación con Zod
        |
        v
Pedido estructurado
        |
        v
Revisión humana cuando corresponda
```

## Estado del desarrollo

El proyecto se encuentra en fase de desarrollo incremental.

### Implementado

- [x] Configuración inicial de Node.js.
- [x] Integración con Google Gemini API.
- [x] Gestión de variables de entorno.
- [x] Construcción dinámica del prompt desde `SPEC.md`.
- [x] Extracción de pedidos en formato JSON.
- [x] Validación estructural mediante Zod.
- [x] Validación de fechas y horas.
- [x] Identificación de pedidos que requieren revisión.

### Próximas etapas

- [ ] Ampliación de pruebas automatizadas.
- [ ] Implementación del flujo de revisión y aprobación humana.
- [ ] Persistencia de pedidos en archivos CSV.
- [ ] Integración con Google Sheets.
- [ ] Gestión de errores y registros de procesamiento.
- [ ] Incorporación de una interfaz para la gestión de pedidos.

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
