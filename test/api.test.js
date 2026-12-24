import assert from "node:assert/strict";
import http from "node:http";
import { describe, it } from "node:test";
import { crearApp } from "../apps/api/src/app.js";
import { cargarConfiguracionApi } from "../apps/api/src/configuracion/index.js";

async function conServidorPrueba(app, fn) {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
  }
}

describe("API Express — Estructura inicial S6.1", () => {
  it("1. carga configuración por defecto y valida valores inválidos", () => {
    const config = cargarConfiguracionApi({});
    assert.equal(config.puerto, 3000);
    assert.equal(config.entorno, "development");
    assert.equal(config.host, "127.0.0.1");
    assert.equal(config.prefijoRutas, "/api");

    assert.throws(
      () => cargarConfiguracionApi({ PORT: "no-es-numero" }),
      /Configuración inválida de la API/
    );
    assert.throws(
      () => cargarConfiguracionApi({ PORT: "70000" }),
      /Configuración inválida de la API/
    );
    assert.throws(
      () => cargarConfiguracionApi({ NODE_ENV: "invalido" }),
      /Configuración inválida de la API/
    );
  });

  it("2. permite importar y crear la app sin iniciar un servidor HTTP", () => {
    const config = cargarConfiguracionApi({ NODE_ENV: "test", PORT: "4100" });
    const app = crearApp({ config });

    assert.equal(typeof app, "function");
    assert.equal(app.get("x-powered-by"), false);
  });

  it("3. responde 200 JSON en GET /api/health sin exponer cabecera x-powered-by", async () => {
    const config = cargarConfiguracionApi({ NODE_ENV: "test" });
    const app = crearApp({ config });

    await conServidorPrueba(app, async (baseUrl) => {
      const respuesta = await fetch(`${baseUrl}/api/health`);
      assert.equal(respuesta.status, 200);
      assert.equal(respuesta.headers.get("x-powered-by"), null);

      const cuerpo = await respuesta.json();
      assert.equal(cuerpo.ok, true);
      assert.equal(cuerpo.servicio, "extractor-pedidos-api");
      assert.equal(cuerpo.estado, "disponible");
      assert.equal(cuerpo.entorno, "test");
      assert.equal(typeof cuerpo.timestamp, "string");
      assert.ok(!Number.isNaN(Date.parse(cuerpo.timestamp)));
    });
  });

  it("4. responde 404 JSON ante rutas inexistentes", async () => {
    const config = cargarConfiguracionApi({ NODE_ENV: "test" });
    const app = crearApp({ config });

    await conServidorPrueba(app, async (baseUrl) => {
      const respuesta = await fetch(`${baseUrl}/api/no-existe`);
      assert.equal(respuesta.status, 404);

      const cuerpo = await respuesta.json();
      assert.deepEqual(cuerpo, {
        ok: false,
        error: {
          codigo: "RUTA_NO_ENCONTRADA",
          mensaje: "La ruta solicitada no existe.",
        },
      });
    });
  });

  it("5. responde 400 JSON cuando el cuerpo de la solicitud es JSON inválido", async () => {
    const config = cargarConfiguracionApi({ NODE_ENV: "test" });
    const app = crearApp({ config });

    await conServidorPrueba(app, async (baseUrl) => {
      const respuesta = await fetch(`${baseUrl}/api/health`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{json-invalido",
      });
      assert.equal(respuesta.status, 400);

      const cuerpo = await respuesta.json();
      assert.deepEqual(cuerpo, {
        ok: false,
        error: {
          codigo: "JSON_INVALIDO",
          mensaje: "El cuerpo de la solicitud no es un JSON válido.",
        },
      });
    });
  });

  it("6. maneja errores internos sin exponer detalles sensibles ni stack trace", async () => {
    const config = cargarConfiguracionApi({ NODE_ENV: "test" });
    const app = crearApp({
      config,
      configurarRutasExtra(instancia) {
        instancia.get("/api/_prueba-error", () => {
          throw new Error("detalle interno secreto: token=12345");
        });
      },
    });

    const consoleErrorOriginal = console.error;
    console.error = () => {};

    try {
      await conServidorPrueba(app, async (baseUrl) => {
        const respuesta = await fetch(`${baseUrl}/api/_prueba-error`);
        assert.equal(respuesta.status, 500);

        const texto = await respuesta.text();
        assert.ok(!texto.includes("detalle interno secreto"));
        assert.ok(!texto.includes("token=12345"));

        const cuerpo = JSON.parse(texto);
        assert.deepEqual(cuerpo, {
          ok: false,
          error: {
            codigo: "ERROR_INTERNO",
            mensaje: "Error interno del servidor.",
          },
        });
      });
    } finally {
      console.error = consoleErrorOriginal;
    }
  });
});
