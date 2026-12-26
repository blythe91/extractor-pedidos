import { CONFIG } from "./config.js";

export const UNIDADES_INVENTARIO_PERMITIDAS = CONFIG.unidadesPermitidas;

export const TIPOS_PRODUCTO_PERMITIDOS = Object.freeze(["PROPIO", "ALIADO"]);

export const ROLES_USUARIO_PERMITIDOS = Object.freeze([
  "ADMINISTRADOR",
  "OPERADOR_OPERACIONES",
  "PROMOTOR",
]);

const REGEX_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const REGEX_TELEFONO_CELULAR = /^\+?\d{7,15}$/;

/**
 * Normaliza un correo electrónico opcional: recorta espacios y pasa a minúsculas.
 * Devuelve null si está vacío o es null/undefined.
 */
export function normalizarCorreoElectronico(valor) {
  if (valor === null || valor === undefined) {
    return null;
  }
  const limpio = String(valor).trim().toLowerCase();
  return limpio === "" ? null : limpio;
}

export function esCorreoElectronicoValido(valor) {
  const normalizado = normalizarCorreoElectronico(valor);
  if (normalizado === null) {
    return true;
  }
  return normalizado.length <= 254 && REGEX_CORREO.test(normalizado);
}

/**
 * Normaliza un teléfono celular opcional eliminando espacios, guiones y paréntesis
 * sin inventar ni modificar códigos de país. Devuelve null si está vacío.
 */
export function normalizarTelefonoCelular(valor) {
  if (valor === null || valor === undefined) {
    return null;
  }
  const texto = String(valor).trim();
  if (texto === "") {
    return null;
  }
  return texto.replace(/[\s().-]+/g, "");
}

export function esTelefonoCelularValido(valor) {
  const normalizado = normalizarTelefonoCelular(valor);
  if (normalizado === null) {
    return true;
  }
  return REGEX_TELEFONO_CELULAR.test(normalizado);
}
