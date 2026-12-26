import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { crearApp } from "../apps/api/src/app.js";
import { cargarConfiguracionApi } from "../apps/api/src/configuracion/index.js";
import {
  cerrarBaseDatosApi,
  inicializarBaseDatosApi,
  inicializarConexionBaseDatos,
  obtenerConexionCompartida,
} from "../apps/api/src/servicios/base-datos.js";
import { iniciarServidor } from "../apps/api/src/servidor.js";
import { TABLAS_MODELO_V1_2, VERSION_ESQUEMA } from "../db/esquema.js";

function crearDirectorioTemporal() {
  return mkdtempSync(join(tmpdir(), "gg-api-sqlite-"));
}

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

describe("API Express + SQLite — Integración S6.2", () => {
  it("1. inicializa la base de datos temporal con las 21 tablas e integridad válida", () => {
    const dir = crearDirectorioTemporal();
    const rutaDb = join(dir, "inicializacion.sqlite");

    try {
      const gestor = inicializarConexionBaseDatos({ rutaDb });
      try {
        assert.equal(gestor.integridad.ok, true);
        assert.equal(gestor.versionEsquema, VERSION_ESQUEMA);

        const tablas = gestor.db
          .prepare(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%';"
          )
          .all()
          .map((fila) => fila.name);

        for (const tabla of TABLAS_MODELO_V1_2) {
          assert.ok(tablas.includes(tabla), `Falta la tabla ${tabla}`);
        }
        assert.ok(tablas.includes("ESQUEMA_MIGRACIONES"));
      } finally {
        gestor.cerrar();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("2. reutiliza una única instancia compartida por proceso y permite cierre idempotente", () => {
    const dir = crearDirectorioTemporal();
    const rutaDb = join(dir, "compartida.sqlite");

    try {
      cerrarBaseDatosApi();
      assert.equal(obtenerConexionCompartida(), null);

      const primera = inicializarBaseDatosApi({ rutaDb });
      const segunda = inicializarBaseDatosApi({ rutaDb });

      assert.equal(primera, segunda);
      assert.equal(primera.db, segunda.db);
      assert.equal(obtenerConexionCompartida(), primera.db);

      assert.equal(cerrarBaseDatosApi(), true);
      assert.equal(cerrarBaseDatosApi(), false);
      assert.equal(obtenerConexionCompartida(), null);
    } finally {
      cerrarBaseDatosApi();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("3. responde 200 en GET /api/health cuando SQLite está disponible", async () => {
    const dir = crearDirectorioTemporal();
    const rutaDb = join(dir, "salud-ok.sqlite");
    const gestor = inicializarConexionBaseDatos({ rutaDb });

    try {
      const config = cargarConfiguracionApi({
        NODE_ENV: "test",
        DB_PATH: rutaDb,
      });
      const app = crearApp({ config, db: gestor.db });

      await conServidorPrueba(app, async (baseUrl) => {
        const respuesta = await fetch(`${baseUrl}/api/health`);
        assert.equal(respuesta.status, 200);

        const cuerpo = await respuesta.json();
        assert.equal(cuerpo.ok, true);
        assert.equal(cuerpo.servicio, "extractor-pedidos-api");
        assert.equal(cuerpo.estado, "disponible");
        assert.equal(cuerpo.entorno, "test");
        assert.deepEqual(cuerpo.baseDatos, { estado: "disponible" });
        assert.equal(typeof cuerpo.timestamp, "string");
      });
    } finally {
      gestor.cerrar();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("4. responde 503 en GET /api/health cuando SQLite no está disponible sin exponer detalles internos", async () => {
    const dir = crearDirectorioTemporal();
    const rutaDb = join(dir, "salud-cerrada.sqlite");
    const gestor = inicializarConexionBaseDatos({ rutaDb });
    gestor.cerrar();

    const consoleErrorOriginal = console.error;
    console.error = () => {};

    try {
      const config = cargarConfiguracionApi({ NODE_ENV: "test" });

      for (const dbInvalida of [gestor.db, null]) {
        const app = crearApp({ config, db: dbInvalida });

        await conServidorPrueba(app, async (baseUrl) => {
          const respuesta = await fetch(`${baseUrl}/api/health`);
          assert.equal(respuesta.status, 503);

          const texto = await respuesta.text();
          assert.ok(!texto.includes(rutaDb));
          assert.ok(!texto.includes("SQLITE"));
          assert.ok(!texto.includes("database is not open"));

          const cuerpo = JSON.parse(texto);
          assert.equal(cuerpo.ok, false);
          assert.equal(cuerpo.servicio, "extractor-pedidos-api");
          assert.equal(cuerpo.estado, "degradado");
          assert.deepEqual(cuerpo.baseDatos, { estado: "no_disponible" });
        });
      }
    } finally {
      console.error = consoleErrorOriginal;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("5. no inicia el servidor HTTP si falla la inicialización de SQLite", () => {
    const dir = crearDirectorioTemporal();
    const rutaDb = join(dir, "fallo-init.sqlite");

    try {
      cerrarBaseDatosApi();
      const configBase = cargarConfiguracionApi({
        NODE_ENV: "test",
        DB_PATH: rutaDb,
      });
      const config = { ...configBase, puerto: 0 };

      assert.throws(() => {
        iniciarServidor(config, {
          inicializarDb() {
            throw new Error("Fallo simulado de inicialización SQLite");
          },
        });
      }, /Fallo simulado de inicialización SQLite/);

      assert.equal(obtenerConexionCompartida(), null);
    } finally {
      cerrarBaseDatosApi();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("6. inicia el servidor con SQLite operativo y cierra ambos ordenadamente sin duplicar cierres", async () => {
    const dir = crearDirectorioTemporal();
    const rutaDb = join(dir, "ciclo-vida.sqlite");

    try {
      cerrarBaseDatosApi();
      const configBase = cargarConfiguracionApi({
        NODE_ENV: "test",
        DB_PATH: rutaDb,
      });
      const config = { ...configBase, puerto: 0 };

      const { server, db, cerrarOrdenadamente } = iniciarServidor(config);

      await new Promise((resolve) => {
        if (server.listening) {
          resolve();
          return;
        }
        server.once("listening", resolve);
      });

      const { port } = server.address();
      const respuesta = await fetch(`http://127.0.0.1:${port}/api/health`);
      assert.equal(respuesta.status, 200);
      const cuerpo = await respuesta.json();
      assert.equal(cuerpo.ok, true);
      assert.deepEqual(cuerpo.baseDatos, { estado: "disponible" });

      const [res1, res2] = await Promise.all([
        cerrarOrdenadamente("SIGTERM"),
        cerrarOrdenadamente("SIGINT"),
      ]);

      assert.equal(res1.ok, true);
      assert.equal(res2.ok, true);
      assert.equal(server.listening, false);
      assert.equal(obtenerConexionCompartida(), null);

      assert.throws(() => {
        db.prepare("SELECT 1;").get();
      }, /not open/i);
    } finally {
      cerrarBaseDatosApi();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
