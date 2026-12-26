import { crearRepositorioHistorial } from "../../../../db/repositorios/historial.js";
import { crearRepositorioUsuarios } from "../../../../db/repositorios/usuarios.js";
import { ejecutarTransaccion } from "../../../../db/transacciones.js";

function crearErrorAuth(codigo, mensaje, statusCode = 401) {
  const error = new Error(mensaje);
  error.codigo = codigo;
  error.statusCode = statusCode;
  error.exponer = true;
  return error;
}

function sanitizarUsuario(usuario) {
  return {
    usuario_id: usuario.usuario_id,
    nombre: usuario.nombre,
    username: usuario.username ?? null,
    rol: usuario.rol,
    activo: usuario.activo,
    promotor_id: usuario.promotor_id ?? null,
    promotor_codigo: usuario.promotor_codigo ?? null,
  };
}

function sanitizarUsuarioAdmin(usuario) {
  return {
    ...sanitizarUsuario(usuario),
    correo_electronico: usuario.correo_electronico ?? null,
    telefono_celular: usuario.telefono_celular ?? null,
    actualizado_en: usuario.actualizado_en ?? null,
  };
}

/**
 * Servicio de autenticación y administración segura de usuarios con revocación de sesiones.
 */
export function crearServicioAutenticacion(
  db,
  { servicioCredenciales, servicioSesiones, ahora = () => new Date() }
) {
  const repoUsuarios = crearRepositorioUsuarios(db);
  const repoHistorial = crearRepositorioHistorial(db);

  async function iniciarSesion({ username, password, tokenAnterior }) {
    const usuario = repoUsuarios.buscarPorUsernameConCredenciales(username);

    if (!usuario || !usuario.password_hash) {
      await servicioCredenciales.verificarPasswordFicticia(password);
      throw crearErrorAuth("CREDENCIALES_INVALIDAS", "Credenciales inválidas.", 401);
    }

    const passwordValida = await servicioCredenciales.verificarPassword(
      password,
      usuario.password_hash
    );

    if (!passwordValida || usuario.activo !== 1) {
      throw crearErrorAuth("CREDENCIALES_INVALIDAS", "Credenciales inválidas.", 401);
    }

    if (
      usuario.rol === "PROMOTOR" &&
      (usuario.promotor_id === null || usuario.promotor_activo !== 1)
    ) {
      throw crearErrorAuth("CREDENCIALES_INVALIDAS", "Credenciales inválidas.", 401);
    }

    const { token, sesion } = servicioSesiones.crearSesion(usuario.usuario_id, {
      tokenAnterior,
    });

    return {
      token,
      sesion,
      usuario: sanitizarUsuario(usuario),
    };
  }

  function cerrarSesion(token) {
    if (!token) {
      return false;
    }
    return servicioSesiones.revocarPorToken(token, "LOGOUT");
  }

  async function cambiarPassword({
    usuarioId,
    nuevaPassword,
    actorUsuarioId,
    motivo = "CAMBIO_PASSWORD",
  }) {
    const passwordHash = await servicioCredenciales.hashPassword(nuevaPassword);
    const ahoraIso = ahora().toISOString();

    return ejecutarTransaccion(db, () => {
      const actualizado = repoUsuarios.actualizar(usuarioId, {
        password_hash: passwordHash,
        actualizado_en: ahoraIso,
      });

      if (!actualizado) {
        return null;
      }

      servicioSesiones.revocarTodasDeUsuario(usuarioId, motivo);

      repoHistorial.registrar({
        entidad: "USUARIOS",
        entidad_id: usuarioId,
        accion: "CAMBIO_PASSWORD",
        valor_anterior: null,
        valor_nuevo: JSON.stringify({ actualizado_en: ahoraIso }),
        nota: "Contraseña actualizada y sesiones previas revocadas",
        usuario_id: actorUsuarioId,
        fecha_hora: ahoraIso,
      });

      return sanitizarUsuarioAdmin(actualizado);
    });
  }

  function actualizarUsuarioConRevocacion({
    usuarioId,
    cambios,
    actorUsuarioId,
  }) {
    const ahoraIso = ahora().toISOString();

    return ejecutarTransaccion(db, () => {
      const anterior = repoUsuarios.buscarPorId(usuarioId);
      if (!anterior) {
        return null;
      }

      const actualizado = repoUsuarios.actualizar(usuarioId, {
        ...cambios,
        actualizado_en: ahoraIso,
      });

      const cambioRol =
        cambios.rol !== undefined && cambios.rol !== anterior.rol;
      const desactivado =
        cambios.activo !== undefined && Number(cambios.activo) === 0;

      if (cambioRol || desactivado) {
        const motivo = desactivado ? "USUARIO_DESACTIVADO" : "CAMBIO_ROL";
        servicioSesiones.revocarTodasDeUsuario(usuarioId, motivo);
      }

      repoHistorial.registrar({
        entidad: "USUARIOS",
        entidad_id: usuarioId,
        accion: desactivado ? "DESACTIVAR_USUARIO" : "ACTUALIZAR_USUARIO",
        valor_anterior: JSON.stringify(anterior),
        valor_nuevo: JSON.stringify(actualizado),
        nota: cambioRol || desactivado ? "Sesiones activas revocadas" : null,
        usuario_id: actorUsuarioId,
        fecha_hora: ahoraIso,
      });

      return sanitizarUsuarioAdmin(actualizado);
    });
  }

  return {
    iniciarSesion,
    cerrarSesion,
    cambiarPassword,
    actualizarUsuarioConRevocacion,
    sanitizarUsuario,
  };
}
