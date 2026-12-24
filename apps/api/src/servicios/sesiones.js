import { createHash, randomBytes } from "node:crypto";
import { crearRepositorioSesiones } from "../../../../db/repositorios/sesiones.js";

export const NOMBRE_COOKIE_SESION = "gg_sesion";
export const DURACION_SESION_SEGUNDOS = 8 * 60 * 60; // 8 horas

export function calcularHashToken(token) {
  return createHash("sha256").update(String(token), "utf8").digest("hex");
}

export function extraerCookies(cabeceraCookie) {
  const resultado = Object.create(null);
  if (typeof cabeceraCookie !== "string" || cabeceraCookie.trim() === "") {
    return resultado;
  }

  for (const parte of cabeceraCookie.split(";")) {
    const indice = parte.indexOf("=");
    if (indice <= 0) {
      continue;
    }
    const nombre = parte.slice(0, indice).trim();
    const valor = parte.slice(indice + 1).trim();
    if (!nombre) {
      continue;
    }
    try {
      resultado[nombre] = decodeURIComponent(valor);
    } catch {
      resultado[nombre] = valor;
    }
  }

  return resultado;
}

/**
 * Servicio para el ciclo de vida de sesiones opacas persistidas en SQLite.
 */
export function crearServicioSesiones(
  db,
  {
    entorno = "development",
    duracionSegundos = DURACION_SESION_SEGUNDOS,
    ahora = () => new Date(),
  } = {}
) {
  const repoSesiones = crearRepositorioSesiones(db);
  const esProduccion = entorno === "production";

  function crearSesion(usuarioId, { tokenAnterior } = {}) {
    if (tokenAnterior) {
      repoSesiones.revocarPorTokenHash(
        calcularHashToken(tokenAnterior),
        "ROTACION_LOGIN",
        ahora().toISOString()
      );
    }

    const token = randomBytes(32).toString("base64url");
    const tokenHash = calcularHashToken(token);
    const fechaAhora = ahora();
    const expiraEn = new Date(
      fechaAhora.getTime() + duracionSegundos * 1000
    ).toISOString();

    const sesion = repoSesiones.crear({
      token_hash: tokenHash,
      usuario_id: usuarioId,
      creada_en: fechaAhora.toISOString(),
      expira_en: expiraEn,
      ultima_actividad_en: fechaAhora.toISOString(),
    });

    return { token, sesion };
  }

  function validarToken(token) {
    if (typeof token !== "string" || token.trim() === "") {
      return null;
    }

    const ahoraIso = ahora().toISOString();
    const tokenHash = calcularHashToken(token);
    const registro = repoSesiones.buscarActivaConUsuarioPorTokenHash(
      tokenHash,
      ahoraIso
    );

    if (!registro) {
      return null;
    }

    return {
      sesion: {
        sesion_id: registro.sesion_id,
        usuario_id: registro.usuario_id,
        creada_en: registro.creada_en,
        expira_en: registro.expira_en,
        ultima_actividad_en: registro.ultima_actividad_en,
      },
      usuario: {
        usuario_id: registro.usuario_id,
        nombre: registro.usuario_nombre,
        username: registro.usuario_username,
        rol: registro.usuario_rol,
        activo: registro.usuario_activo,
        promotor_id: registro.usuario_promotor_id,
        promotor_codigo: registro.promotor_codigo,
        promotor_activo: registro.promotor_activo,
      },
    };
  }

  function revocarPorToken(token, motivo = "LOGOUT") {
    if (typeof token !== "string" || token.trim() === "") {
      return false;
    }
    return repoSesiones.revocarPorTokenHash(
      calcularHashToken(token),
      motivo,
      ahora().toISOString()
    );
  }

  function revocarPorId(sesionId, motivo = "REVOCACION_ADMINISTRATIVA") {
    return repoSesiones.revocarPorId(sesionId, motivo, ahora().toISOString());
  }

  function revocarTodasDeUsuario(usuarioId, motivo = "REVOCACION_USUARIO") {
    return repoSesiones.revocarPorUsuario(
      usuarioId,
      motivo,
      ahora().toISOString()
    );
  }

  function listarSesiones(filtros = {}) {
    return repoSesiones.listar({
      ...filtros,
      ahoraIso: ahora().toISOString(),
    });
  }

  function opcionesCookie() {
    return {
      httpOnly: true,
      sameSite: "lax",
      secure: esProduccion,
      path: "/",
      maxAge: duracionSegundos * 1000,
    };
  }

  function establecerCookie(res, token) {
    res.cookie(NOMBRE_COOKIE_SESION, token, opcionesCookie());
  }

  function limpiarCookie(res) {
    res.clearCookie(NOMBRE_COOKIE_SESION, {
      httpOnly: true,
      sameSite: "lax",
      secure: esProduccion,
      path: "/",
    });
  }

  return {
    crearSesion,
    validarToken,
    revocarPorToken,
    revocarPorId,
    revocarTodasDeUsuario,
    listarSesiones,
    establecerCookie,
    limpiarCookie,
  };
}
