import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export const RUTA_DB_DEMO = "data/visualizacion-s64.sqlite";
export const HOST_DEFECTO = "127.0.0.1";
export const PUERTO_API_DEFECTO = "3000";
export const PUERTO_WEB_DEFECTO = "5173";

function esperar(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

export async function esperarSaludApi(
  urlSalud,
  {
    intentosMax = 50,
    intervaloMs = 250,
    fetchFn = fetch,
    estaApiActiva = () => true,
  } = {}
) {
  for (let i = 0; i < intentosMax; i++) {
    if (!estaApiActiva()) {
      throw new Error("El proceso de la API finalizó antes de estar disponible.");
    }
    try {
      const resp = await fetchFn(urlSalud);
      if (resp.ok) {
        return true;
      }
    } catch {
      // Esperar siguiente intento mientras Express y SQLite terminan de iniciar.
    }
    await esperar(intervaloMs);
  }
  throw new Error(
    `Tiempo de espera agotado esperando disponibilidad de la API en ${urlSalud}.`
  );
}

function terminarProceso(proc, nombre) {
  if (!proc || proc.exitCode !== null || proc.killed) {
    return Promise.resolve();
  }

  return new Promise((resolvePromise) => {
    let resuelto = false;
    const finalizar = () => {
      if (!resuelto) {
        resuelto = true;
        resolvePromise();
      }
    };

    proc.once("exit", finalizar);

    try {
      proc.kill("SIGTERM");
    } catch {
      finalizar();
      return;
    }

    const timeout = setTimeout(() => {
      if (!resuelto && proc.exitCode === null) {
        try {
          proc.kill("SIGKILL");
        } catch {
          // Ignorar si ya cerró.
        }
        finalizar();
      }
    }, 4000);
    timeout.unref?.();
  });
}

/**
 * Inicia Express y Vite de forma coordinada sobre la base de demostración.
 */
export async function iniciarDemoUnificada({
  dbPath = RUTA_DB_DEMO,
  apiHost = HOST_DEFECTO,
  apiPort = PUERTO_API_DEFECTO,
  webPort = PUERTO_WEB_DEFECTO,
  cwd = process.cwd(),
  spawnFn = spawn,
  fetchFn = fetch,
  registrarSenales = true,
  logger = console,
} = {}) {
  const rutaServidorApi = resolve(cwd, "apps/api/src/servidor.js");
  const rutaViteBin = resolve(cwd, "apps/web/node_modules/vite/bin/vite.js");
  const rutaWebDir = resolve(cwd, "apps/web");
  const urlSalud = `http://${apiHost}:${apiPort}/api/health`;

  let cerrando = false;
  let procApi = null;
  let procWeb = null;

  logger.log(`[demo] Base de datos SQLite: ${dbPath}`);
  logger.log("[demo] Iniciando API Express...");

  procApi = spawnFn(process.execPath, [rutaServidorApi], {
    cwd,
    env: {
      ...process.env,
      DB_PATH: dbPath,
      API_HOST: String(apiHost),
      PORT: String(apiPort),
    },
    stdio: "inherit",
  });

  let apiActiva = true;
  procApi.once("exit", (code, signal) => {
    apiActiva = false;
    if (!cerrando) {
      logger.error(
        `[demo] Error: la API Express se detuvo inesperadamente (código=${code ?? "null"}, señal=${signal ?? "ninguna"}).`
      );
      cerrarTodo(1);
    }
  });

  async function cerrarTodo(exitCode = 0) {
    if (cerrando) {
      return;
    }
    cerrando = true;
    logger.log("[demo] Cerrando servidores ordenadamente...");
    await Promise.all([
      terminarProceso(procWeb, "SPA Vite"),
      terminarProceso(procApi, "API Express"),
    ]);
    logger.log("[demo] Servidores cerrados.");
    if (exitCode !== null && process.env.NODE_ENV !== "test") {
      process.exit(exitCode);
    }
  }

  try {
    await esperarSaludApi(urlSalud, {
      fetchFn,
      estaApiActiva: () => apiActiva,
    });
  } catch (error) {
    logger.error(`[demo] Fallo al iniciar la API Express: ${error.message}`);
    await cerrarTodo(1);
    throw error;
  }

  logger.log("[demo] API Express lista. Iniciando SPA Vite...");

  procWeb = spawnFn(
    process.execPath,
    [rutaViteBin, "--host", String(apiHost), "--port", String(webPort)],
    {
      cwd: rutaWebDir,
      env: process.env,
      stdio: "inherit",
    }
  );

  procWeb.once("exit", (code, signal) => {
    if (!cerrando) {
      logger.error(
        `[demo] Error: la SPA Vite se detuvo inesperadamente (código=${code ?? "null"}, señal=${signal ?? "ninguna"}).`
      );
      cerrarTodo(1);
    }
  });

  if (registrarSenales) {
    process.once("SIGINT", () => cerrarTodo(0));
    process.once("SIGTERM", () => cerrarTodo(0));
  }

  logger.log("------------------------------------------------------------");
  logger.log(`  Green Gold — Modo Demostración Local`);
  logger.log(`  API Express : http://${apiHost}:${apiPort} (/api/health)`);
  logger.log(`  SPA Vite    : http://${apiHost}:${webPort} (proxy /api -> API)`);
  logger.log(`  Base SQLite : ${dbPath}`);
  logger.log(`  Detener     : Presiona Ctrl+C`);
  logger.log("------------------------------------------------------------");

  return {
    procApi,
    procWeb,
    cerrarTodo,
  };
}

const esEjecucionDirecta =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (esEjecucionDirecta) {
  iniciarDemoUnificada().catch(() => {
    process.exitCode = 1;
  });
}
