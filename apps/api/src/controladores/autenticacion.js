import { z } from "zod";
import { extraerCookies, NOMBRE_COOKIE_SESION } from "../servicios/sesiones.js";

const esquemaLogin = z
  .object({
    username: z.string().trim().min(1, "El usuario es obligatorio.").max(100),
    password: z.string().min(1, "La contraseña es obligatoria.").max(256),
  })
  .strict();

function crearErrorValidacion(errorZod) {
  const error = new Error(
    errorZod.issues.map((i) => i.message).join("; ") || "Datos inválidos."
  );
  error.statusCode = 400;
  error.codigo = "VALIDACION_FALLIDA";
  error.exponer = true;
  return error;
}

/**
 * Controlador de autenticación (/api/auth/*).
 */
export function crearControladorAutenticacion({
  servicioAutenticacion,
  servicioSesiones,
  rateLimiterLogin,
}) {
  async function login(req, res, next) {
    try {
      const parsed = esquemaLogin.safeParse(req.body);
      if (!parsed.success) {
        return next(crearErrorValidacion(parsed.error));
      }

      const cookies = extraerCookies(req.headers.cookie);
      const tokenAnterior = cookies[NOMBRE_COOKIE_SESION];

      const resultado = await servicioAutenticacion.iniciarSesion({
        username: parsed.data.username,
        password: parsed.data.password,
        tokenAnterior,
      });

      rateLimiterLogin?.limpiarExito(req);
      servicioSesiones.establecerCookie(res, resultado.token);

      return res.status(200).json({
        ok: true,
        usuario: resultado.usuario,
      });
    } catch (error) {
      if (error?.codigo === "CREDENCIALES_INVALIDAS") {
        rateLimiterLogin?.registrarFallo(req);
      }
      return next(error);
    }
  }

  function logout(req, res) {
    const cookies = extraerCookies(req.headers.cookie);
    const token = cookies[NOMBRE_COOKIE_SESION];
    if (token) {
      servicioAutenticacion.cerrarSesion(token);
    }
    servicioSesiones.limpiarCookie(res);
    return res.status(200).json({ ok: true });
  }

  function me(req, res) {
    return res.status(200).json({
      ok: true,
      usuario: servicioAutenticacion.sanitizarUsuario(req.usuario),
      sesion: {
        sesion_id: req.sesion.sesion_id,
        expira_en: req.sesion.expira_en,
      },
    });
  }

  return {
    login,
    logout,
    me,
  };
}
