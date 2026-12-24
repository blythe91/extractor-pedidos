import "dotenv/config";
import { pathToFileURL } from "node:url";
import { crearApp } from "./app.js";
import { cargarConfiguracionApi } from "./configuracion/index.js";

/**
 * Inicia el servidor HTTP de la API y registra el cierre ordenado ante señales.
 */
export function iniciarServidor(config = cargarConfiguracionApi()) {
  const app = crearApp({ config });
  let cerrando = false;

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
  });

  function cerrarOrdenadamente(senal) {
    if (cerrando) {
      return;
    }
    cerrando = true;
    console.log(`[api] Señal ${senal} recibida. Cerrando servidor...`);

    const temporizador = setTimeout(() => {
      console.error("[api] Cierre forzado por tiempo de espera agotado.");
      process.exit(1);
    }, 5000);
    temporizador.unref();

    server.close((error) => {
      clearTimeout(temporizador);
      if (error) {
        console.error(`[api] Error durante el cierre del servidor: ${error.message}`);
        process.exitCode = 1;
      } else {
        console.log("[api] Servidor cerrado correctamente.");
      }
    });
  }

  const alRecibirSigint = () => cerrarOrdenadamente("SIGINT");
  const alRecibirSigterm = () => cerrarOrdenadamente("SIGTERM");

  process.once("SIGINT", alRecibirSigint);
  process.once("SIGTERM", alRecibirSigterm);

  server.once("close", () => {
    process.removeListener("SIGINT", alRecibirSigint);
    process.removeListener("SIGTERM", alRecibirSigterm);
  });

  return { app, server, cerrarOrdenadamente };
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
