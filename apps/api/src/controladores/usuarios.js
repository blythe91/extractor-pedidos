import { z } from "zod";
import { crearRepositorioHistorial } from "../../../../db/repositorios/historial.js";
import { crearRepositorioPromotores } from "../../../../db/repositorios/promotores.js";
import { crearRepositorioUsuarios } from "../../../../db/repositorios/usuarios.js";
import { ejecutarTransaccion } from "../../../../db/transacciones.js";
import {
  esCorreoElectronicoValido,
  esTelefonoCelularValido,
  normalizarCorreoElectronico,
  normalizarTelefonoCelular,
  ROLES_USUARIO_PERMITIDOS,
} from "../../../../src/catalogos.js";

const ROLES_VALIDOS = ROLES_USUARIO_PERMITIDOS;

const esquemaCorreoOpcional = z
  .string()
  .nullable()
  .optional()
  .refine((v) => v === undefined || esCorreoElectronicoValido(v), {
    message: "El correo electrónico no tiene un formato válido.",
  })
  .transform((v) => (v === undefined ? undefined : normalizarCorreoElectronico(v)));

const esquemaTelefonoOpcional = z
  .string()
  .nullable()
  .optional()
  .refine((v) => v === undefined || esTelefonoCelularValido(v), {
    message:
      "El teléfono celular debe contener entre 7 y 15 dígitos (opcionalmente precedido por +).",
  })
  .transform((v) => (v === undefined ? undefined : normalizarTelefonoCelular(v)));

const esquemaCrearUsuario = z
  .object({
    nombre: z.string().trim().min(1).max(120),
    username: z.string().trim().min(3).max(60),
    password: z.string().min(8).max(256),
    rol: z.enum(ROLES_VALIDOS),
    promotor_id: z.number().int().positive().nullable().optional(),
    correo_electronico: esquemaCorreoOpcional,
    telefono_celular: esquemaTelefonoOpcional,
    activo: z.union([z.literal(0), z.literal(1)]).optional(),
  })
  .strict();

const esquemaActualizarUsuario = z
  .object({
    nombre: z.string().trim().min(1).max(120).optional(),
    rol: z.enum(ROLES_VALIDOS).optional(),
    activo: z.union([z.literal(0), z.literal(1)]).optional(),
    promotor_id: z.number().int().positive().nullable().optional(),
    correo_electronico: esquemaCorreoOpcional,
    telefono_celular: esquemaTelefonoOpcional,
  })
  .strict();

const esquemaCambiarPassword = z
  .object({
    password: z.string().min(8).max(256),
  })
  .strict();

function errorHttp(statusCode, codigo, mensaje) {
  const error = new Error(mensaje);
  error.statusCode = statusCode;
  error.codigo = codigo;
  error.exponer = true;
  return error;
}

/**
 * Controlador administrativo para USUARIOS y SESIONES.
 */
export function crearControladorUsuarios(
  db,
  { servicioCredenciales, servicioAutenticacion, servicioSesiones }
) {
  const repoUsuarios = crearRepositorioUsuarios(db);
  const repoPromotores = crearRepositorioPromotores(db);
  const repoHistorial = crearRepositorioHistorial(db);

  function listar(req, res) {
    const rol = typeof req.query.rol === "string" ? req.query.rol : undefined;
    const activo =
      req.query.activo === "1" || req.query.activo === "true"
        ? true
        : req.query.activo === "0" || req.query.activo === "false"
          ? false
          : undefined;
    const usuarios = repoUsuarios.listar({ rol, activo });
    return res.status(200).json({ ok: true, usuarios });
  }

  async function crear(req, res, next) {
    try {
      const parsed = esquemaCrearUsuario.safeParse(req.body);
      if (!parsed.success) {
        return next(
          errorHttp(
            400,
            "VALIDACION_FALLIDA",
            parsed.error.issues.map((i) => i.message).join("; ")
          )
        );
      }

      const datos = parsed.data;
      if (datos.rol === "PROMOTOR") {
        if (!datos.promotor_id) {
          return next(
            errorHttp(
              400,
              "PROMOTOR_REQUERIDO",
              "Un usuario con rol PROMOTOR debe asociarse a un promotor."
            )
          );
        }
        const promotor = repoPromotores.buscarPorId(datos.promotor_id);
        if (!promotor) {
          return next(
            errorHttp(400, "PROMOTOR_INVALIDO", "El promotor indicado no existe.")
          );
        }
      }

      const existente = repoUsuarios.buscarPorUsernameConCredenciales(
        datos.username
      );
      if (existente) {
        return next(
          errorHttp(409, "USERNAME_DUPLICADO", "El nombre de usuario ya existe.")
        );
      }

      const passwordHash = await servicioCredenciales.hashPassword(
        datos.password
      );
      const ahoraIso = new Date().toISOString();

      const creado = ejecutarTransaccion(db, () => {
        const usuario = repoUsuarios.crear({
          nombre: datos.nombre,
          username: datos.username,
          password_hash: passwordHash,
          rol: datos.rol,
          promotor_id: datos.rol === "PROMOTOR" ? (datos.promotor_id ?? null) : null,
          correo_electronico: datos.correo_electronico ?? null,
          telefono_celular: datos.telefono_celular ?? null,
          activo: datos.activo ?? 1,
          actualizado_en: ahoraIso,
        });

        repoHistorial.registrar({
          entidad: "USUARIOS",
          entidad_id: usuario.usuario_id,
          accion: "CREAR_USUARIO",
          valor_anterior: null,
          valor_nuevo: JSON.stringify(usuario),
          nota: `Alta de usuario ${usuario.username}`,
          usuario_id: req.usuario.usuario_id,
          fecha_hora: ahoraIso,
        });

        return usuario;
      });

      return res.status(201).json({ ok: true, usuario: creado });
    } catch (error) {
      return next(error);
    }
  }

  function actualizar(req, res, next) {
    const usuarioId = Number(req.params.id);
    if (!Number.isInteger(usuarioId) || usuarioId <= 0) {
      return next(errorHttp(400, "ID_INVALIDO", "ID de usuario inválido."));
    }

    const parsed = esquemaActualizarUsuario.safeParse(req.body);
    if (!parsed.success || Object.keys(parsed.data).length === 0) {
      return next(
        errorHttp(
          400,
          "VALIDACION_FALLIDA",
          parsed.error?.issues?.map((i) => i.message).join("; ") ||
            "Datos de actualización inválidos."
        )
      );
    }

    const anterior = repoUsuarios.buscarPorId(usuarioId);
    if (!anterior) {
      return next(errorHttp(404, "NO_ENCONTRADO", "Usuario no encontrado."));
    }

    const cambios = { ...parsed.data };
    const rolFinal = cambios.rol ?? anterior.rol;
    const promotorFinal =
      cambios.promotor_id !== undefined
        ? cambios.promotor_id
        : anterior.promotor_id;

    if (rolFinal === "PROMOTOR") {
      if (!promotorFinal) {
        return next(
          errorHttp(
            400,
            "PROMOTOR_REQUERIDO",
            "Un usuario con rol PROMOTOR debe asociarse a un promotor."
          )
        );
      }
      const promotor = repoPromotores.buscarPorId(promotorFinal);
      if (!promotor) {
        return next(
          errorHttp(400, "PROMOTOR_INVALIDO", "El promotor indicado no existe.")
        );
      }
    } else {
      cambios.promotor_id = null;
    }

    const actualizado = servicioAutenticacion.actualizarUsuarioConRevocacion({
      usuarioId,
      cambios,
      actorUsuarioId: req.usuario.usuario_id,
    });

    if (!actualizado) {
      return next(errorHttp(404, "NO_ENCONTRADO", "Usuario no encontrado."));
    }

    return res.status(200).json({ ok: true, usuario: actualizado });
  }

  async function cambiarPassword(req, res, next) {
    try {
      const usuarioId = Number(req.params.id);
      if (!Number.isInteger(usuarioId) || usuarioId <= 0) {
        return next(errorHttp(400, "ID_INVALIDO", "ID de usuario inválido."));
      }

      const parsed = esquemaCambiarPassword.safeParse(req.body);
      if (!parsed.success) {
        return next(
          errorHttp(
            400,
            "VALIDACION_FALLIDA",
            "La contraseña debe tener al menos 8 caracteres."
          )
        );
      }

      const actualizado = await servicioAutenticacion.cambiarPassword({
        usuarioId,
        nuevaPassword: parsed.data.password,
        actorUsuarioId: req.usuario.usuario_id,
      });

      if (!actualizado) {
        return next(errorHttp(404, "NO_ENCONTRADO", "Usuario no encontrado."));
      }

      return res.status(200).json({ ok: true, usuario: actualizado });
    } catch (error) {
      return next(error);
    }
  }

  function desactivar(req, res, next) {
    const usuarioId = Number(req.params.id);
    if (!Number.isInteger(usuarioId) || usuarioId <= 0) {
      return next(errorHttp(400, "ID_INVALIDO", "ID de usuario inválido."));
    }

    const actualizado = servicioAutenticacion.actualizarUsuarioConRevocacion({
      usuarioId,
      cambios: { activo: 0 },
      actorUsuarioId: req.usuario.usuario_id,
    });

    if (!actualizado) {
      return next(errorHttp(404, "NO_ENCONTRADO", "Usuario no encontrado."));
    }

    return res.status(200).json({ ok: true, usuario: actualizado });
  }

  function listarSesiones(req, res) {
    const usuarioId =
      req.query.usuario_id !== undefined
        ? Number(req.query.usuario_id)
        : undefined;
    const soloActivas =
      req.query.activas === "1" || req.query.activas === "true";

    const sesiones = servicioSesiones.listarSesiones({
      usuario_id: Number.isInteger(usuarioId) ? usuarioId : undefined,
      soloActivas,
    });

    return res.status(200).json({ ok: true, sesiones });
  }

  function revocarSesion(req, res, next) {
    if (
      (req.headers["content-length"] !== undefined &&
        Number(req.headers["content-length"]) > 0) ||
      req.headers["transfer-encoding"] !== undefined
    ) {
      return next(
        errorHttp(
          400,
          "CUERPO_NO_PERMITIDO",
          "DELETE /api/sesiones/:id no acepta cuerpo en la solicitud."
        )
      );
    }

    const sesionId = Number(req.params.id);
    if (!Number.isInteger(sesionId) || sesionId <= 0) {
      return next(errorHttp(400, "ID_INVALIDO", "ID de sesión inválido."));
    }

    const revocada = servicioSesiones.revocarPorId(
      sesionId,
      "REVOCACION_ADMINISTRATIVA"
    );

    if (!revocada) {
      return next(
        errorHttp(404, "NO_ENCONTRADO", "Sesión no encontrada o ya revocada.")
      );
    }

    return res.status(200).json({ ok: true });
  }

  return {
    listar,
    crear,
    actualizar,
    cambiarPassword,
    desactivar,
    listarSesiones,
    revocarSesion,
  };
}
