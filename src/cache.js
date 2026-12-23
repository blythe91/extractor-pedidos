import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { CONFIG } from "./config.js";

export const VERSION_CACHE = "v1";

// Serializa cualquier valor JSON ordenando las claves de objetos para garantizar determinismo.
function serializarDeterminista(valor) {
  if (Array.isArray(valor)) {
    return `[${valor.map(serializarDeterminista).join(",")}]`;
  }

  if (valor && typeof valor === "object") {
    const claves = Object.keys(valor).sort();
    const entradas = claves.map(
      (clave) => `${JSON.stringify(clave)}:${serializarDeterminista(valor[clave])}`
    );
    return `{${entradas.join(",")}}`;
  }

  return JSON.stringify(valor);
}

// Genera una clave SHA-256 determinista a partir de todos los parámetros relevantes de la solicitud.
export function generarClaveCache({
  modelo,
  temperatura,
  systemInstruction,
  contents,
  responseJsonSchema,
  versionCache = VERSION_CACHE,
}) {
  const carga = serializarDeterminista({
    versionCache,
    modelo,
    temperatura,
    systemInstruction,
    contents,
    responseJsonSchema,
  });

  return createHash("sha256").update(carga, "utf8").digest("hex");
}

export function obtenerRutaCache(
  clave,
  directorio = CONFIG.cache.directorio
) {
  return resolve(directorio, `${clave}.json`);
}

// Lee y valida un resultado almacenado en caché; si falta o está corrupto devuelve null.
export async function leerCache(
  clave,
  {
    directorio = CONFIG.cache.directorio,
    habilitada = CONFIG.cache.habilitada,
    validar = null,
  } = {}
) {
  if (!habilitada) {
    return null;
  }

  const ruta = obtenerRutaCache(clave, directorio);

  let contenido;
  try {
    contenido = await readFile(ruta, "utf8");
  } catch {
    return null;
  }

  let registro;
  try {
    registro = JSON.parse(contenido);
  } catch {
    return null;
  }

  if (
    !registro ||
    typeof registro !== "object" ||
    registro.version !== VERSION_CACHE ||
    !Object.hasOwn(registro, "resultado")
  ) {
    return null;
  }

  if (typeof validar === "function") {
    const validacion = validar(registro.resultado);
    if (!validacion?.success) {
      return null;
    }
    return validacion.data;
  }

  return registro.resultado;
}

const escriturasEnCurso = new Map();

function esperarBreve(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function escribirCacheAtomica(clave, resultado, directorio) {
  await mkdir(directorio, { recursive: true });

  const rutaFinal = obtenerRutaCache(clave, directorio);
  const rutaTemporal = resolve(
    directorio,
    `${clave}.${process.pid}.${randomUUID()}.tmp`
  );

  const payload = JSON.stringify(
    {
      version: VERSION_CACHE,
      clave,
      guardadoEn: new Date().toISOString(),
      resultado,
    },
    null,
    2
  );

  try {
    await writeFile(rutaTemporal, payload, "utf8");

    // En Windows, escrituras simultáneas entre procesos sobre el mismo destino pueden provocar EPERM/EACCES/EBUSY transitorios.
    for (let intento = 1; intento <= 5; intento++) {
      try {
        await rename(rutaTemporal, rutaFinal);
        return true;
      } catch (error) {
        const esBloqueoWindows =
          error?.code === "EPERM" ||
          error?.code === "EACCES" ||
          error?.code === "EBUSY";

        if (!esBloqueoWindows || intento === 5) {
          throw error;
        }

        await esperarBreve(5 * intento);
      }
    }
  } finally {
    await unlink(rutaTemporal).catch(() => {});
  }

  return false;
}

// Guarda un resultado en caché serializando por clave en el proceso y usando renombrado atómico.
export async function escribirCache(
  clave,
  resultado,
  {
    directorio = CONFIG.cache.directorio,
    habilitada = CONFIG.cache.habilitada,
  } = {}
) {
  if (!habilitada) {
    return false;
  }

  const claveCola = `${resolve(directorio)}::${clave}`;
  const anterior = escriturasEnCurso.get(claveCola) ?? Promise.resolve();
  const actual = anterior
    .catch(() => {})
    .then(() => escribirCacheAtomica(clave, resultado, directorio));

  escriturasEnCurso.set(claveCola, actual);

  try {
    return await actual;
  } finally {
    if (escriturasEnCurso.get(claveCola) === actual) {
      escriturasEnCurso.delete(claveCola);
    }
  }
}
