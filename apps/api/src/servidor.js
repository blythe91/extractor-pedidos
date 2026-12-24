import "dotenv/config";
import { pathToFileURL } from "node:url";
import { crearApp } from "./app.js";
import { cargarConfiguracionApi } from "./configuracion/index.js";
import {
  crearGestorConexion,
  inicializarBaseDatosApi,
} from "./servicios/base-datos.js";

/**
 * Inicia el servidor HTTP de la API tras inicializar SQLite y registra el cierre ordenado.
 */
export function iniciarServidor(
  config = cargarConfiguracionApi(),
  opciones = {}
) {
  const gestorDb =
    opciones.db !== undefined
      ? crearGestorConexion(opciones.db, { esCompartida: false })
      : (opciones.inicializarDb ?? inicializarBaseDatosApi)({
          rutaDb: config.dbRuta,
        });

  let app;
  try {
    app = crearApp({
      config,
      db: gestorDb.db,
      configurarRutasExtra: opciones.configurarRutasExtra,
    });
  } catch (error) {
    try {
      gestorDb.cerrar();
    } catch {
      // No ocultar el error original de creación de la app.
    }
    throw error;
  }

  let promesaCierre = null;

  const server = app.listen(config.puerto, config.host, () => {
    const direccion = server.address();
    const puertoActivo =
      typeof direccion === "object" && direccion ? direccion.port : config.puerto;
    console.log(
      `[api] ${config.nombre} escuchando en http://${config.host}:${puertoActivo} (${config.entorno})`
    );
  });

  server.on("error", (error) => {
    console.error(`[api] Error al iniciar el servidor: ${error.message}`);
    process.exitCode = 1;
    try {
      gestorDb.cerrar();
    } catch (errorCierre) {
      console.error(
        `[api] Error al cerrar SQLite tras fallo del servidor: ${errorCierre.message}`
      );
    }
  });

  function cerrarOrdenadamente(senal = "MANUAL") {
    if (promesaCierre) {
      return promesaCierre;
    }

    console.log(`[api] Señal ${senal} recibida. Cerrando servidor...`);

    promesaCierre = new Promise((resolve) => {
      const temporizador = setTimeout(() => {
        console.error("[api] Cierre forzado por tiempo de espera agotado.");
        try {
          gestorDb.cerrar();
        } catch {
          // Ignorar en cierre forzado.
        }
        process.exit(1);
      }, 5000);
      temporizador.unref();

      server.close((errorServidor) => {
        clearTimeout(temporizador);

        let errorDb = null;
        try {
          gestorDb.cerrar();
        } catch (error) {
          errorDb = error;
          console.error(
            `[api] Error durante el cierre de SQLite: ${error.message}`
          );
        }

        if (errorServidor) {
          console.error(
            `[api] Error durante el cierre del servidor: ${errorServidor.message}`
          );
          process.exitCode = 1;
          resolve({ ok: false, error: errorServidor });
          return;
        }

        if (errorDb) {
          process.exitCode = 1;
          resolve({ ok: false, error: errorDb });
          return;
        }

        console.log("[api] Servidor y SQLite cerrados correctamente.");
        resolve({ ok: true, error: null });
      });
    });

    return promesaCierre;
  }

  const alRecibirSigint = () => {
    cerrarOrdenadamente("SIGINT");
  };
  const alRecibirSigterm = () => {
    cerrarOrdenadamente("SIGTERM");
  };

  process.once("SIGINT", alRecibirSigint);
  process.once("SIGTERM", alRecibirSigterm);

  server.once("close", () => {
    process.removeListener("SIGINT", alRecibirSigint);
    process.removeListener("SIGTERM", alRecibirSigterm);
  });

  return { app, server, db: gestorDb.db, cerrarOrdenadamente };
}

const esEjecucionDirecta =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (esEjecucionDirecta) {
  try {
    iniciarServidor();
  } catch (error) {
    console.error(`[api] No se pudo iniciar la API: ${error.message}`);
    process.exitCode = 1;
  }
}
