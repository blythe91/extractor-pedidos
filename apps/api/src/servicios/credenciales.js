import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

export const PARAMETROS_SCRYPT = Object.freeze({
  algoritmo: "scrypt",
  version: "v1",
  N: 32768,
  r: 8,
  p: 1,
  keylen: 64,
  saltBytes: 16,
  maxmem: 64 * 1024 * 1024,
});

export const LIMITES_CONCURRENCIA_SCRYPT = Object.freeze({
  maxActivas: 4,
  maxCola: 8,
});

function ejecutarScryptAsync(password, salt, { N, r, p, keylen, maxmem }) {
  return new Promise((resolve, reject) => {
    scrypt(
      password,
      salt,
      keylen,
      { N, r, p, maxmem },
      (error, derivedKey) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(derivedKey);
      }
    );
  });
}

function crearErrorCapacidad() {
  const error = new Error(
    "Servicio temporalmente ocupado. Intenta nuevamente en unos segundos."
  );
  error.statusCode = 503;
  error.codigo = "SERVICIO_OCUPADO";
  error.exponer = true;
  error.retryAfter = 1;
  return error;
}

/**
 * Crea un semáforo acotado para evitar saturación de memoria nativa con scrypt.
 */
export function crearControladorConcurrenciaScrypt({
  maxActivas = LIMITES_CONCURRENCIA_SCRYPT.maxActivas,
  maxCola = LIMITES_CONCURRENCIA_SCRYPT.maxCola,
  ejecutorScrypt = ejecutarScryptAsync,
} = {}) {
  let activas = 0;
  const cola = [];

  function drenar() {
    while (activas < maxActivas && cola.length > 0) {
      const siguiente = cola.shift();
      iniciarTarea(siguiente);
    }
  }

  function iniciarTarea({ fn, resolve, reject }) {
    activas += 1;
    Promise.resolve()
      .then(fn)
      .then(resolve, reject)
      .finally(() => {
        activas -= 1;
        drenar();
      });
  }

  function ejecutar(fn) {
    return new Promise((resolve, reject) => {
      const tarea = { fn, resolve, reject };
      if (activas < maxActivas) {
        iniciarTarea(tarea);
        return;
      }
      if (cola.length >= maxCola) {
        reject(crearErrorCapacidad());
        return;
      }
      cola.push(tarea);
    });
  }

  function estado() {
    return { activas, enCola: cola.length, maxActivas, maxCola };
  }

  return { ejecutar, estado, ejecutorScrypt };
}

function parsearHashAlmacenado(hashAlmacenado) {
  if (typeof hashAlmacenado !== "string") {
    return null;
  }
  const partes = hashAlmacenado.split("$");
  if (partes.length !== 7) {
    return null;
  }
  const [algoritmo, version, nStr, rStr, pStr, saltB64, hashB64] = partes;
  if (algoritmo !== "scrypt" || version !== "v1") {
    return null;
  }

  const N = Number(nStr);
  const r = Number(rStr);
  const p = Number(pStr);
  if (
    !Number.isInteger(N) ||
    !Number.isInteger(r) ||
    !Number.isInteger(p) ||
    N <= 1 ||
    r <= 0 ||
    p <= 0
  ) {
    return null;
  }

  const salt = Buffer.from(saltB64, "base64url");
  const hash = Buffer.from(hashB64, "base64url");
  if (salt.length < 16 || hash.length !== PARAMETROS_SCRYPT.keylen) {
    return null;
  }

  return { N, r, p, salt, hash };
}

/**
 * Crea el servicio de hashing y verificación de contraseñas usando crypto.scrypt.
 */
export function crearServicioCredenciales(opciones = {}) {
  const controlador = crearControladorConcurrenciaScrypt(opciones);
  const ejecutorScrypt = controlador.ejecutorScrypt;

  const saltFicticia = randomBytes(PARAMETROS_SCRYPT.saltBytes);
  const hashFicticio = randomBytes(PARAMETROS_SCRYPT.keylen);

  async function hashPassword(password) {
    if (typeof password !== "string" || password.length === 0) {
      throw new TypeError("La contraseña debe ser una cadena no vacía.");
    }

    const salt = randomBytes(PARAMETROS_SCRYPT.saltBytes);
    const derived = await controlador.ejecutar(() =>
      ejecutorScrypt(password, salt, {
        N: PARAMETROS_SCRYPT.N,
        r: PARAMETROS_SCRYPT.r,
        p: PARAMETROS_SCRYPT.p,
        keylen: PARAMETROS_SCRYPT.keylen,
        maxmem: PARAMETROS_SCRYPT.maxmem,
      })
    );

    return [
      PARAMETROS_SCRYPT.algoritmo,
      PARAMETROS_SCRYPT.version,
      PARAMETROS_SCRYPT.N,
      PARAMETROS_SCRYPT.r,
      PARAMETROS_SCRYPT.p,
      salt.toString("base64url"),
      derived.toString("base64url"),
    ].join("$");
  }

  async function verificarPassword(password, hashAlmacenado) {
    if (typeof password !== "string" || password.length === 0) {
      return false;
    }

    const parsed = parsearHashAlmacenado(hashAlmacenado);
    if (!parsed) {
      const dummy = await controlador.ejecutar(() =>
        ejecutorScrypt(password, saltFicticia, {
          N: PARAMETROS_SCRYPT.N,
          r: PARAMETROS_SCRYPT.r,
          p: PARAMETROS_SCRYPT.p,
          keylen: PARAMETROS_SCRYPT.keylen,
          maxmem: PARAMETROS_SCRYPT.maxmem,
        })
      );
      timingSafeEqual(dummy, hashFicticio);
      return false;
    }

    const memoriaNecesaria = 128 * parsed.N * parsed.r;
    const maxmem = Math.max(PARAMETROS_SCRYPT.maxmem, memoriaNecesaria * 2);

    const derived = await controlador.ejecutar(() =>
      ejecutorScrypt(password, parsed.salt, {
        N: parsed.N,
        r: parsed.r,
        p: parsed.p,
        keylen: parsed.hash.length,
        maxmem,
      })
    );

    if (derived.length !== parsed.hash.length) {
      return false;
    }

    return timingSafeEqual(derived, parsed.hash);
  }

  async function verificarPasswordFicticia(password = "verificacion-ficticia") {
    const derived = await controlador.ejecutar(() =>
      ejecutorScrypt(password, saltFicticia, {
        N: PARAMETROS_SCRYPT.N,
        r: PARAMETROS_SCRYPT.r,
        p: PARAMETROS_SCRYPT.p,
        keylen: PARAMETROS_SCRYPT.keylen,
        maxmem: PARAMETROS_SCRYPT.maxmem,
      })
    );
    timingSafeEqual(derived, hashFicticio);
    return false;
  }

  return {
    hashPassword,
    verificarPassword,
    verificarPasswordFicticia,
    estadoConcurrencia: controlador.estado,
  };
}
